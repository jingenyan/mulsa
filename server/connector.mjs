import http from 'node:http'
import https from 'node:https'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import WebSocket from 'ws'
import { discoverLocalAgents, localMachineId } from './local-agents.mjs'
import { discoverMagpie, MAGPIE_PROTOCOLS } from './magpie.mjs'
import { runSessionTurn } from './session-runner.mjs'

function detectLanIp() {
  const ifaces = os.networkInterfaces()
  for (const entries of Object.values(ifaces)) {
    for (const info of entries || []) {
      if (info && info.family === 'IPv4' && !info.internal) {
        return info.address
      }
    }
  }
  return '127.0.0.1'
}

const DEFAULT_RELAY_URL = 'ws://127.0.0.1:8787/tunnel/connect'
const DEFAULT_MAGPIE_URL = 'http://127.0.0.1:3425'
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

function cleanHeaders(headers = {}) {
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([key, value]) =>
        value !== undefined && !HOP_BY_HOP_HEADERS.has(key.toLowerCase()),
    ),
  )
}

function sendJson(socket, message) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message))
  }
}

function probeMagpie(target, token) {
  return new Promise((resolve) => {
    let url
    try {
      url = new URL(target)
      const basePath = url.pathname.replace(/\/+$/, '')
      url.pathname = basePath.endsWith('/v1')
        ? `${basePath}/models`
        : `${basePath}/v1/models`
    } catch {
      resolve(false)
      return
    }
    const transport = url.protocol === 'https:' ? https : http
    const request = transport.get(
      url,
      {
        headers: token ? { authorization: `Bearer ${token}` } : {},
        timeout: 1800,
      },
      (response) => {
        response.resume()
        resolve(
          (response.statusCode >= 200 && response.statusCode < 300) ||
            response.statusCode === 401,
        )
      },
    )
    request.on('timeout', () => {
      request.destroy()
      resolve(false)
    })
    request.on('error', () => resolve(false))
  })
}

