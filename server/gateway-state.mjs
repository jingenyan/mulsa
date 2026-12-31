import {
  discoverLocalAgents,
  localMachine,
} from './local-agents.mjs'
import {
  discoverMagpie,
  magpieAgentId,
  MAGPIE_PROTOCOLS,
} from './magpie.mjs'

const AGENT_VISUALS = {
  claude: {
    name: 'Claude Code',
    runtime: 'Claude Code CLI',
    kind: 'builder',
    accent: '#d97757',
    softAccent: '#fff0ea',
    command: 'claude',
  },
  codex: {
    name: 'Codex',
    runtime: 'Codex CLI',
    kind: 'builder',
    accent: '#202624',
    softAccent: '#eef0ef',
    command: 'codex',
  },
  gemini: {
    name: 'Gemini CLI',
    runtime: 'Gemini CLI',
    kind: 'writer',
    accent: '#4285f4',
    softAccent: '#eaf2ff',
    command: 'gemini',
  },
  antigravity: {
    name: 'Antigravity',
    runtime: 'Antigravity · Magpie',
    kind: 'builder',
    accent: '#202624',
    softAccent: '#eef0ef',
    command: 'antigravity',
  },
  'copilot-jetbrains': {
    name: 'Copilot JetBrains',
    runtime: 'JetBrains Copilot · Magpie',
    kind: 'builder',
    accent: '#57534e',
    softAccent: '#f2f1ef',
    command: 'copilot-jetbrains',
  },
  dsh: {
    name: 'DeepSeek Harness',
    runtime: 'DeepSeek Harness · Magpie',
    kind: 'builder',
    accent: '#376fb8',
    softAccent: '#eaf2fb',
    command: 'dsh',
  },
  hermes: {
    name: 'Hermes Agent',
    runtime: 'Hermes Agent · Magpie',
    kind: 'operator',
    accent: '#b97819',
    softAccent: '#fbf2df',
    command: 'hermes',
  },
  openclaw: {
    name: 'OpenClaw',
    runtime: 'OpenClaw · Magpie',
    kind: 'operator',
    accent: '#6f55b8',
    softAccent: '#f1edfb',
    command: 'openclaw',
  },
  workbuddy: {
    name: 'WorkBuddy',
    runtime: 'WorkBuddy · Magpie',
    kind: 'builder',
    accent: '#26725a',
    softAccent: '#eaf4ef',
    command: 'workbuddy',
  },
  orca: {
    name: 'Orca',
    runtime: 'Orca · Magpie',
    kind: 'builder',
    accent: '#57534e',
    softAccent: '#f2f1ef',
    command: 'orca',
  },
  'openviking-models': {
    name: 'OpenViking',
    runtime: 'OpenViking · Magpie',
    kind: 'writer',
    accent: '#3f6fb5',
    softAccent: '#eaf2fb',
    command: 'openviking',
  },
  agy: {
    name: 'Antigravity CLI',
    runtime: 'Antigravity CLI · Magpie',
    kind: 'builder',
    accent: '#202624',
    softAccent: '#eef0ef',
    command: 'agy',
  },
}

const FALLBACK_PALETTES = [
  { accent: '#fa5615', softAccent: '#fff0ea' },
  { accent: '#26725a', softAccent: '#eaf4ef' },
  { accent: '#3f6fb5', softAccent: '#eaf2fb' },
  { accent: '#7057b6', softAccent: '#f1edfb' },
]

function magpieConfig(agent, magpie) {
  return {
    agentId: agent.magpieId || agent.id,
    name: agent.name,
    model: agent.model,
    effort: agent.effort,
    effortLabel: agent.effortLabel,
    provider: agent.provider,
    configPath: agent.configPath,
    gatewayEndpoint: magpie.endpoint,
    models: (agent.modelOptions || []).slice(0, 60).map((option) => ({
      value: option.value,
      label: option.label,
      group: option.group || '',
      ref: option.ref || '',
    })),
    effortOptions: (agent.effortOptions || [])
      .map((option) => option.value)
      .filter(Boolean)
      .slice(0, 20),
    fields: (agent.fields || []).slice(0, 24).map((field) => ({
      key: field.key,
      label: field.label,
      value: field.value,
      options: (field.options || []).slice(0, 60),
    })),
  }
}

