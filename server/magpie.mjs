import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const DEFAULT_GATEWAY = 'http://127.0.0.1:3425'

const MAGPIE_AGENT_IDS = {
  'Claude Code': 'claude',
  Codex: 'codex',
  'Gemini CLI': 'gemini',
  Antigravity: 'antigravity',
  'Copilot (JetBrains)': 'copilot-jetbrains',
  'DeepSeek Harness': 'dsh',
  'Hermes Agent': 'hermes',
  OpenClaw: 'openclaw',
  WorkBuddy: 'workbuddy',
  Orca: 'orca',
  OpenViking: 'openviking-models',
  'Antigravity CLI': 'agy',
}

const AGENT_ID_ALIASES = {
  'claude code': 'claude',
  claude: 'claude',
  codex: 'codex',
  'gemini cli': 'gemini',
  gemini: 'gemini',
  antigravity: 'antigravity',
  'antigravity cli': 'agy',
  'copilot (jetbrains)': 'copilot-jetbrains',
  'deepseek harness': 'dsh',
  dsh: 'dsh',
  'hermes agent': 'hermes',
  hermes: 'hermes',
  openclaw: 'openclaw',
  workbuddy: 'workbuddy',
  orca: 'orca',
  openviking: 'openviking-models',
  'openviking-models': 'openviking-models',
  agy: 'agy',
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function normalizeGatewayUrl(value) {
  if (!value) return DEFAULT_GATEWAY
  const raw = String(value).trim()
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`
  return withScheme.replace(/\/+$/, '')
}

function gatewayEndpoint(gatewayUrl) {
  const base = normalizeGatewayUrl(gatewayUrl)
  return base.endsWith('/v1') ? base : `${base}/v1`
}

function gatewayAddress(gatewayUrl) {
  try {
    return new URL(normalizeGatewayUrl(gatewayUrl)).host
  } catch {
    return '127.0.0.1:3425'
  }
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'agent'
}

export function magpieAgentId(name) {
  return (
    MAGPIE_AGENT_IDS[name] ||
    AGENT_ID_ALIASES[String(name || '').toLowerCase()] ||
    slugify(name)
  )
}

export function magpieConfigDir(env = process.env) {
  if (env.MULSA_MAGPIE_CONFIG_DIR) return env.MULSA_MAGPIE_CONFIG_DIR
  if (env.MAGPIE_CONFIG_DIR) return env.MAGPIE_CONFIG_DIR
  const home = env.HOME || os.homedir()
  if (process.platform === 'win32') {
    return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'magpie')
  }
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'magpie')
}

export function magpieCacheDir(env = process.env) {
  if (env.MULSA_MAGPIE_CACHE_DIR) return env.MULSA_MAGPIE_CACHE_DIR
  const home = env.HOME || os.homedir()
  if (process.platform === 'win32') {
    return path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'magpie')
  }
  return path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), 'magpie')
}

function resolveOptions(field, optionLists, options, oneIndexed = false) {
  if (!field) return []
  const listIndex =
    Number.isInteger(field.list)
      ? oneIndexed
        ? field.list - 1
        : field.list
      : -1
  const indexes = Array.isArray(field.list)
    ? field.list
    : listIndex >= 0 && listIndex < optionLists.length
      ? optionLists[listIndex]
      : null
  if (!Array.isArray(indexes)) return []
  return indexes
    .map((index) => options[index])
    .filter(Boolean)
    .map((option) => {
      const value = typeof option.value === 'string' ? option.value : ''
      const ref =
        typeof option.ref === 'string'
          ? option.ref
          : value.startsWith('magpie/')
            ? value.slice('magpie/'.length)
            : ''
      return {
        value,
        label: option.label || option.note || value || ref,
        group: option.group || '',
        ref,
      }
    })
    .filter((option) => option.value || option.ref)
}

function modelEntriesFromOptions(options) {
  return options
    .filter(
      (option) =>
        option.ref ||
        option.value.startsWith('magpie/') ||
        option.value.includes('/'),
    )
    .map((option) => ({
      id: option.ref || option.value.replace(/^magpie\//, ''),
      label: option.label || option.ref || option.value,
      provider: option.group || '',
    }))
}

function agentsFromCache(stateJson) {
  const state = stateJson?.state
  if (!state || !Array.isArray(state.agents)) return []
  const options = Array.isArray(state.options) ? state.options : []
  const optionLists = Array.isArray(state.optionLists) ? state.optionLists : []
  const allListIndices = state.agents.flatMap((agent) =>
    (Array.isArray(agent.fields) ? agent.fields : [])
      .map((field) => field?.list)
      .filter((val) => Number.isInteger(val)),
  )
  const oneIndexed =
    allListIndices.length > 0 && !allListIndices.includes(0)

  return state.agents.map((agent) => {
    const fields = Array.isArray(agent.fields) ? agent.fields : []
    const fieldMap = Object.fromEntries(fields.map((field) => [field.key, field]))
    const modelField = fieldMap.model || fields.find((field) => field.key === 'model')
    const effortField =
      fieldMap.effort ||
      fieldMap.thinking ||
      fields.find(
        (field) =>
          field.key === 'thinking' ||
          /effort|thinking/i.test(field.label || ''),
      )
    const providerField = fieldMap.provider || fieldMap.auth
    const modelOptions = resolveOptions(modelField, optionLists, options, oneIndexed)
    const effortOptions = resolveOptions(effortField, optionLists, options, oneIndexed)
    const detailedFields = fields
      .filter((field) => field && typeof field.key === 'string')
      .map((field) => ({
        key: field.key,
        label: field.label || field.key,
        value: typeof field.value === 'string' ? field.value.trim() : '',
        options: resolveOptions(field, optionLists, options, oneIndexed).slice(0, 60),
      }))
    return {
      id: magpieAgentId(agent.id || agent.name),
      magpieId: agent.id,
      name: agent.name || agent.id,
      configPath: agent.path || '',
      model: (modelField?.value || '').trim() || null,
      effort: (effortField?.value || '').trim() || null,
      effortLabel: effortField?.label || 'effort',
      provider: (providerField?.value || '').trim() || null,
      modelOptions,
      effortOptions,
      fields: detailedFields,
    }
  })
}

export function parseMagpieLs(output) {
  return String(output || '')
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => {
      const parts = line.trim().split(/\s{2,}/)
      if (parts.length < 2) return null
      const name = parts[0]
      const rawModel = parts[1]
      const dotIndex = parts.indexOf('·')
      const effortRaw = dotIndex >= 0 ? parts[dotIndex + 1] || '' : ''
      const pathPart = [...parts]
        .reverse()
        .find((part) => part.startsWith('~') || part.startsWith('/'))
      let model = null
      let provider = null
      if (rawModel === 'auth —') {
        provider = 'auth'
      } else if (rawModel.startsWith('provider ')) {
        provider = rawModel.slice('provider '.length).trim()
      } else if (rawModel !== '—') {
        model = rawModel
      }
      const effort = effortRaw.match(/^(?:effort|thinking)\s+(.+)$/)?.[1]
      return {
        id: magpieAgentId(name),
        magpieId: magpieAgentId(name),
        name,
        configPath: pathPart || '',
        model,
        effort: effort && effort !== '—' ? effort : null,
        effortLabel: effortRaw.startsWith('thinking') ? 'thinking' : 'effort',
        provider,
        modelOptions: [],
        effortOptions: [],
      }
    })
    .filter(Boolean)
}

function agentsFromCli(env) {
  const result = spawnSync('magpie', ['ls'], {
    encoding: 'utf8',
    env,
    timeout: 2500,
  })
  if (result.error || result.status !== 0) return []
  return parseMagpieLs(`${result.stdout || ''}\n${result.stderr || ''}`)
}

function readMagpiePlugins(configDir) {
  const pluginsJson = readJson(path.join(configDir, 'plugins.json'))
  const raw = Array.isArray(pluginsJson?.plugins) ? pluginsJson.plugins : []
  return raw
    .filter((entry) => entry && typeof entry.spec === 'string')
    .map((entry) => ({
      spec: entry.spec,
      addedAt: entry.addedAt || null,
    }))
}

function runMagpieCli(args, env = process.env, timeout = 8000) {
  const result = spawnSync('magpie', args, {
    encoding: 'utf8',
    env,
    timeout,
  })
  const output = `${result.stdout || ''}\n${result.stderr || ''}`.trim()
  if (result.error) {
    return { ok: false, output: result.error.message }
  }
  return {
    ok: result.status === 0,
    status: result.status,
    output,
  }
}

function safeToken(value, maxLen = 160) {
  const text = String(value ?? '').trim()
  if (!text || text.length > maxLen) return ''
  if (/[\r\n\0]/.test(text)) return ''
  return text
}

export function listMagpieProfiles({ env = process.env } = {}) {
  const result = runMagpieCli(['profiles'], env, 3000)
  if (!result.ok) return []
  const lines = result.output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0 || /no profiles yet/i.test(lines[0])) return []
  return lines
    .map((line) => {
      const parts = line.split(/\s{2,}/)
      const name = (parts[0] || '').replace(/^\*\s*/, '').trim()
      if (!name || /no profiles/i.test(name)) return null
      return {
        name,
        active: line.startsWith('*'),
        summary: parts.slice(1).join(' · '),
      }
    })
    .filter(Boolean)
}

export function saveMagpieProfile(name, { env = process.env } = {}) {
  const clean = safeToken(name, 64)
  if (!clean || !/^[a-zA-Z0-9._-]+$/.test(clean)) {
    throw new Error('配置方案名称只能包含字母、数字、点、下划线或连字符')
  }
  const result = runMagpieCli(['save', clean], env)
  if (!result.ok) {
    throw new Error(result.output || `无法保存 Magpie 配置方案 ${clean}`)
  }
  return { name: clean, output: result.output }
}

export function useMagpieProfile(name, { env = process.env } = {}) {
  const clean = safeToken(name, 64)
  if (!clean || !/^[a-zA-Z0-9._-]+$/.test(clean)) {
    throw new Error('无效的配置方案名称')
  }
  const result = runMagpieCli(['use', clean], env)
  if (!result.ok) {
    throw new Error(result.output || `无法切换 Magpie 配置方案 ${clean}`)
  }
  return { name: clean, output: result.output }
}

export function removeMagpieProfile(name, { env = process.env } = {}) {
  const clean = safeToken(name, 64)
  if (!clean || !/^[a-zA-Z0-9._-]+$/.test(clean)) {
    throw new Error('无效的配置方案名称')
  }
  const result = runMagpieCli(['rm', clean], env)
  if (!result.ok) {
    throw new Error(result.output || `无法删除 Magpie 配置方案 ${clean}`)
  }
  return { name: clean, output: result.output }
}

export function updateMagpieAgent(
  agentId,
  { action, model, fields } = {},
  { env = process.env } = {},
) {
  const target = safeToken(agentId, 64)
  if (!target || !/^[a-zA-Z0-9._-]+$/.test(target)) {
    throw new Error('无效的 Magpie Agent ID')
  }
  const outputs = []

  if (action === 'disconnect' || action === 'default') {
    const res = runMagpieCli([target, action], env)
    if (!res.ok) {
      throw new Error(res.output || `执行 magpie ${target} ${action} 失败`)
    }
    if (res.output) outputs.push(res.output)
    return { ok: true, output: outputs.join('\n') }
  }

  if (typeof model === 'string') {
    const normalized = model.trim()
    const args = normalized
      ? [target, safeToken(normalized)]
      : [target, 'model', 'default']
    if (args.some((item) => !item)) {
      throw new Error('无效的模型名称')
    }
    const res = runMagpieCli(args, env)
    if (!res.ok) {
      throw new Error(res.output || `设置 ${target} 模型失败`)
    }
    if (res.output) outputs.push(res.output)
  }

  if (fields && typeof fields === 'object') {
    for (const [rawKey, rawValue] of Object.entries(fields)) {
      const key = safeToken(rawKey, 64)
      if (!key || !/^[a-zA-Z0-9:._-]+$/.test(key)) continue
      const val = String(rawValue ?? '').trim()
      const args = val ? [target, key, safeToken(val)] : [target, key, 'default']
      if (args.some((item) => !item)) continue
      const res = runMagpieCli(args, env)
      if (!res.ok) {
        throw new Error(res.output || `设置 ${target} 的 ${key} 失败`)
      }
      if (res.output) outputs.push(res.output)
    }
  }

  return { ok: true, output: outputs.join('\n') }
}

export function discoverMagpie({
  env = process.env,
  configDir = magpieConfigDir(env),
  cacheDir = magpieCacheDir(env),
} = {}) {
  const gatewayJson = readJson(path.join(configDir, 'gateway.json'))
  const agentsState = readJson(path.join(cacheDir, 'agents-state.json'))
  const providersJson = readJson(path.join(configDir, 'providers.json'))
  const magpiePlugins = readMagpiePlugins(configDir)
  const cachedAgents = agentsFromCache(agentsState)
  const agents = cachedAgents.length > 0 ? cachedAgents : agentsFromCli(env)

  const gatewayUrl = normalizeGatewayUrl(
    env.MAGPIE_URL ||
      agentsState?.state?.gateway ||
      gatewayJson?.addr ||
      DEFAULT_GATEWAY,
  )
  const providersRaw = Array.isArray(providersJson?.providers)
    ? providersJson.providers
    : []
  const providers = providersRaw.map((provider) => ({
    id: provider.id,
    name: provider.name || provider.id,
    host: provider.host || '',
    chat: provider.chat || '',
    models: Array.isArray(provider.models) ? provider.models : [],
  }))

  const modelMap = new Map()
  for (const provider of providers) {
    for (const model of provider.models) {
      const id = model.includes('/') ? model : `${provider.id}/${model}`
      modelMap.set(id, {
        id,
        label: model,
        provider: provider.name,
      })
    }
  }
  for (const agent of agents) {
    for (const model of modelEntriesFromOptions(agent.modelOptions)) {
      if (!modelMap.has(model.id)) modelMap.set(model.id, model)
    }
    if (agent.model && !modelMap.has(agent.model)) {
      modelMap.set(agent.model, {
        id: agent.model,
        label: agent.model,
        provider: '',
      })
    }
  }

  const installed =
    fs.existsSync(configDir) || Boolean(gatewayJson) || agents.length > 0

  return {
    installed,
    gatewayOnline: false,
    gatewayUrl,
    endpoint: gatewayEndpoint(gatewayUrl),
    address: gatewayAddress(gatewayUrl),
    version: gatewayJson?.version || agentsState?.version || null,
    configDir,
    protocols: installed
      ? ['OpenAI Chat', 'OpenAI Responses', 'Anthropic Messages', 'Gemini']
      : [],
    agents,
    providers,
    models: [...modelMap.values()],
    plugins: magpiePlugins,
    source:
      cachedAgents.length > 0
        ? 'cache'
        : agents.length > 0
          ? 'cli'
          : 'none',
  }
}

export async function refreshMagpieGateway(magpie, { timeoutMs = 1500 } = {}) {
  if (!magpie?.endpoint) return magpie
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${magpie.endpoint}/models`, {
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Magpie /v1/models returned ${response.status}`)
    const payload = await response.json()
    const models = (Array.isArray(payload?.data) ? payload.data : [])
      .map((model) => ({
        id: model.id,
        label: model.display_name || model.name || model.magpie_label || model.id,
        provider: model.owned_by || '',
      }))
      .filter((model) => typeof model.id === 'string' && model.id)
    magpie.gatewayOnline = true
    magpie.lastCheckedAt = new Date().toISOString()
    delete magpie.lastError
    if (models.length > 0) magpie.models = models
  } catch (error) {
    magpie.gatewayOnline = false
    magpie.lastCheckedAt = new Date().toISOString()
    magpie.lastError = error?.message || String(error)
  } finally {
    clearTimeout(timer)
  }
  return magpie
}

export function readMagpieTelemetry({
  env = process.env,
  configDir = magpieConfigDir(env),
  limit = 40,
} = {}) {
  const providersJson = readJson(path.join(configDir, 'providers.json'))
  const rawProviders = Array.isArray(providersJson?.providers)
    ? providersJson.providers
    : []
  const providers = rawProviders.map((p) => {
    const rawKey = typeof p.key === 'string' ? p.key : ''
    const maskedKey =
      rawKey.length > 8
        ? `${rawKey.slice(0, 4)}…${rawKey.slice(-4)}`
        : rawKey
          ? '••••'
          : ''
    return {
      id: p.id,
      name: p.name || p.id,
      host: p.host || '',
      chat: p.chat || '',
      maskedKey,
      disabled: Boolean(p.disabled),
      models: Array.isArray(p.models) ? p.models : [],
    }
  })

  const usageFile = path.join(configDir, 'usage.jsonl')
  let recentCalls = []
  let totalRequests = 0
  let totalInputTokens = 0
  let totalOutputTokens = 0
  try {
    if (fs.existsSync(usageFile)) {
      const stat = fs.statSync(usageFile)
      const readBytes = Math.min(stat.size, 256 * 1024)
      const fd = fs.openSync(usageFile, 'r')
      const buf = Buffer.alloc(readBytes)
      fs.readSync(fd, buf, 0, readBytes, Math.max(0, stat.size - readBytes))
      fs.closeSync(fd)
      const lines = buf
        .toString('utf8')
        .split(/\r?\n/)
        .filter((line) => line.trim().startsWith('{'))
      const parsed = []
      for (const line of lines) {
        try {
          parsed.push(JSON.parse(line))
        } catch {
          // skip truncated first line
        }
      }
      totalRequests = parsed.length
      for (const item of parsed) {
        totalInputTokens += Number(item.input_tokens || item.prompt_tokens || item.in || 0)
        totalOutputTokens += Number(item.output_tokens || item.completion_tokens || item.out || 0)
      }
      recentCalls = parsed
        .slice(-limit)
        .reverse()
        .map((item, idx) => ({
          id: item.id || `usage-${idx}`,
          at: item.at || item.ts || item.time || '',
          agent: item.agent || item.client || 'magpie',
          model: item.model || item.route || '',
          provider: item.provider || '',
          inputTokens: Number(item.input_tokens || item.prompt_tokens || item.in || 0),
          outputTokens: Number(item.output_tokens || item.completion_tokens || item.out || 0),
          durationMs: Number(item.duration_ms || item.ms || item.latency_ms || 0),
          status: item.status || (item.error ? 'error' : 'ok'),
        }))
    }
  } catch {
    // ignore read errors
  }

  return {
    providers,
    summary: {
      recentSampleCount: totalRequests,
      totalInputTokens,
      totalOutputTokens,
    },
    recentCalls,
  }
}

export const MAGPIE_PROTOCOLS = [
  'OpenAI Chat',
  'OpenAI Responses',
  'Anthropic Messages',
  'Gemini',
]

export const DEFAULT_MAGPIE_GATEWAY = DEFAULT_GATEWAY
