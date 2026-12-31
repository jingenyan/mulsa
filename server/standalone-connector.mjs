#!/usr/bin/env node
// Mulsa Standalone Cross-Platform Connector (Windows / macOS / Linux)
// Zero external npm dependencies — requires Node.js 21+ (built-in WebSocket)
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg.startsWith('--') && i + 1 < argv.length) {
      out[arg.slice(2)] = argv[i + 1]
      i += 1
    }
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
const relayUrl =
  args.relay || process.env.MULSA_RELAY_URL || 'ws://127.0.0.1:8787/tunnel/connect'
const token =
  args.token || process.env.MULSA_TUNNEL_TOKEN || 'mulsa-dev-connector-token'
const machineName =
  args.name || process.env.MULSA_MACHINE_NAME || os.hostname()
const machineId =
  args.id ||
  process.env.MULSA_MACHINE_ID ||
  machineName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
  'remote-machine'
const magpieUrl =
  (args.magpie || process.env.MAGPIE_URL || 'http://127.0.0.1:3425').replace(/\/+$/, '')

if (typeof globalThis.WebSocket !== 'function') {
  console.error(
    'Mulsa Connector requires Node.js 21+ (built-in WebSocket). Current version:',
    process.version,
  )
  process.exit(1)
}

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

function findExecutable(cmd) {
  const pathVal = process.env.PATH || process.env.Path || ''
  const dirs = pathVal.split(path.delimiter).filter(Boolean)
  const names =
    process.platform === 'win32'
      ? (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM')
          .split(';')
          .filter(Boolean)
          .flatMap((ext) => [`${cmd}${ext.toLowerCase()}`, `${cmd}${ext}`])
      : [cmd]
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name)
      try {
        if (fs.statSync(candidate).isFile()) return candidate
      } catch {
        continue
      }
    }
  }
  return ''
}

function discoverAgents() {
  const list = [
    { id: 'codex', name: 'Codex', cmd: 'codex' },
    { id: 'claude', name: 'Claude Code', cmd: 'claude' },
    { id: 'gemini', name: 'Gemini CLI', cmd: 'gemini' },
    { id: 'dsh', name: 'DeepSeek Harness', cmd: 'dsh' },
    { id: 'opencode', name: 'OpenCode', cmd: 'opencode' },
    { id: 'aider', name: 'Aider', cmd: 'aider' },
    { id: 'hermes', name: 'Hermes Agent', cmd: 'hermes' },
    { id: 'agy', name: 'Antigravity CLI', cmd: 'agy' },
  ]
  const found = []
  for (const item of list) {
    const bin = findExecutable(item.cmd)
    if (!bin) continue
    found.push({
      id: item.id,
      name: item.name,
      role: '远程 Agent',
      machineId,
      runtime: `${item.name} CLI`,
      kind: 'builder',
      command: item.cmd,
      binary: bin,
      modelRoute: 'local/default',
      source: 'local',
      executionMode: 'cli',
      status: 'online',
    })
  }
  // Also check local Magpie cache if installed
  const cacheDir =
    process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'magpie')
      : path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'magpie')
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(cacheDir, 'agents-state.json'), 'utf8'))
    const agents = Array.isArray(raw?.state?.agents) ? raw.state.agents : []
    for (const a of agents) {
      const id = String(a.id || '').trim()
      if (!id || found.some((f) => f.id === id)) continue
      const modelField = (a.fields || []).find((fl) => fl.key === 'model')
      found.push({
        id,
        name: a.name || id,
        role: '远程 Magpie Agent',
        machineId,
        runtime: `${a.name || id} · Magpie`,
        kind: 'builder',
        command: id,
        binary: '',
        modelRoute: modelField?.value || 'magpie/default',
        source: 'magpie',
        executionMode: 'magpie-gateway',
        status: 'online',
      })
    }
  } catch {
    // no local Magpie cache
  }
  if (found.length === 0) {
    found.push({
      id: 'remote-magpie',
      name: 'Remote Magpie',
      role: '远程网关',
      machineId,
      runtime: 'Magpie Gateway',
      kind: 'operator',
      command: 'magpie',
      binary: '',
      modelRoute: 'magpie/default',
      source: 'magpie',
      executionMode: 'magpie-gateway',
      status: 'online',
    })
  }
  return found
}

const HOP = new Set([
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
      ([k, v]) => v !== undefined && !HOP.has(k.toLowerCase()),
    ),
  )
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload))
  }
}

function probeMagpie() {
  return new Promise((resolve) => {
    try {
      const url = new URL(`${magpieUrl}/v1/models`)
      const transport = url.protocol === 'https:' ? https : http
      const req = transport.get(
        url,
        { headers: { authorization: 'Bearer magpie' }, timeout: 1800 },
        (res) => {
          res.resume()
          resolve(res.statusCode >= 200 && res.statusCode < 400)
        },
      )
      req.on('timeout', () => {
        req.destroy()
        resolve(false)
      })
      req.on('error', () => resolve(false))
    } catch {
      resolve(false)
    }
  })
}