function mergeAgents({ localAgents, magpieAgents, magpie, machineId }) {
  const localById = new Map(localAgents.map((agent) => [agent.id, agent]))
  const localByName = new Map(
    localAgents.map((agent) => [agent.name.toLowerCase(), agent]),
  )
  const usedLocal = new Set()
  const merged = []

  magpieAgents.forEach((magpieAgent, index) => {
    const local =
      localById.get(magpieAgent.id) ||
      localByName.get(magpieAgent.name.toLowerCase())
    if (local) usedLocal.add(local.id)
    const visual =
      AGENT_VISUALS[magpieAgent.id] || AGENT_VISUALS[magpieAgentId(magpieAgent.name)]
    const palette = FALLBACK_PALETTES[index % FALLBACK_PALETTES.length]
    const base = local || {
      id: magpieAgent.id,
      name: visual?.name || magpieAgent.name,
      role: '本机 Agent',
      machineId,
      runtime: visual?.runtime || `${magpieAgent.name} · Magpie`,
      kind: visual?.kind || 'builder',
      accent: visual?.accent || palette.accent,
      softAccent: visual?.softAccent || palette.softAccent,
      command: visual?.command || magpieAgent.id,
      binary: '',
      version: magpie.version || 'Magpie',
      modelRoute: magpieAgent.model || 'magpie/default',
      visibility: 'private',
      shared: false,
      proxyEnabled: false,
      status: 'online',
      requestsToday: 0,
    }
    const hasCliRunner = Boolean(
      local?.binary && ['codex', 'gemini', 'claude', 'dsh'].includes(local.command),
    )
    const canRunViaMagpie = Boolean(
      magpie.installed &&
        (magpieAgent.model ||
          magpieAgent.provider === 'magpie' ||
          (magpie.models && magpie.models.length > 0)),
    )
    merged.push({
      ...base,
      id: local?.id || magpieAgent.id,
      machineId: local?.machineId || machineId,
      modelRoute:
        magpieAgent.model ||
        (magpie.installed ? 'magpie/default' : base.modelRoute),
      source: local ? 'magpie+local' : 'magpie',
      executionMode: hasCliRunner
        ? 'cli'
        : canRunViaMagpie
          ? 'magpie-gateway'
          : 'config-only',
      magpie: magpieConfig(magpieAgent, magpie),
    })
  })

  localAgents.forEach((agent) => {
    if (usedLocal.has(agent.id)) return
    const hasCliRunner = Boolean(
      agent.binary && ['codex', 'gemini', 'claude', 'dsh'].includes(agent.command),
    )
    merged.push({
      ...agent,
      source: 'local',
      executionMode: hasCliRunner ? 'cli' : 'config-only',
      magpie: null,
    })
  })

  return merged
}

export function createInitialGatewayState({
  machine = localMachine(),
  agents,
  magpie = discoverMagpie(),
} = {}) {
  const localAgents =
    agents ?? discoverLocalAgents({ machineId: machine.id })
  const mergedAgents = mergeAgents({
    localAgents,
    magpieAgents: magpie.agents || [],
    magpie,
    machineId: machine.id,
  })
  const machineAgentIds = mergedAgents
    .filter((agent) => agent.machineId === machine.id)
    .map((agent) => agent.id)

  return {
    machines: [
      {
        ...machine,
        magpieEndpoint: magpie.address || machine.magpieEndpoint,
        magpieStatus: magpie.gatewayOnline ? 'connected' : 'disconnected',
        protocols:
          magpie.installed || magpie.gatewayOnline
            ? magpie.protocols || MAGPIE_PROTOCOLS
            : [],
        agentIds: machineAgentIds,
      },
    ],
    agents: mergedAgents,
    routes: [],
    magpie: { ...magpie, machineId: machine.id },
  }
}
