import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const pluginCatalog = [
  {
    id: 'mcp-filesystem',
    name: 'Filesystem MCP',
    description: '为已授权的工作区提供受限文件读取、搜索和差异查看能力。',
    category: 'mcp',
    version: '1.0.0',
    publisher: 'Mulsa',
    capabilities: ['files.read', 'files.search', 'diff.view'],
  },
  {
    id: 'mcp-github',
    name: 'GitHub MCP',
    description: '连接仓库、Issue、Pull Request 与检查结果。',
    category: 'mcp',
    version: '1.2.0',
    publisher: 'Mulsa',
    capabilities: ['github.issues', 'github.pull_requests'],
  },
  {
    id: 'mcp-memory',
    name: 'Memory MCP',
    description: '为跨会话协作保存可检索的项目记忆和人工决策。',
    category: 'mcp',
    version: '0.9.0',
    publisher: 'Mulsa',
    capabilities: ['memory.search', 'memory.write'],
  },
  {
    id: 'skill-code-review',
    name: 'Code Review',
    description: '安装结构化代码审查清单、风险分类和验收模板。',
    category: 'skill',
    version: '1.1.0',
    publisher: 'Mulsa',
    capabilities: ['review.patch', 'review.security'],
  },
  {
    id: 'workflow-code-delivery',
    name: 'Code Delivery Workflow',
    description: '提供从实现、评审到交付验收的可配置多 Agent 流程。',
    category: 'workflow',
    version: '1.0.0',
    publisher: 'Mulsa',
    capabilities: ['workflow.plan', 'workflow.review', 'workflow.delivery'],
  },
  {
    id: 'channel-feishu',
    name: 'Feishu Channel',
    description: '把关键决策和完成通知发送到飞书会话。',
    category: 'channel',
    version: '0.8.0',
    publisher: 'Mulsa',
    capabilities: ['channel.notify'],
  },
  {
    id: 'provider-openai-compatible',
    name: 'OpenAI Compatible Provider',
    description: '添加兼容 Chat Completions 的自定义模型供应商配置。',
    category: 'provider',
    version: '1.0.0',
    publisher: 'Mulsa',
    capabilities: ['provider.openai_chat'],
  },
  {
    id: 'provider-anthropic',
    name: 'Anthropic Provider',
    description: '添加 Anthropic Messages 协议供应商配置。',
    category: 'provider',
    version: '1.0.0',
    publisher: 'Mulsa',
    capabilities: ['provider.anthropic_messages'],
  },
]

function defaultStateFile(env) {
  return (
    env.MULSA_PLUGIN_STATE_FILE ||
    path.join(env.MULSA_STATE_DIR || path.join(os.homedir(), '.mulsa'), 'plugins.json')
  )
}

function readInstalled(stateFile) {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeInstalled(stateFile, installed) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true })
  fs.writeFileSync(stateFile, `${JSON.stringify(installed, null, 2)}\n`)
}

export function createPluginRegistry({
  env = process.env,
  stateFile = defaultStateFile(env),
} = {}) {
  let installed = readInstalled(stateFile)

  function list() {
    return pluginCatalog.map((plugin) => ({
      ...plugin,
      installed: Boolean(installed[plugin.id]),
      installedAt: installed[plugin.id]?.installedAt ?? null,
    }))
  }

  function install(pluginId) {
    const plugin = pluginCatalog.find((item) => item.id === pluginId)
    if (!plugin) return null
    installed = {
      ...installed,
      [pluginId]: { installedAt: new Date().toISOString() },
    }
    writeInstalled(stateFile, installed)
    return list().find((item) => item.id === pluginId)
  }

  function uninstall(pluginId) {
    const plugin = pluginCatalog.find((item) => item.id === pluginId)
    if (!plugin) return null
    const next = { ...installed }
    delete next[pluginId]
    installed = next
    writeInstalled(stateFile, installed)
    return list().find((item) => item.id === pluginId)
  }

  return { list, install, uninstall, stateFile }
}