const activeRequests = new Map()

function forwardProxy(ws, message) {
  const target = new URL(magpieUrl)
  const headers = {
    ...cleanHeaders(message.headers),
    host: target.host,
    authorization: 'Bearer magpie',
  }
  delete headers['x-api-key']
  const transport = target.protocol === 'https:' ? https : http
  const req = transport.request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      method: message.method,
      path: message.upstreamPath || '/',
      headers,
    },
    (res) => {
      sendJson(ws, {
        type: 'response-start',
        id: message.id,
        status: res.statusCode,
        headers: res.headers,
      })
      res.on('data', (chunk) => {
        sendJson(ws, {
          type: 'chunk',
          id: message.id,
          data: chunk.toString('base64'),
        })
      })
      res.on('end', () => {
        activeRequests.delete(message.id)
        sendJson(ws, { type: 'end', id: message.id })
      })
      res.on('error', (err) => {
        activeRequests.delete(message.id)
        sendJson(ws, { type: 'error', id: message.id, message: err.message })
      })
    },
  )
  activeRequests.set(message.id, req)
  req.on('error', (err) => {
    activeRequests.delete(message.id)
    sendJson(ws, {
      type: 'error',
      id: message.id,
      message: `Cannot reach ${target.origin}: ${err.message}`,
    })
  })
  if (message.bodyBase64) {
    req.write(Buffer.from(message.bodyBase64, 'base64'))
  }
  req.end()
}

async function handleExecTurn(ws, message) {
  try {
    const prompt = String(message.prompt || '')
    const model = String(message.modelOverride || '').replace(/^magpie\//, '') || 'auto'
    const res = await fetch(`${magpieUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer magpie',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
      }),
    })
    if (!res.ok) {
      throw new Error(`Remote Magpie returned HTTP ${res.status}`)
    }
    const payload = await res.json()
    const text = payload?.choices?.[0]?.message?.content || ''
    if (text) {
      sendJson(ws, {
        type: 'turn-event',
        id: message.id,
        event: { type: 'delta', text },
      })
    }
    sendJson(ws, { type: 'turn-done', id: message.id, sessionId: '' })
  } catch (err) {
    sendJson(ws, {
      type: 'turn-error',
      id: message.id,
      message: err instanceof Error ? err.message : String(err),
    })
  }
}

let attempt = 0
function connect() {
  const url = new URL(relayUrl)
  url.searchParams.set('machineId', machineId)
  url.searchParams.set('token', token)
  const ws = new globalThis.WebSocket(url.toString())

  ws.addEventListener('open', () => {
    attempt = 0
    const agents = discoverAgents()
    let magpieHost = '127.0.0.1:3425'
    try {
      magpieHost = new URL(magpieUrl).host
    } catch {
      // ignore
    }
    sendJson(ws, {
      type: 'hello',
      machineId,
      machineName,
      platform: `${os.platform()} ${os.release()} · ${os.arch()}`,
      address: detectLanIp(),
      connectorVersion: 'mulsa-standalone 1.0.0',
      services: ['magpie'],
      magpieEndpoint: magpieHost,
      agents,
    })
    void probeMagpie().then((online) => {
      sendJson(ws, {
        type: 'magpie-status',
        status: online ? 'connected' : 'disconnected',
        endpoint: magpieHost,
        protocols: online
          ? ['OpenAI Chat', 'OpenAI Responses', 'Anthropic Messages', 'Gemini']
          : [],
      })
    })
    console.log(
      `[Mulsa] 已连接到主控机: ${machineName} (${machineId}) -> ${relayUrl} | 发现 ${agents.length} 个 Agent`,
    )
  })

  ws.addEventListener('message', (event) => {
    let msg
    try {
      msg = JSON.parse(String(event.data))
    } catch {
      return
    }
    if (msg.type === 'proxy-request') forwardProxy(ws, msg)
    if (msg.type === 'exec-turn') void handleExecTurn(ws, msg)
    if (msg.type === 'cancel') {
      activeRequests.get(msg.id)?.destroy?.()
      activeRequests.delete(msg.id)
    }
  })

  ws.addEventListener('close', () => {
    const delay = Math.min(15_000, 1000 * 2 ** attempt)
    attempt += 1
    console.log(`[Mulsa] 连接已断开，${delay / 1000} 秒后自动重连...`)
    setTimeout(connect, delay)
  })

  ws.addEventListener('error', (err) => {
    console.error('[Mulsa] 隧道连接异常:', err?.message || 'connection failed')
  })
}

console.log(`[Mulsa] 正在启动跨机 Connector (${os.platform()})...`)
connect()
