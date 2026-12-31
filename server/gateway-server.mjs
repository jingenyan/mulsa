import { randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'
import { createInitialGatewayState } from './gateway-state.mjs'
import { discoverLocalAgents, localMachineId } from './local-agents.mjs'
import {
  DEFAULT_MAGPIE_GATEWAY,
  discoverMagpie,
  listMagpieProfiles,
  readMagpieTelemetry,
  refreshMagpieGateway,
  removeMagpieProfile,
  saveMagpieProfile,
  updateMagpieAgent,
  useMagpieProfile,
} from './magpie.mjs'
import { createPluginRegistry } from './plugin-registry.mjs'
import { runSessionTurn } from './session-runner.mjs'
import { createMulsaStore, readProjectDiff } from './store.mjs'

const DEFAULT_TUNNEL_TOKEN = 'mulsa-dev-connector-token'
const DIST_DIR = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '..',
  'dist',
)
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
}

function getLanAddresses() {
  const results = []
  const ifaces = os.networkInterfaces()
  for (const entries of Object.values(ifaces)) {
    for (const info of entries || []) {
      if (info && info.family === 'IPv4' && !info.internal) {
        results.push(info.address)
      }
    }
  }
  return results
}

function tryServeStatic(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false
  if (pathname.startsWith('/api/') || pathname.startsWith('/g/') || pathname.startsWith('/tunnel/')) {
    return false
  }
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) return false
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath)
  if (!filePath.startsWith(DIST_DIR)) return false
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html')
  }
  const ext = path.extname(filePath).toLowerCase()
  const contentType = MIME_TYPES[ext] || 'application/octet-stream'
  const data = fs.readFileSync(filePath)
  response.writeHead(200, {
    'content-length': data.length,
    'content-type': contentType,
    'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
  })
  response.end(request.method === 'HEAD' ? undefined : data)
  return true
}
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'content-length',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

function writeJson(response, status, body) {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'access-control-allow-headers': 'authorization, content-type, x-api-key',
    'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'access-control-allow-origin': '*',
    'content-length': Buffer.byteLength(payload),
    'content-type': 'application/json; charset=utf-8',
  })
  response.end(payload)
}

function cleanHeaders(headers = {}) {
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([key, value]) =>
        value !== undefined && !HOP_BY_HOP_HEADERS.has(key.toLowerCase()),
    ),
  )
}

function readBody(request, limitBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > limitBytes) {
        reject(Object.assign(new Error('Request body is too large'), { status: 413 }))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })
}

function getBearerToken(request) {
  const authorization = request.headers.authorization
  if (authorization?.toLowerCase().startsWith('bearer ')) {
    return authorization.slice(7).trim()
  }
  const apiKey = request.headers['x-api-key']
  return Array.isArray(apiKey) ? apiKey[0] : apiKey
}

function joinUpstreamPath(basePath, suffix) {
  const normalizedBase = basePath.replace(/\/+$/, '')
  const normalizedSuffix = suffix.replace(/^\/+/, '')
  return `${normalizedBase}/${normalizedSuffix}`.replace(/\/+/g, '/')
}

function safeConnectorVersion(value) {
  return typeof value === 'string' && value.length <= 80
    ? value
    : 'mulsa-connector unknown'
}

function magpieEndpoint(state) {
  const raw =
    state.magpie?.endpoint ||
    process.env.MAGPIE_URL ||
    DEFAULT_MAGPIE_GATEWAY
  const base = String(raw).replace(/\/+$/, '')
  return base.endsWith('/v1') ? base : `${base}/v1`
}

function magpieProtocols(state) {
  return Array.isArray(state.magpie?.protocols) && state.magpie.protocols.length
    ? state.magpie.protocols
    : ['OpenAI Chat', 'OpenAI Responses', 'Anthropic Messages', 'Gemini']
}

function teamsStateFile(env = process.env) {
  return (
    env.MULSA_TEAMS_FILE ||
    path.join(env.MULSA_STATE_DIR || path.join(os.homedir(), '.mulsa'), 'teams.json')
  )
}

