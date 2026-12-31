export type Page =
  | 'workbench'
  | 'parallel'
  | 'inbox'
  | 'team'
  | 'artifacts'
  | 'gateway'
  | 'plugins'
export type WorkbenchMode = 'team' | 'parallel'
export type TaskStatus = 'todo' | 'in-progress' | 'review' | 'done'
export type Priority = 'low' | 'medium' | 'high'
export type AgentKind = 'lead' | 'builder' | 'reviewer' | 'writer' | 'operator'
export type AgentPresence = 'running' | 'waiting' | 'idle' | 'review'

export interface Agent {
  id: string
  name: string
  role: string
  runtime: string
  kind: AgentKind
  presence: AgentPresence
  accent: string
  softAccent: string
  task: string
  sessions: number
  load: number
  responseTime: string
  successRate: string
  model?: string
  effort?: string
  configPath?: string
  source?: 'magpie' | 'local' | 'magpie+local'
  executionMode?: 'cli' | 'magpie-gateway' | 'config-only'
  runnable?: boolean
  magpie?: MagpieAgentConfig | null
}

export interface AgentTeam {
  id: string
  name: string
  description: string
  leadAgentId: string
  agentIds: string[]
  accent: string
  softAccent: string
}

export interface AgentRouteOption {
  agentId: string
  endpoint: string | null
  modelRoute: string
  machineId: string
}

export interface AcceptanceItem {
  label: string
  done: boolean
}

export interface Task {
  id: string
  title: string
  description: string
  status: TaskStatus
  priority: Priority
  assigneeId: string
  labels: string[]
  progress: number
  updatedAt: string
  acceptance: AcceptanceItem[]
  sessionIds: string[]
  comments: number
}

export interface SessionMessage {
  id: string
  kind: 'text' | 'tool' | 'diff' | 'question' | 'result'
  role: 'assistant' | 'user'
  content: string
  meta?: string
  detail?: string
  additions?: number
  deletions?: number
  resolved?: boolean
  error?: boolean
}

export interface AgentSession {
  id: string
  agentId: string
  ownerType: 'agent' | 'team'
  ownerId: string
  modelRoute: string
  runtimeSessionId?: string
  runtimeAgentId?: string
  open?: boolean
  pinned?: boolean
  taskId: string
  title: string
  status: 'running' | 'waiting' | 'review' | 'done'
  stage: string
  progress: number
  updatedAt: string
  accent: string
  branch: string
  messages: SessionMessage[]
}

export interface Decision {
  id: string
  title: string
  context: string
  source: string
  taskId?: string
  agentId: string
  requestedAt: string
  urgency: 'normal' | 'attention'
  options: Array<{
    id: string
    label: string
    description: string
    recommended?: boolean
  }>
}

export interface Artifact {
  id: string
  title: string
  type: 'preview' | 'document' | 'pull-request' | 'report'
  source: string
  taskId: string
  updatedAt: string
  meta: string
  accent: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  time: string
  taskIds?: string[]
  decisionId?: string
  attachment?: string
}

export interface ToastMessage {
  id: string
  title: string
  detail?: string
  tone?: 'default' | 'success' | 'warning'
}

export type AgentVisibility = 'team' | 'members' | 'private'

export interface GatewayMachine {
  id: string
  name: string
  platform: string
  address: string
  status: 'online' | 'offline'
  connectorVersion: string
  latencyMs: number
  magpieStatus: 'connected' | 'disconnected'
  magpieEndpoint: string
  protocols: string[]
  agentIds: string[]
}

export interface MagpieModel {
  id: string
  label?: string
  provider?: string
}

export interface MagpieFieldOption {
  value: string
  label: string
  group?: string
  ref?: string
}

export interface MagpieAgentField {
  key: string
  label: string
  value: string
  options: MagpieFieldOption[]
}

export interface MagpieProfile {
  name: string
  active?: boolean
  summary?: string
}

export interface MagpiePlugin {
  spec: string
  addedAt: string | null
}

export interface MagpieAgentConfig {
  agentId: string
  name: string
  model: string | null
  effort: string | null
  effortLabel?: string
  provider?: string | null
  configPath?: string
  gatewayEndpoint?: string
  models?: MagpieFieldOption[]
  effortOptions?: string[]
  fields?: MagpieAgentField[]
}

export interface MagpieInfo {
  installed: boolean
  gatewayOnline: boolean
  endpoint: string
  address: string
  gatewayUrl?: string
  version: string | null
  configDir?: string
  protocols: string[]
  models: MagpieModel[]
  providers: Array<{
    id: string
    name: string
    host?: string
    chat?: string
    models: string[]
  }>
  plugins?: MagpiePlugin[]
  agents: Array<{
    id: string
    name: string
    model: string | null
    effort: string | null
    configPath?: string
  }>
  source?: 'cache' | 'cli' | 'none'
  lastCheckedAt?: string
  lastError?: string
  machineId?: string
}

export interface GatewayAgent {
  id: string
  name: string
  role: string
  machineId: string
  runtime: string
  modelRoute: string
  kind?: AgentKind
  accent?: string
  softAccent?: string
  command?: string
  binary?: string
  version?: string
  visibility: AgentVisibility
  shared: boolean
  proxyEnabled: boolean
  status: 'online' | 'busy' | 'offline'
  requestsToday: number
  source?: 'magpie' | 'local' | 'magpie+local'
  executionMode?: 'cli' | 'magpie-gateway' | 'config-only'
  magpie?: MagpieAgentConfig | null
}

export interface SharedApiRoute {
  id: string
  slug: string
  name: string
  machineId: string
  service: 'magpie'
  upstream: string
  protocols: string[]
  allowedAgentIds: string[]
  active: boolean
  requestsToday: number
  errorRate: number
  latencyMs: number
  keyPreview: string
  rateLimit: string
  authRequired: boolean
  autoGenerated?: boolean
  sourceAgentId?: string
  modelRoute?: string
}

export interface PluginPackage {
  id: string
  name: string
  description: string
  category: 'mcp' | 'skill' | 'workflow' | 'channel' | 'provider'
  version: string
  publisher: string
  capabilities: string[]
  installed: boolean
  installedAt: string | null
}
