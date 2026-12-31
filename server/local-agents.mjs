import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ADAPTERS = [
  { command: 'codex', name: 'Codex', kind: 'builder', accent: '#202624', softAccent: '#eef0ef' },
  { command: 'claude', name: 'Claude Code', kind: 'builder', accent: '#d97757', softAccent: '#fff0ea' },
  { command: 'gemini', name: 'Gemini CLI', kind: 'writer', accent: '#4285f4', softAccent: '#eaf2ff' },
  { command: 'dsh', name: 'DeepSeek Harness', kind: 'builder', accent: '#376fb8', softAccent: '#eaf2fb' },
  { command: 'agy', name: 'Antigravity CLI', kind: 'builder', accent: '#202624', softAccent: '#eef0ef' },
  { command: 'hermes', name: 'Hermes Agent', kind: 'operator', accent: '#b97819', softAccent: '#fbf2df' },
  { command: 'openclaw', name: 'OpenClaw', kind: 'operator', accent: '#6f55b8', softAccent: '#f1edfb' },
  { command: 'opencode', name: 'OpenCode', kind: 'builder', accent: '#2f8061', softAccent: '#eaf4ef' },
  { command: 'aider', name: 'Aider', kind: 'builder', accent: '#6f55b8', softAccent: '#f1edfb' },
  { command: 'goose', name: 'Goose', kind: 'operator', accent: '#b97819', softAccent: '#fbf2df' },
  { command: 'qwen', name: 'Qwen Code', kind: 'builder', accent: '#376fb8', softAccent: '#eaf2fb' },
  { command: 'cursor-agent', name: 'Cursor Agent', kind: 'builder', accent: '#57534e', softAccent: '#f2f1ef' },
]

const MACOS_FALLBACK_BINARIES = {
  codex: [
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/codex-path/codex',
    '/Applications/Codex.app/Contents/Resources/codex',
  ],
  dsh: [
    '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar.unpacked/dsh',
  ],
}

export function localMachineId(env = process.env) {
  const configured = env.MULSA_MACHINE_ID?.trim()
  if (configured) return configured
  const hostname = os.hostname().toLowerCase()
  return hostname.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'local-machine'
}

export function localMachine(env = process.env) {
  const id = localMachineId(env)
  return {
    id,
    name: env.MULSA_MACHINE_NAME?.trim() || os.hostname(),
    platform: `${os.platform()} ${os.release()} · ${os.arch()}`,
    address: '本机',
    status: 'offline',
    connectorVersion: 'waiting for connector',
    latencyMs: 0,
    magpieStatus: 'disconnected',
    magpieEndpoint: env.MAGPIE_URL || '127.0.0.1:3425',
    protocols: [],
    agentIds: [],
  }
}

function executableNames(command, env) {
  if (process.platform !== 'win32') return [command]
  const extensions = (env.PATHEXT || '.EXE;.CMD;.BAT;.COM')
    .split(';')
    .filter(Boolean)
  return extensions.flatMap((extension) => [
    `${command}${extension.toLowerCase()}`,
    `${command}${extension}`,
  ])
}

function findExecutable(command, env) {
  const pathValue = env.PATH || env.Path || ''
  const directories = pathValue.split(path.delimiter).filter(Boolean)
  for (const directory of directories) {
    for (const name of executableNames(command, env)) {
      const candidate = path.join(directory, name)
      try {
        if (!fs.statSync(candidate).isFile()) continue
        fs.accessSync(candidate, fs.constants.X_OK)
        return candidate
      } catch {
        continue
      }
    }
  }
  if (process.platform === 'darwin' && env.HOME) {
    for (const candidate of MACOS_FALLBACK_BINARIES[command] || []) {
      try {
        if (!fs.statSync(candidate).isFile()) continue
        fs.accessSync(candidate, fs.constants.X_OK)
        return candidate
      } catch {
        continue
      }
    }
  }
  return null
}

function readVersion(binary, env) {
  const result = spawnSync(binary, ['--version'], {
    encoding: 'utf8',
    env,
    timeout: 1500,
  })
  const output = `${result.stdout || ''}\n${result.stderr || ''}`.trim()
  const match = output.match(/\b\d+\.\d+(?:\.\d+)?(?:[-+][\w.-]+)?\b/)
  return match?.[0] ?? (output.split('\n')[0]?.slice(0, 48) || 'unknown')
}

export function discoverLocalAgents({
  env = process.env,
  machineId = localMachineId(env),
} = {}) {
  const agents = []
  for (const adapter of ADAPTERS) {
    const binary = findExecutable(adapter.command, env)
    if (!binary) continue
    const modelRoute =
      env[`MULSA_${adapter.command.replace(/[^a-z0-9]/gi, '_').toUpperCase()}_MODEL_ROUTE`] ||
      'local/default'
    agents.push({
      id: adapter.command,
      name: adapter.name,
      role: '本机 Agent',
      machineId,
      runtime: adapter.name.endsWith('CLI')
        ? adapter.name
        : `${adapter.name} CLI`,
      kind: adapter.kind,
      accent: adapter.accent,
      softAccent: adapter.softAccent,
      command: adapter.command,
      binary,
      version: readVersion(binary, env),
      modelRoute,
      visibility: 'private',
      shared: false,
      proxyEnabled: false,
      status: 'online',
      requestsToday: 0,
    })
  }
  return agents
}