function readStoredTeams(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeStoredTeams(file, teams) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(teams, null, 2)}\n`)
}

export function createGatewayServer({
  host = '127.0.0.1',
  port = 8787,
  tunnelToken = process.env.MULSA_TUNNEL_TOKEN ?? DEFAULT_TUNNEL_TOKEN,
  apiKeys,
  initialState,
  pluginRegistry = createPluginRegistry(),
  teamsFile = teamsStateFile(),
  quiet = false,
} = {}) {
  const state = initialState ?? createInitialGatewayState()
  const store = createMulsaStore({ ephemeral: Boolean(initialState) })
  let teams = initialState ? [] : readStoredTeams(teamsFile)
  const routeKeys = apiKeys
    ? new Map(apiKeys)
    : new Map(
        state.routes.map((route) => [route.id, `msk_dev_${route.slug}`]),
      )
  const machineSockets = new Map()
  const pending = new Map()
  const pendingTurns = new Map()
  const webSocketServer = new WebSocketServer({ noServer: true })

  async function refreshDiscoveryState() {
    const machine = state.machines[0]
    if (!machine) return
    const nextMagpie = discoverMagpie()
    await refreshMagpieGateway(nextMagpie)
    const nextLocal = discoverLocalAgents({ machineId: machine.id })
    const rebuilt = createInitialGatewayState({
      machine,
      agents: nextLocal,
      magpie: nextMagpie,
    })
    const prevById = new Map(state.agents.map((item) => [item.id, item]))
    state.agents = rebuilt.agents.map((agent) => {
      const prev = prevById.get(agent.id)
      if (!prev) return agent
      return {
        ...agent,
        visibility: prev.visibility,
        shared: prev.shared,
        proxyEnabled: prev.proxyEnabled,
        requestsToday: prev.requestsToday,
      }
    })
    state.magpie = rebuilt.magpie
    machine.magpieEndpoint = nextMagpie.address || machine.magpieEndpoint
    machine.magpieStatus = nextMagpie.gatewayOnline
      ? 'connected'
      : 'disconnected'
    machine.protocols = nextMagpie.protocols
    machine.agentIds = state.agents
      .filter((agent) => agent.machineId === machine.id)
      .map((agent) => agent.id)
  }

  function failPendingForSocket(socket, message) {
    for (const [requestId, entry] of pending) {
      if (entry.socket !== socket) continue
      clearTimeout(entry.timer)
      if (!entry.response.headersSent) {
        writeJson(entry.response, 502, {
          error: 'connector_disconnected',
          message,
          requestId,
        })
      } else {
        entry.response.end()
      }
      pending.delete(requestId)
    }
  }

  webSocketServer.on('connection', (socket, request) => {
    const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`)
    const token =
      request.headers.authorization?.replace(/^Bearer\s+/i, '') ??
      url.searchParams.get('token')
    if (token !== tunnelToken) {
      socket.close(4401, 'Invalid connector token')
      return
    }

    let machineId = url.searchParams.get('machineId')
    if (!machineId) {
      socket.close(4400, 'machineId is required')
      return
    }

    const registerMachine = (nextMachineId) => {
      machineId = nextMachineId
      machineSockets.set(machineId, socket)
      let machine = state.machines.find((item) => item.id === machineId)
      if (!machine) {
        machine = {
          id: machineId,
          name: machineId,
          platform: 'remote',
          address: '远程设备',
          status: 'online',
          connectorVersion: 'mulsa-connector',
          latencyMs: 1,
          magpieStatus: 'disconnected',
          magpieEndpoint: '127.0.0.1:3425',
          protocols: [],
          agentIds: [],
        }
        state.machines.push(machine)
      } else {
        machine.status = 'online'
        machine.latencyMs = machine.latencyMs || 1
      }
      socket.send(
        JSON.stringify({
          type: 'hello-ack',
          machineId,
          relayTime: new Date().toISOString(),
        }),
      )
    }

    registerMachine(machineId)
    socket.on('message', (raw) => {
      let message
      try {
        message = JSON.parse(raw.toString())
      } catch {
        return
      }

      if (message.type === 'hello') {
        if (message.machineId && message.machineId !== machineId) {
          machineSockets.delete(machineId)
          registerMachine(String(message.machineId))
        }
        const machine = state.machines.find((item) => item.id === machineId)
        if (machine) {
          machine.connectorVersion = safeConnectorVersion(message.connectorVersion)
          machine.status = 'online'
          if (typeof message.machineName === 'string' && message.machineName) {
            machine.name = message.machineName.slice(0, 80)
          }
          if (typeof message.platform === 'string' && message.platform) {
            machine.platform = message.platform.slice(0, 80)
          }
          if (typeof message.address === 'string' && message.address) {
            machine.address = message.address.slice(0, 60)
          }
          if (typeof message.magpieEndpoint === 'string' && message.magpieEndpoint) {
            machine.magpieEndpoint = message.magpieEndpoint.slice(0, 120)
          }
          const isPrimaryLocal = state.machines[0]?.id === machineId
          if (!isPrimaryLocal && Array.isArray(message.agents)) {
            const addedIds = []
            for (const remoteAgent of message.agents.slice(0, 32)) {
              if (!remoteAgent || typeof remoteAgent.id !== 'string') continue
              const scopedId = `${machineId}-${remoteAgent.id}`
              addedIds.push(scopedId)
              const existing = state.agents.find((a) => a.id === scopedId)
              if (existing) {
                existing.status = 'online'
                existing.modelRoute = remoteAgent.modelRoute || existing.modelRoute
              } else {
                state.agents.push({
                  id: scopedId,
                  name: `${remoteAgent.name || remoteAgent.id} @ ${machine.name}`,
                  role: remoteAgent.role || '远程 Agent',
                  machineId,
                  runtime: remoteAgent.runtime || 'Remote Agent',
                  kind: remoteAgent.kind || 'builder',
                  accent: '#3b82f6',
                  softAccent: '#eff6ff',
                  command: remoteAgent.command || remoteAgent.id,
                  binary: '',
                  modelRoute: remoteAgent.modelRoute || 'magpie/default',
                  visibility: 'team',
                  shared: true,
                  proxyEnabled: false,
                  status: 'online',
                  requestsToday: 0,
                  source: remoteAgent.source || 'magpie',
                  executionMode: remoteAgent.executionMode || 'magpie-gateway',
                })
              }
            }
            machine.agentIds = addedIds
          }
        }
        return
      }

      if (message.type === 'magpie-status') {
        const machine = state.machines.find((item) => item.id === machineId)
        if (machine) {
          machine.magpieStatus =
            message.status === 'connected' ? 'connected' : 'disconnected'
          if (typeof message.endpoint === 'string' && message.endpoint) {
            machine.magpieEndpoint = message.endpoint.slice(0, 120)
          }
          machine.protocols =
            message.status === 'connected'
              ? Array.isArray(message.protocols)
                ? message.protocols.slice(0, 8)
                : magpieProtocols(state)
              : []
        }
        return
      }

      if (message.type === 'turn-event' || message.type === 'turn-done' || message.type === 'turn-error') {
        const turnEntry = pendingTurns.get(message.id)
        if (!turnEntry) return
        if (message.type === 'turn-event' && message.event) {
          turnEntry.send(message.event)
          return
        }
        clearTimeout(turnEntry.timer)
        pendingTurns.delete(message.id)
        if (message.type === 'turn-done') {
          turnEntry.send({ type: 'done', sessionId: message.sessionId || '' })
        } else {
          turnEntry.send({
            type: 'error',
            message: message.message || '远程 Agent 执行失败',
          })
        }
        turnEntry.end()
        return
      }

      const entry = pending.get(message.id)
      if (!entry) return
      const { response } = entry

      if (message.type === 'response-start') {
        const headers = cleanHeaders(message.headers)
        response.writeHead(Number(message.status) || 502, headers)
        entry.started = true
        return
      }
      if (message.type === 'chunk') {
        response.write(Buffer.from(message.data ?? '', 'base64'))
        return
      }
      if (message.type === 'end') {
        clearTimeout(entry.timer)
        pending.delete(message.id)
        response.end()
        return
      }
      if (message.type === 'error') {
        clearTimeout(entry.timer)
        pending.delete(message.id)
        if (!response.headersSent) {
          writeJson(response, 502, {
            error: 'upstream_proxy_error',
            message: message.message ?? 'The connector could not reach the upstream.',
            requestId: message.id,
          })
        } else {
          response.end()
        }
      }
    })

    socket.on('close', () => {
      if (machineSockets.get(machineId) === socket) {
        machineSockets.delete(machineId)
        const machine = state.machines.find((item) => item.id === machineId)
        if (machine) {
          machine.status = 'offline'
          machine.latencyMs = 0
        }
      }
      failPendingForSocket(socket, 'The machine connector disconnected.')
    })

    socket.on('error', () => {
      failPendingForSocket(socket, 'The machine connector failed.')
    })
  })

  async function proxyThroughTunnel(request, response, route, incomingUrl) {
    if (!route.active) {
      writeJson(response, 503, {
        error: 'route_paused',
        message: 'This shared API route is paused.',
      })
      return
    }

    if (route.authRequired) {
      const expectedKey = routeKeys.get(route.id)
      if (!expectedKey || getBearerToken(request) !== expectedKey) {
        writeJson(response, 401, {
          error: 'invalid_api_key',
          message: 'A valid Mulsa shared-API key is required.',
        })
        return
      }
    }

    const socket = machineSockets.get(route.machineId)
    if (!socket || socket.readyState !== socket.OPEN) {
      writeJson(response, 503, {
        error: 'machine_offline',
        message: `Machine ${route.machineId} has no active outbound connector.`,
      })
      return
    }

    let body
    try {
      body = await readBody(request)
    } catch (error) {
      writeJson(response, error.status ?? 400, {
        error: 'invalid_request_body',
        message: error.message,
      })
      return
    }

    const prefix = `/g/${route.slug}`
    const suffix = incomingUrl.pathname.slice(prefix.length) || '/'
    const upstream = new URL(route.upstream)
    const upstreamPath = `${joinUpstreamPath(upstream.pathname, suffix)}${incomingUrl.search}`
    const requestId = randomUUID()
    const timer = setTimeout(() => {
      const entry = pending.get(requestId)
      if (!entry) return
      pending.delete(requestId)
      if (!entry.response.headersSent) {
        writeJson(entry.response, 504, {
          error: 'connector_timeout',
          message: 'The machine connector did not respond in time.',
          requestId,
        })
      } else {
        entry.response.end()
      }
    }, 120_000)

    pending.set(requestId, {
      response,
      socket,
      started: false,
      timer,
      createdAt: Date.now(),
    })
    socket.send(
      JSON.stringify({
        type: 'proxy-request',
        id: requestId,
        service: route.service,
        routeId: route.id,
        method: request.method,
        upstreamPath,
        headers: cleanHeaders(request.headers),
        bodyBase64: body.toString('base64'),
      }),
    )
    request.on('aborted', () => {
      const entry = pending.get(requestId)
      if (!entry) return
      clearTimeout(entry.timer)
      pending.delete(requestId)
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify({ type: 'cancel', id: requestId }))
      }
    })
  }

  const server = http.createServer(async (request, response) => {
    const incomingUrl = new URL(
      request.url,
      `http://${request.headers.host ?? 'localhost'}`,
    )

    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'access-control-allow-headers': 'authorization, content-type, x-api-key',
        'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'access-control-allow-origin': '*',
      })
      response.end()
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/runtime/access') {
      const addr = server.address()
      const actualPort = typeof addr === 'object' && addr ? addr.port : port
      const lanIps = getLanAddresses()
      writeJson(response, 200, {
        host,
        port: actualPort,
        lanEnabled: host === '0.0.0.0' || host === '::',
        localUrl: `http://127.0.0.1:${actualPort}`,
        lanUrls: lanIps.map((ip) => `http://${ip}:${actualPort}`),
        webUiReady: fs.existsSync(path.join(DIST_DIR, 'index.html')),
        onlineMachines: machineSockets.size,
      })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/connector/mulsa-connector.mjs') {
      const scriptPath = path.resolve(
        path.dirname(new URL(import.meta.url).pathname),
        'standalone-connector.mjs',
      )
      const body = fs.readFileSync(scriptPath, 'utf8')
      response.writeHead(200, {
        'access-control-allow-origin': '*',
        'content-type': 'application/javascript; charset=utf-8',
        'content-length': Buffer.byteLength(body),
      })
      response.end(body)
      return
    }

    function resolvePublicOrigins(request) {
      const addr = server.address()
      const actualPort = typeof addr === 'object' && addr ? addr.port : port
      const configured = (process.env.MULSA_PUBLIC_URL || '').trim().replace(/\/+$/, '')
      if (configured) {
        const isHttps = configured.startsWith('https://')
        const hostPart = configured.replace(/^https?:\/\//i, '')
        return {
          httpBase: configured,
          wsBase: `${isHttps ? 'wss' : 'ws'}://${hostPart}/tunnel/connect`,
        }
      }
      const proto = String(request.headers['x-forwarded-proto'] || 'http')
        .split(',')[0]
        .trim()
        .toLowerCase()
      const hostHeader =
        request.headers['x-forwarded-host'] ||
        request.headers.host ||
        `${getLanAddresses()[0] || '127.0.0.1'}:${actualPort}`
      const isHttps = proto === 'https'
      return {
        httpBase: `${isHttps ? 'https' : 'http'}://${hostHeader}`,
        wsBase: `${isHttps ? 'wss' : 'ws'}://${hostHeader}/tunnel/connect`,
      }
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/connector/install.ps1') {
      const { httpBase, wsBase } = resolvePublicOrigins(request)
      const ps1 = [
        '$ErrorActionPreference = "Stop"',
        '$dir = Join-Path $HOME ".mulsa"',
        'New-Item -ItemType Directory -Force -Path $dir | Out-Null',
        '$script = Join-Path $dir "connector.mjs"',
        `Write-Host "[Mulsa] Downloading connector from ${httpBase}..."`,
        `Invoke-WebRequest -Uri "${httpBase}/connector/mulsa-connector.mjs" -OutFile $script`,
        `Write-Host "[Mulsa] Connecting to ${wsBase}..."`,
        `node $script --relay "${wsBase}" --token "${tunnelToken}"`,
        '',
      ].join('\r\n')
      response.writeHead(200, {
        'access-control-allow-origin': '*',
        'content-type': 'text/plain; charset=utf-8',
        'content-length': Buffer.byteLength(ps1),
      })
      response.end(ps1)
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/connector/install.sh') {
      const { httpBase, wsBase } = resolvePublicOrigins(request)
      const sh = [
        '#!/usr/bin/env sh',
        'set -e',
        'mkdir -p "$HOME/.mulsa"',
        `curl -fsSL "${httpBase}/connector/mulsa-connector.mjs" -o "$HOME/.mulsa/connector.mjs"`,
        `exec node "$HOME/.mulsa/connector.mjs" --relay "${wsBase}" --token "${tunnelToken}"`,
        '',
      ].join('\n')
      response.writeHead(200, {
        'access-control-allow-origin': '*',
        'content-type': 'text/plain; charset=utf-8',
        'content-length': Buffer.byteLength(sh),
      })
      response.end(sh)
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/gateway/invite') {
      const addr = server.address()
      const actualPort = typeof addr === 'object' && addr ? addr.port : port
      const lanIps = getLanAddresses()
      const primaryIp = lanIps[0] || '127.0.0.1'
      const configured = (process.env.MULSA_PUBLIC_URL || '').trim().replace(/\/+$/, '')
      const httpBase = configured || `http://${primaryIp}:${actualPort}`
      const relayUrl = configured
        ? `${configured.startsWith('https://') ? 'wss' : 'ws'}://${configured.replace(/^https?:\/\//i, '')}/tunnel/connect`
        : `ws://${primaryIp}:${actualPort}/tunnel/connect`
      const windowsCommand = `irm ${httpBase}/connector/install.ps1 | iex`
      const unixCommand = `curl -fsSL ${httpBase}/connector/install.sh | sh`
      const joinCommand = `MULSA_RELAY_URL=${relayUrl} MULSA_TUNNEL_TOKEN=${tunnelToken} node server/connector.mjs`
      writeJson(response, 200, {
        relayUrl,
        localRelayUrl: `ws://127.0.0.1:${actualPort}/tunnel/connect`,
        publicUrl: configured || null,
        lanIps,
        tokenPreview: `${tunnelToken.slice(0, 8)}••••`,
        windowsCommand,
        unixCommand,
        joinCommand,
      })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/gateway/health') {
      writeJson(response, 200, {
        ok: true,
        service: 'mulsa-gateway',
        onlineMachines: machineSockets.size,
        connectedMachines: [...machineSockets.keys()],
        pendingRequests: pending.size,
      })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/gateway/state') {
      writeJson(response, 200, {
        ...state,
        onlineMachineIds: [...machineSockets.keys()],
      })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/local-agents') {
      writeJson(response, 200, {
        agents: state.agents,
        scannedAt: new Date().toISOString(),
      })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/plugins') {
      writeJson(response, 200, {
        plugins: pluginRegistry.list(),
        magpiePlugins: state.magpie?.plugins ?? [],
        stateFile: pluginRegistry.stateFile,
      })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/magpie/telemetry') {
      writeJson(response, 200, {
        ...readMagpieTelemetry(),
        mulsaLogs: store.getRequestLogs(),
      })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/sessions') {
      writeJson(response, 200, { sessions: store.getSessions() })
      return
    }

    if (request.method === 'PUT' && incomingUrl.pathname === '/api/sessions') {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      const saved = store.saveSessions(input.sessions)
      writeJson(response, 200, { ok: true, sessions: saved })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/tasks') {
      writeJson(response, 200, { tasks: store.getTasks() })
      return
    }

    if (request.method === 'POST' && incomingUrl.pathname === '/api/tasks') {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      const task = store.createTask(input)
      writeJson(response, 201, { task, tasks: store.getTasks() })
      return
    }

    const taskRoute = incomingUrl.pathname.match(/^\/api\/tasks\/([^/]+)$/)
    if (taskRoute && request.method === 'PATCH') {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      const task = store.updateTask(decodeURIComponent(taskRoute[1]), input)
      if (!task) {
        writeJson(response, 404, { error: 'task_not_found' })
        return
      }
      writeJson(response, 200, { task, tasks: store.getTasks() })
      return
    }

    if (taskRoute && request.method === 'DELETE') {
      const tasks = store.deleteTask(decodeURIComponent(taskRoute[1]))
      writeJson(response, 200, { ok: true, tasks })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/projects') {
      writeJson(response, 200, { projects: store.getProjects() })
      return
    }

    if (request.method === 'POST' && incomingUrl.pathname === '/api/projects') {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      try {
        const project = store.addProject(input.path, input.name)
        writeJson(response, 201, { project, projects: store.getProjects() })
      } catch (error) {
        writeJson(response, 400, {
          error: 'invalid_project',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    const projectDiffRoute = incomingUrl.pathname.match(
      /^\/api\/projects\/([^/]+)\/diff$/,
    )
    if (projectDiffRoute && request.method === 'GET') {
      const project = store
        .getProjects()
        .find((p) => p.id === decodeURIComponent(projectDiffRoute[1]))
      if (!project) {
        writeJson(response, 404, { error: 'project_not_found' })
        return
      }
      writeJson(response, 200, { project, ...readProjectDiff(project.path) })
      return
    }

    const projectDeleteRoute = incomingUrl.pathname.match(/^\/api\/projects\/([^/]+)$/)
    if (projectDeleteRoute && request.method === 'DELETE') {
      const projects = store.removeProject(decodeURIComponent(projectDeleteRoute[1]))
      writeJson(response, 200, { ok: true, projects })
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/teams') {
      writeJson(response, 200, { teams })
      return
    }

    if (request.method === 'POST' && incomingUrl.pathname === '/api/teams') {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      const name = String(input.name || '').trim().slice(0, 60)
      const agentIds = Array.isArray(input.agentIds)
        ? [...new Set(input.agentIds.map(String).filter(Boolean))]
        : []
      if (!name || agentIds.length === 0) {
        writeJson(response, 400, {
          error: 'invalid_team',
          message: '团队名称不能为空，且至少需要选择一个 Agent。',
        })
        return
      }
      const leadAgentId = agentIds.includes(String(input.leadAgentId || ''))
        ? String(input.leadAgentId)
        : agentIds[0]
      const team = {
        id: `team-${Date.now()}-${randomBytes(2).toString('hex')}`,
        name,
        description: String(input.description || '').trim().slice(0, 240),
        leadAgentId,
        agentIds,
        accent: String(input.accent || '#3f6fb5'),
        softAccent: String(input.softAccent || '#eaf2fb'),
      }
      teams = [team, ...teams]
      if (!initialState) writeStoredTeams(teamsFile, teams)
      writeJson(response, 201, { team, teams })
      return
    }

    const teamDelete = incomingUrl.pathname.match(/^\/api\/teams\/([^/]+)$/)
    if (request.method === 'DELETE' && teamDelete) {
      teams = teams.filter((item) => item.id !== teamDelete[1])
      if (!initialState) writeStoredTeams(teamsFile, teams)
      writeJson(response, 200, { ok: true, teams })
      return
    }

    if (request.method === 'POST' && incomingUrl.pathname === '/api/magpie/refresh') {
      try {
        await refreshDiscoveryState()
        writeJson(response, 200, {
          ok: true,
          magpie: state.magpie,
          agents: state.agents,
          machines: state.machines,
        })
      } catch (error) {
        writeJson(response, 500, {
          error: 'magpie_refresh_failed',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    const magpieAgentPatch = incomingUrl.pathname.match(
      /^\/api\/magpie\/agents\/([^/]+)$/,
    )
    if (request.method === 'PATCH' && magpieAgentPatch) {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      const agentId = decodeURIComponent(magpieAgentPatch[1])
      const target = state.agents.find(
        (item) => item.id === agentId || item.magpie?.agentId === agentId,
      )
      const magpieId = target?.magpie?.agentId || agentId
      try {
        const result = updateMagpieAgent(magpieId, {
          action: input.action,
          model: input.model,
          fields: input.fields,
        })
        await refreshDiscoveryState()
        const updatedAgent =
          state.agents.find(
            (item) => item.id === agentId || item.magpie?.agentId === magpieId,
          ) || null
        writeJson(response, 200, {
          ok: true,
          output: result.output,
          agent: updatedAgent,
          agents: state.agents,
          magpie: state.magpie,
        })
      } catch (error) {
        writeJson(response, 400, {
          error: 'magpie_update_failed',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    if (request.method === 'GET' && incomingUrl.pathname === '/api/magpie/profiles') {
      writeJson(response, 200, { profiles: listMagpieProfiles() })
      return
    }

    if (request.method === 'POST' && incomingUrl.pathname === '/api/magpie/profiles') {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      try {
        const result = saveMagpieProfile(input.name)
        writeJson(response, 201, {
          ok: true,
          ...result,
          profiles: listMagpieProfiles(),
        })
      } catch (error) {
        writeJson(response, 400, {
          error: 'magpie_profile_save_failed',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    const profileUse = incomingUrl.pathname.match(
      /^\/api\/magpie\/profiles\/([^/]+)\/use$/,
    )
    if (request.method === 'POST' && profileUse) {
      try {
        const result = useMagpieProfile(decodeURIComponent(profileUse[1]))
        await refreshDiscoveryState()
        writeJson(response, 200, {
          ok: true,
          ...result,
          profiles: listMagpieProfiles(),
          agents: state.agents,
          magpie: state.magpie,
        })
      } catch (error) {
        writeJson(response, 400, {
          error: 'magpie_profile_use_failed',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    const profileDelete = incomingUrl.pathname.match(
      /^\/api\/magpie\/profiles\/([^/]+)$/,
    )
    if (request.method === 'DELETE' && profileDelete) {
      try {
        const result = removeMagpieProfile(decodeURIComponent(profileDelete[1]))
        writeJson(response, 200, {
          ok: true,
          ...result,
          profiles: listMagpieProfiles(),
        })
      } catch (error) {
        writeJson(response, 400, {
          error: 'magpie_profile_delete_failed',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    const routeTest = incomingUrl.pathname.match(
      /^\/api\/gateway\/routes\/([^/]+)\/test$/,
    )
    if (request.method === 'POST' && routeTest) {
      const route = state.routes.find((item) => item.id === routeTest[1])
      if (!route) {
        writeJson(response, 404, { error: 'route_not_found' })
        return
      }
      const started = Date.now()
      try {
        const upstream = route.upstream.replace(/\/+$/, '')
        const probe = await fetch(`${upstream}/models`, {
          signal: AbortSignal.timeout(3000),
        })
        const latencyMs = Date.now() - started
        route.latencyMs = latencyMs
        writeJson(response, 200, {
          ok: probe.ok,
          status: probe.status,
          latencyMs,
          upstream: `${upstream}/models`,
        })
      } catch (error) {
        writeJson(response, 502, {
          ok: false,
          error: 'upstream_unreachable',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    if (
      request.method === 'POST' &&
      incomingUrl.pathname === '/api/sessions/turn'
    ) {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      const prompt =
        typeof input.prompt === 'string' ? input.prompt.trim() : ''
      if (!prompt || prompt.length > 200_000) {
        writeJson(response, 400, {
          error: 'invalid_prompt',
          message: '消息不能为空，且不能超过 200000 个字符。',
        })
        return
      }
      const agent = state.agents.find((item) => item.id === input.agentId)
      const isRemoteAgent = Boolean(
        agent &&
          state.machines[0] &&
          agent.machineId &&
          agent.machineId !== state.machines[0].id,
      )
      const canUseMagpieGateway = Boolean(
        state.magpie?.gatewayOnline &&
          (agent?.executionMode === 'magpie-gateway' ||
            agent?.magpie?.model ||
            agent?.magpie?.provider === 'magpie' ||
            typeof input.modelOverride === 'string'),
      )
      if (
        !agent ||
        agent.status === 'offline' ||
        (!isRemoteAgent && !agent.binary && !canUseMagpieGateway)
      ) {
        writeJson(response, 409, {
          error: 'agent_not_runnable',
          message:
            '这个 Agent 没有找到可执行的本机 CLI，且本机 Magpie 网关当前不可用。',
        })
        return
      }

      if (isRemoteAgent) {
        const remoteSocket = machineSockets.get(agent.machineId)
        if (!remoteSocket || remoteSocket.readyState !== remoteSocket.OPEN) {
          writeJson(response, 503, {
            error: 'remote_machine_offline',
            message: `远程设备 ${agent.machineId} 当前未在线。`,
          })
          return
        }
        response.writeHead(200, {
          'access-control-allow-origin': '*',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'content-type': 'application/x-ndjson; charset=utf-8',
        })
        const turnId = randomUUID()
        const startedAt = Date.now()
        const send = (event) => {
          if (!response.destroyed && !response.writableEnded) {
            response.write(`${JSON.stringify(event)}\n`)
          }
        }
        const end = () => {
          store.recordRequestLog({
            agentId: agent.id,
            agentName: agent.name,
            machineId: agent.machineId,
            model: agent.modelRoute,
            durationMs: Date.now() - startedAt,
            mode: 'remote-tunnel',
          })
          if (!response.writableEnded) response.end()
        }
        const timer = setTimeout(() => {
          if (!pendingTurns.has(turnId)) return
          pendingTurns.delete(turnId)
          send({ type: 'error', message: '远程设备执行超时' })
          end()
        }, 120_000)
        pendingTurns.set(turnId, { send, end, timer })
        response.on('close', () => {
          if (pendingTurns.has(turnId)) {
            clearTimeout(timer)
            pendingTurns.delete(turnId)
            if (remoteSocket.readyState === remoteSocket.OPEN) {
              remoteSocket.send(JSON.stringify({ type: 'cancel', id: turnId }))
            }
          }
        })
        agent.requestsToday = (agent.requestsToday || 0) + 1
        remoteSocket.send(
          JSON.stringify({
            type: 'exec-turn',
            id: turnId,
            agentId: agent.id,
            prompt,
            cwd: typeof input.cwd === 'string' ? input.cwd : '',
            runtimeSessionId:
              typeof input.runtimeSessionId === 'string'
                ? input.runtimeSessionId.slice(0, 200)
                : '',
            modelOverride:
              typeof input.modelOverride === 'string'
                ? input.modelOverride.slice(0, 160)
                : '',
            systemPrompt:
              typeof input.systemPrompt === 'string'
                ? input.systemPrompt.slice(0, 8000)
                : '',
          }),
        )
        return
      }

      response.writeHead(200, {
        'access-control-allow-origin': '*',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'content-type': 'application/x-ndjson; charset=utf-8',
      })
      const controller = new AbortController()
      const startedAt = Date.now()
      response.on('close', () => {
        if (!response.writableEnded) controller.abort()
      })
      const send = (event) => {
        if (!response.destroyed && !response.writableEnded) {
          response.write(`${JSON.stringify(event)}\n`)
        }
      }
      try {
        agent.requestsToday = (agent.requestsToday || 0) + 1
        const requestedCwd =
          typeof input.cwd === 'string' &&
          input.cwd.trim() &&
          fs.existsSync(input.cwd.trim())
            ? input.cwd.trim()
            : process.env.MULSA_WORKSPACE || process.cwd()
        const result = await runSessionTurn({
          agent,
          prompt,
          cwd: requestedCwd,
          runtimeSessionId:
            typeof input.runtimeSessionId === 'string'
              ? input.runtimeSessionId.slice(0, 200)
              : '',
          magpieEndpoint: state.magpie?.gatewayOnline
            ? magpieEndpoint(state)
            : '',
          modelOverride:
            typeof input.modelOverride === 'string'
              ? input.modelOverride.slice(0, 160)
              : '',
          fallbackModels: state.magpie?.models ?? [],
          systemPrompt:
            typeof input.systemPrompt === 'string'
              ? input.systemPrompt.slice(0, 8000)
              : '',
          signal: controller.signal,
          onEvent: send,
        })
        store.recordRequestLog({
          agentId: agent.id,
          agentName: agent.name,
          machineId: agent.machineId,
          model: agent.magpie?.model || agent.modelRoute,
          durationMs: Date.now() - startedAt,
          mode: agent.binary ? 'local-cli' : 'magpie-gateway',
        })
        if (!controller.signal.aborted) {
          send({ type: 'done', sessionId: result.sessionId || '' })
        }
      } catch (error) {
        send({
          type: 'error',
          message:
            error instanceof Error ? error.message : 'Agent 本轮执行失败',
        })
      } finally {
        if (!response.writableEnded) response.end()
      }
      return
    }

    const pluginInstall = incomingUrl.pathname.match(
      /^\/api\/plugins\/([^/]+)\/install$/,
    )
    if (pluginInstall && ['POST', 'DELETE'].includes(request.method)) {
      const plugin =
        request.method === 'POST'
          ? pluginRegistry.install(pluginInstall[1])
          : pluginRegistry.uninstall(pluginInstall[1])
      if (!plugin) {
        writeJson(response, 404, { error: 'plugin_not_found' })
        return
      }
      writeJson(response, 200, plugin)
      return
    }

    if (
      request.method === 'POST' &&
      incomingUrl.pathname === '/api/gateway/routes'
    ) {
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      const slug =
        typeof input.slug === 'string' && /^[a-z0-9-]{2,40}$/.test(input.slug)
          ? input.slug
          : `shared-${state.routes.length + 1}`
      const id =
        typeof input.id === 'string' && input.id.length <= 80
          ? input.id
          : randomUUID()
      const route = {
        id,
        slug,
        name: String(input.name ?? 'Shared API').slice(0, 80),
        machineId: String(
          input.machineId ?? state.machines[0]?.id ?? localMachineId(),
        ),
        service: 'magpie',
        upstream: String(
          input.upstream ?? magpieEndpoint(state),
        ),
        protocols: Array.isArray(input.protocols) ? input.protocols : [],
        allowedAgentIds: Array.isArray(input.allowedAgentIds)
          ? input.allowedAgentIds
          : [],
        active: input.active !== false,
        requestsToday: 0,
        errorRate: 0,
        latencyMs: Number(input.latencyMs) || 0,
        keyPreview: `msk_live_••••_${randomBytes(2).toString('hex')}`,
        rateLimit: String(input.rateLimit ?? '60 req/min'),
        authRequired: input.authRequired !== false,
      }
      state.routes.unshift(route)
      routeKeys.set(route.id, `msk_created_${randomBytes(6).toString('hex')}`)
      writeJson(response, 201, { ...route, key: routeKeys.get(route.id) })
      return
    }

    const routePatch = incomingUrl.pathname.match(
      /^\/api\/gateway\/routes\/([^/]+)$/,
    )
    if (request.method === 'PATCH' && routePatch) {
      const route = state.routes.find((item) => item.id === routePatch[1])
      if (!route) {
        writeJson(response, 404, { error: 'route_not_found' })
        return
      }
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      if (typeof input.active === 'boolean') route.active = input.active
      if (Array.isArray(input.allowedAgentIds)) {
        route.allowedAgentIds = input.allowedAgentIds.map(String)
      }
      if (typeof input.rateLimit === 'string') route.rateLimit = input.rateLimit
      writeJson(response, 200, route)
      return
    }

    const agentPatch = incomingUrl.pathname.match(
      /^\/api\/gateway\/agents\/([^/]+)$/,
    )
    if (request.method === 'PATCH' && agentPatch) {
      const agent = state.agents.find((item) => item.id === agentPatch[1])
      if (!agent) {
        writeJson(response, 404, { error: 'agent_not_found' })
        return
      }
      let input
      try {
        input = JSON.parse((await readBody(request)).toString() || '{}')
      } catch {
        writeJson(response, 400, { error: 'invalid_json' })
        return
      }
      if (['team', 'members', 'private'].includes(input.visibility)) {
        agent.visibility = input.visibility
      }
      if (typeof input.shared === 'boolean') {
        agent.shared = input.shared
        if (!input.shared) agent.proxyEnabled = false
      }
      if (typeof input.proxyEnabled === 'boolean') {
        agent.proxyEnabled = input.proxyEnabled
        if (input.proxyEnabled) agent.shared = true
      }
      const autoRouteId = `agent-proxy-${agent.id}`
      if (agent.proxyEnabled && agent.shared) {
        if (!state.routes.some((route) => route.id === autoRouteId)) {
          state.routes.unshift({
            id: autoRouteId,
            slug: `models-${agent.id}`,
            name: `${agent.name} · 模型 API`,
            machineId: agent.machineId,
            service: 'magpie',
            upstream: magpieEndpoint(state),
            protocols: magpieProtocols(state),
            allowedAgentIds: [agent.id],
            active: true,
            requestsToday: 0,
            errorRate: 0,
            latencyMs: 0,
            keyPreview: `msk_agent_••••_${randomBytes(2).toString('hex')}`,
            rateLimit: '120 req/min',
            authRequired: true,
            autoGenerated: true,
            sourceAgentId: agent.id,
            modelRoute: agent.modelRoute,
          })
          routeKeys.set(
            autoRouteId,
            `msk_agent_${randomBytes(8).toString('hex')}`,
          )
        }
      } else {
        const routeIndex = state.routes.findIndex(
          (route) => route.id === autoRouteId,
        )
        if (routeIndex >= 0) state.routes.splice(routeIndex, 1)
        routeKeys.delete(autoRouteId)
      }
      writeJson(response, 200, agent)
      return
    }

    const sharedApi = incomingUrl.pathname.match(/^\/g\/([^/]+)(?:\/.*)?$/)
    if (sharedApi) {
      const route = state.routes.find((item) => item.slug === sharedApi[1])
      if (!route) {
        writeJson(response, 404, {
          error: 'route_not_found',
          message: 'No shared API is published at this path.',
        })
        return
      }
      await proxyThroughTunnel(request, response, route, incomingUrl)
      return
    }

    if (tryServeStatic(request, response, incomingUrl.pathname)) {
      return
    }

    writeJson(response, 404, { error: 'not_found' })
  })

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`)
    if (url.pathname !== '/tunnel/connect') {
      socket.destroy()
      return
    }
    webSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
      webSocketServer.emit('connection', webSocket, request)
    })
  })

  return {
    server,
    state,
    machineSockets,
    pending,
    routeKeys,
    async start() {
      if (!initialState && state.magpie) {
        await refreshMagpieGateway(state.magpie)
        const machine = state.machines.find(
          (item) => item.id === state.magpie.machineId,
        )
        if (machine) {
          machine.magpieEndpoint =
            state.magpie.address || machine.magpieEndpoint
          machine.magpieStatus = state.magpie.gatewayOnline
            ? 'connected'
            : 'disconnected'
          machine.protocols = state.magpie.protocols
        }
      }
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, host, () => {
          server.off('error', reject)
          if (!quiet) {
            const address = server.address()
            const actualPort = typeof address === 'object' ? address.port : port
            console.log(`Mulsa Gateway listening on http://${host}:${actualPort}`)
            console.log(`Tunnel endpoint ws://${host}:${actualPort}/tunnel/connect`)
          }
          resolve()
        })
      })
      return server.address()
    },
    async stop() {
      for (const entry of pending.values()) clearTimeout(entry.timer)
      pending.clear()
      for (const socket of webSocketServer.clients) socket.terminate()
      await new Promise((resolve) => webSocketServer.close(() => resolve()))
      if (server.listening) {
        await new Promise((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        )
      }
    },
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const lanFlag =
    process.argv.includes('--lan') || process.env.MULSA_LAN === '1'
  const host =
    process.env.MULSA_HOST || (lanFlag ? '0.0.0.0' : '127.0.0.1')
  const gateway = createGatewayServer({
    host,
    port: Number(process.env.MULSA_GATEWAY_PORT ?? 8787),
  })
  gateway.start().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  process.on('SIGINT', async () => {
    await gateway.stop()
    process.exit(0)
  })
}