export function connectConnector({
  relayUrl = DEFAULT_RELAY_URL,
  machineId = process.env.MULSA_MACHINE_ID ?? localMachineId(),
  token = process.env.MULSA_TUNNEL_TOKEN ?? 'mulsa-dev-connector-token',
  connectorVersion = 'mulsa-connector 0.8.2',
  localTargets = {
    magpie: process.env.MAGPIE_URL ?? DEFAULT_MAGPIE_URL,
  },
  localAuthTokens = {
    magpie: process.env.MAGPIE_API_KEY ?? 'magpie',
  },
  reconnect = true,
  logger = console,
} = {}) {
  let socket
  let reconnectTimer
  let reconnectAttempts = 0
  let closed = false
  const activeRequests = new Map()
  const magpieState = discoverMagpie()
  const magpieTarget =
    localTargets.magpie || magpieState.gatewayUrl || DEFAULT_MAGPIE_URL
  let magpieHost = '127.0.0.1:3425'
  try {
    magpieHost = new URL(magpieTarget).host
  } catch {
    // Keep the default host when MAGPIE_URL is not a full URL.
  }

  function forward(socketInstance, message) {
    const target = new URL(
      localTargets[message.service] ?? localTargets.magpie,
    )
    const path = message.upstreamPath || '/'
    const headers = {
      ...cleanHeaders(message.headers),
      host: target.host,
      'x-mulsa-route': message.routeId ?? '',
    }
    const originalAuthorization = headers.authorization
    const originalApiKey = headers['x-api-key']
    const originalGoogleKey = headers['x-goog-api-key']
    delete headers.authorization
    delete headers['x-api-key']
    delete headers['x-goog-api-key']
    const localToken = localAuthTokens[message.service] ?? localAuthTokens.magpie
    if (localToken) {
      if (originalAuthorization) headers.authorization = `Bearer ${localToken}`
      if (originalApiKey) headers['x-api-key'] = localToken
      if (originalGoogleKey) headers['x-goog-api-key'] = localToken
      if (
        !originalAuthorization &&
        !originalApiKey &&
        !originalGoogleKey
      ) {
        headers.authorization = `Bearer ${localToken}`
      }
    }
    const transport = target.protocol === 'https:' ? https : http
    const request = transport.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        method: message.method,
        path,
        headers,
      },
      (upstreamResponse) => {
        sendJson(socketInstance, {
          type: 'response-start',
          id: message.id,
          status: upstreamResponse.statusCode,
          headers: upstreamResponse.headers,
        })
        upstreamResponse.on('data', (chunk) => {
          sendJson(socketInstance, {
            type: 'chunk',
            id: message.id,
            data: chunk.toString('base64'),
          })
        })
        upstreamResponse.on('end', () => {
          activeRequests.delete(message.id)
          sendJson(socketInstance, { type: 'end', id: message.id })
        })
        upstreamResponse.on('error', (error) => {
          activeRequests.delete(message.id)
          sendJson(socketInstance, {
            type: 'error',
            id: message.id,
            message: error.message,
          })
        })
      },
    )

    activeRequests.set(message.id, request)
    request.setTimeout(30_000, () => {
      request.destroy(new Error('Local upstream timed out'))
    })
    request.on('error', (error) => {
      activeRequests.delete(message.id)
      sendJson(socketInstance, {
        type: 'error',
        id: message.id,
        message: `Cannot reach ${target.origin}: ${error.message}`,
      })
    })
    if (message.bodyBase64) {
      request.write(Buffer.from(message.bodyBase64, 'base64'))
    }
    request.end()
  }

  function open() {
    const url = new URL(relayUrl)
    url.searchParams.set('machineId', machineId)
    url.searchParams.set('token', token)
    socket = new WebSocket(url, {
      handshakeTimeout: 10_000,
      headers: { authorization: `Bearer ${token}` },
    })

    socket.on('open', () => {
      reconnectAttempts = 0
      const localAgents = discoverLocalAgents({ machineId })
      const remoteAgents = [
        ...localAgents,
        ...(magpieState.agents || [])
          .filter((ma) => !localAgents.some((la) => la.id === ma.id))
          .map((ma) => ({
            id: ma.id,
            name: ma.name,
            role: '远程 Magpie Agent',
            machineId,
            runtime: `${ma.name} · Magpie`,
            kind: 'builder',
            command: ma.id,
            binary: '',
            modelRoute: ma.model || 'magpie/default',
            source: 'magpie',
            executionMode: 'magpie-gateway',
            status: 'online',
          })),
      ]
      sendJson(socket, {
        type: 'hello',
        machineId,
        machineName: process.env.MULSA_MACHINE_NAME?.trim() || os.hostname(),
        platform: `${os.platform()} ${os.release()} · ${os.arch()}`,
        address: detectLanIp(),
        connectorVersion,
        services: Object.keys(localTargets),
        magpieEndpoint: magpieHost,
        agents: remoteAgents,
      })
      void probeMagpie(magpieTarget, localAuthTokens.magpie).then((online) => {
        sendJson(socket, {
          type: 'magpie-status',
          status: online ? 'connected' : 'disconnected',
          endpoint: magpieHost,
          protocols: online ? MAGPIE_PROTOCOLS : [],
        })
      })
      logger.log(`Mulsa Connector connected: ${machineId} → ${relayUrl}`)
    })

    socket.on('message', (raw) => {
      let message
      try {
        message = JSON.parse(raw.toString())
      } catch {
        return
      }
      if (message.type === 'proxy-request') {
        forward(socket, message)
      }
      if (message.type === 'exec-turn') {
        const localAgents = discoverLocalAgents({ machineId })
        const rawAgentId = String(message.agentId || '').replace(
          new RegExp(`^${machineId}-`),
          '',
        )
        const matched =
          localAgents.find((a) => a.id === rawAgentId) ||
          (magpieState.agents || [])
            .filter((ma) => ma.id === rawAgentId)
            .map((ma) => ({
              id: ma.id,
              name: ma.name,
              command: ma.id,
              binary: '',
              magpie: { model: ma.model },
              modelRoute: ma.model || 'magpie/default',
            }))[0]
        const controller = new AbortController()
        activeRequests.set(message.id, { destroy: () => controller.abort() })
        void runSessionTurn({
          agent: matched || {
            id: rawAgentId,
            name: rawAgentId,
            command: rawAgentId,
            binary: '',
            modelRoute: message.modelOverride || 'magpie/default',
          },
          prompt: String(message.prompt || ''),
          cwd: message.cwd || process.cwd(),
          runtimeSessionId: message.runtimeSessionId || '',
          magpieEndpoint: magpieState.endpoint,
          modelOverride: message.modelOverride || '',
          fallbackModels: magpieState.models || [],
          systemPrompt: message.systemPrompt || '',
          signal: controller.signal,
          onEvent: (event) => {
            sendJson(socket, { type: 'turn-event', id: message.id, event })
          },
        })
          .then((res) => {
            activeRequests.delete(message.id)
            sendJson(socket, {
              type: 'turn-done',
              id: message.id,
              sessionId: res?.sessionId || '',
            })
          })
          .catch((error) => {
            activeRequests.delete(message.id)
            sendJson(socket, {
              type: 'turn-error',
              id: message.id,
              message: error instanceof Error ? error.message : String(error),
            })
          })
      }
      if (message.type === 'cancel') {
        activeRequests.get(message.id)?.destroy()
        activeRequests.delete(message.id)
      }
    })

    socket.on('close', () => {
      if (closed) return
      const delay = Math.min(30_000, 1000 * 2 ** reconnectAttempts)
      reconnectAttempts += 1
      logger.warn(
        `Mulsa Connector disconnected; reconnecting in ${delay}ms`,
      )
      if (reconnect) reconnectTimer = setTimeout(open, delay)
    })

    socket.on('error', (error) => {
      if (!closed) logger.error(`Connector error: ${error.message}`)
    })
  }

  open()

  return {
    get socket() {
      return socket
    },
    close() {
      closed = true
      clearTimeout(reconnectTimer)
      for (const request of activeRequests.values()) request.destroy()
      activeRequests.clear()
      socket?.close()
    },
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const connector = connectConnector()
  process.on('SIGINT', () => {
    connector.close()
    process.exit(0)
  })
}
