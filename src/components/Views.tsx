import { useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Blocks,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Clock3,
  Code2,
  FileCheck2,
  FileText,
  Filter,
  GitPullRequestArrow,
  Inbox,
  Layers3,
  MessageSquare,
  MoreHorizontal,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  Trash2,
  TrendingUp,
  UsersRound,
  Zap,
} from 'lucide-react'
import type {
  Agent,
  AgentSession,
  AgentTeam,
  Artifact,
  Decision,
  MagpieProfile,
  Task,
} from '../types'
import {
  AgentAvatar,
  AvatarStack,
  PresencePill,
  PriorityMark,
  ProgressRing,
  StatusPill,
} from './ui'

interface InboxViewProps {
  decisions: Decision[]
  agents: Agent[]
  tasks: Task[]
  resolvedChoices: Record<string, string>
  onResolveDecision: (decisionId: string, optionId: string) => void
  onOpenTask: (taskId: string) => void
}

export function InboxView({
  decisions,
  agents,
  tasks,
  resolvedChoices,
  onResolveDecision,
  onOpenTask,
}: InboxViewProps) {
  const [filter, setFilter] = useState<'pending' | 'all'>('pending')
  const pending = decisions.filter((decision) => !resolvedChoices[decision.id])
  const visible = filter === 'pending' ? pending : decisions

  return (
    <div className="inbox-view">
      <div className="inbox-toolbar">
        <div className="filter-tabs">
          <button
            className={filter === 'pending' ? 'is-active' : ''}
            onClick={() => setFilter('pending')}
            type="button"
          >
            待我拍板
            <span>{pending.length}</span>
          </button>
          <button
            className={filter === 'all' ? 'is-active' : ''}
            onClick={() => setFilter('all')}
            type="button"
          >
            全部请求
            <span>{decisions.length}</span>
          </button>
        </div>
        <div className="toolbar-spacer" />
        <button className="button button-ghost" type="button">
          <Filter size={14} />
          筛选
        </button>
        <button className="icon-button" type="button">
          <MoreHorizontal size={16} />
        </button>
      </div>

      <div className="inbox-layout">
        <div className="inbox-list">
          {visible.length === 0 && (
            <div className="inbox-empty">
              <span>
                <CheckCircle2 size={24} />
              </span>
              <h3>全部处理完了</h3>
              <p>Agent 会继续运行，只有需要你判断时才会回到这里。</p>
            </div>
          )}
          {visible.map((decision) => {
            const agent = agents.find((item) => item.id === decision.agentId) ?? agents[0]
            const task = tasks.find((item) => item.id === decision.taskId)
            const selected = resolvedChoices[decision.id]
            return (
              <article
                className={`inbox-decision ${selected ? 'is-resolved' : ''}`}
                key={decision.id}
              >
                <header className="inbox-decision-head">
                  <AgentAvatar agent={agent} showStatus size="md" />
                  <div className="inbox-source">
                    <span>
                      <strong>{agent.name}</strong>
                      <i>请求你确认</i>
                      <em>{decision.requestedAt}</em>
                    </span>
                    <small>{decision.source}</small>
                  </div>
                  {decision.urgency === 'attention' && !selected && (
                    <span className="attention-chip">
                      <AlertCircle size={12} />
                      会影响当前运行
                    </span>
                  )}
                  {selected && (
                    <span className="resolved-chip">
                      <Check size={12} />
                      已确认
                    </span>
                  )}
                  <button aria-label="更多" className="icon-button" type="button">
                    <MoreHorizontal size={16} />
                  </button>
                </header>

                <div className="inbox-decision-body">
                  <h2>{decision.title}</h2>
                  <p>{decision.context}</p>
                  {task && (
                    <button
                      className="decision-task-link"
                      onClick={() => onOpenTask(task.id)}
                      type="button"
                    >
                      <span className="task-id">{task.id}</span>
                      <span>{task.title}</span>
                      <StatusPill status={task.status} />
                      <ChevronRight size={14} />
                    </button>
                  )}
                </div>

                <div className="inbox-options">
                  {decision.options.map((option) => {
                    const isSelected = selected === option.id
                    return (
                      <button
                        className={`${option.recommended ? 'is-recommended' : ''} ${
                          isSelected ? 'is-selected' : ''
                        }`}
                        disabled={Boolean(selected)}
                        key={option.id}
                        onClick={() => onResolveDecision(decision.id, option.id)}
                        type="button"
                      >
                        <span className="option-check">
                          {isSelected ? <Check size={13} /> : <CircleDashed size={14} />}
                        </span>
                        <span>
                          <strong>{option.label}</strong>
                          <small>{option.description}</small>
                        </span>
                        {option.recommended && <em>Agent 推荐</em>}
                        {!selected && <ArrowRight size={15} />}
                      </button>
                    )
                  })}
                </div>

                {selected && (
                  <div className="inbox-resolved-note">
                    <CheckCircle2 size={14} />
                    决定已同步给 {agent.name}
                    与相关 Agent，任务将继续执行。
                  </div>
                )}
              </article>
            )
          })}
        </div>

        <aside className="inbox-aside">
          <div className="aside-card guidance-card">
            <span className="aside-icon">
              <ShieldCheck size={17} />
            </span>
            <h3>只在关键处打扰你</h3>
            <p>
              可逆、低风险的步骤由 Agent 自动推进；涉及范围、权限、成本或上线时，会停在这里等你决定。
            </p>
            <div className="guidance-list">
              <span>
                <Check size={12} />
                安全读取自动执行
              </span>
              <span>
                <Check size={12} />
                代码改动必须评审
              </span>
              <span>
                <Check size={12} />
                上线与数据范围人工确认
              </span>
            </div>
            <button type="button">
              查看自动化规则
              <ChevronRight size={13} />
            </button>
          </div>
        </aside>
      </div>
    </div>
  )
}

interface TeamViewProps {
  agents: Agent[]
  teams: AgentTeam[]
  sessions: AgentSession[]
  tasks: Task[]
  magpieModels?: Array<{ id: string; label?: string; provider?: string }>
  magpieProfiles: MagpieProfile[]
  magpieTelemetry?: {
    providers: Array<{
      id: string
      name: string
      host: string
      maskedKey: string
      disabled: boolean
      models: string[]
    }>
    summary: {
      recentSampleCount: number
      totalInputTokens: number
      totalOutputTokens: number
    }
    recentCalls: Array<{
      id: string
      at: string
      agent: string
      model: string
      provider: string
      inputTokens: number
      outputTokens: number
      durationMs: number
      status: string
    }>
    mulsaLogs: Array<{
      id: string
      at: string
      agentName: string
      machineId: string
      model: string
      durationMs: number
      mode: string
    }>
  } | null
  onOpenParallel: (agentId?: string) => void
  onNewSession: (agentId?: string) => void
  onConfigureAgent: (agentId: string) => void
  onQuickUpdateMagpie?: (
    agentId: string,
    payload: { action?: string; model?: string; fields?: Record<string, string> },
  ) => Promise<void>
  onRefreshMagpie: () => void
  onSaveMagpieProfile: (name: string) => void
  onUseMagpieProfile: (name: string) => void
  onDeleteMagpieProfile: (name: string) => void
  onOpenCreateTeam: () => void
  onDeleteTeam: (teamId: string) => void
  onStartTeamSession: (teamId: string) => void
}

export function TeamView({
  agents,
  teams,
  magpieModels = [],
  magpieProfiles,
  magpieTelemetry,
  onNewSession,
  onQuickUpdateMagpie,
  onRefreshMagpie,
  onSaveMagpieProfile,
  onUseMagpieProfile,
  onDeleteMagpieProfile,
  onOpenCreateTeam,
  onDeleteTeam,
  onStartTeamSession,
}: TeamViewProps) {
  const [query, setQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [profileName, setProfileName] = useState('')

  const filteredAgents = useMemo(() => {
    const kw = query.trim().toLowerCase()
    if (!kw) return agents
    return agents.filter((a) =>
      `${a.name} ${a.id} ${a.model || ''} ${a.configPath || ''}`
        .toLowerCase()
        .includes(kw),
    )
  }, [agents, query])

  const visibleAgents =
    showAll || query.trim() ? filteredAgents : filteredAgents.slice(0, 7)
  const hiddenCount = Math.max(0, filteredAgents.length - visibleAgents.length)

  async function applyQuick(
    agentId: string,
    key: string,
    payload: { action?: string; model?: string; fields?: Record<string, string> },
  ) {
    if (!onQuickUpdateMagpie) return
    setBusyKey(`${agentId}:${key}`)
    try {
      await onQuickUpdateMagpie(agentId, payload)
    } finally {
      setBusyKey(null)
    }
  }

  if (agents.length === 0) {
    return (
      <div className="workspace-empty">
        <span>
          <Bot size={24} />
        </span>
        <h2>未发现本机 Agent</h2>
        <p>Mulsa 启动时会扫描本机 CLI 与 Magpie 配置，不会创建演示角色。</p>
      </div>
    )
  }

  return (
    <div className="magpie-agents-page">
      {/* Top Toolbar matching Magpie Agent / 本机 */}
      <div className="magpie-toolbar">
        <div className="magpie-breadcrumb">
          <span>Agent</span>
          <i>/</i>
          <strong>本机</strong>
        </div>
        <div className="magpie-toolbar-right">
          <label className="magpie-search-input">
            <Search size={13} />
            <input
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索 Agent..."
              value={query}
            />
          </label>
          <button
            className="magpie-icon-btn"
            onClick={onRefreshMagpie}
            title="重新扫描本机与 Magpie 配置"
            type="button"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Single Crisp White List Card matching Magpie */}
      <section className="magpie-list-card">
        {visibleAgents.map((agent) => {
          const isExpanded = expandedId === agent.id
          const isConnected = Boolean(
            agent.model || agent.magpie?.provider === 'magpie',
          )
          const modelOptions = (() => {
            const seen = new Set<string>()
            const items: Array<{ value: string; label: string }> = []
            for (const opt of agent.magpie?.models ?? []) {
              const val = opt.ref || opt.value
              if (!val || seen.has(val)) continue
              seen.add(val)
              items.push({ value: val, label: opt.label || val })
            }
            for (const m of magpieModels) {
              if (!m.id || seen.has(m.id)) continue
              seen.add(m.id)
              items.push({ value: m.id, label: m.label || m.id })
            }
            return items
          })()
          const extraFields = (agent.magpie?.fields ?? []).filter(
            (f) =>
              f.key !== 'model' &&
              !f.key.startsWith('aux:') &&
              f.key !== 'login' &&
              f.key !== 'statusline',
          )

          return (
            <div
              className={`magpie-agent-item ${isExpanded ? 'is-expanded' : ''}`}
              key={agent.id}
            >
              <div className="magpie-agent-row">
                <div className="magpie-agent-left">
                  <AgentAvatar agent={agent} size="sm" />
                  <div className="magpie-agent-text">
                    <div className="magpie-agent-title-line">
                      <strong>{agent.name}</strong>
                      <span>
                        {agent.executionMode === 'cli' ? 'CLI' : 'Magpie'}
                      </span>
                    </div>
                    <div className="magpie-agent-sub-line">
                      <i className={isConnected ? 'is-on' : ''} />
                      <span>
                        {agent.configPath ||
                          (isConnected ? '已接入本机 Magpie 网关' : '未配置模型')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="magpie-agent-controls">
                  <button
                    className={`magpie-detail-btn ${isExpanded ? 'is-open' : ''}`}
                    onClick={() =>
                      setExpandedId(isExpanded ? null : agent.id)
                    }
                    type="button"
                  >
                    {isExpanded ? '收起' : '详情 ›'}
                  </button>

                  <select
                    aria-label={`${agent.name} 模型`}
                    className="magpie-model-pill"
                    disabled={busyKey === `${agent.id}:model`}
                    onChange={(event) =>
                      void applyQuick(agent.id, 'model', {
                        model: event.target.value,
                      })
                    }
                    value={agent.model || ''}
                  >
                    <option value="">默认</option>
                    {agent.model &&
                      !modelOptions.some((o) => o.value === agent.model) && (
                        <option value={agent.model}>{agent.model}</option>
                      )}
                    {modelOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <button
                    aria-label={`与 ${agent.name} 对话`}
                    className="magpie-chat-btn"
                    disabled={!agent.runnable}
                    onClick={() => onNewSession(agent.id)}
                    title="直接发起会话"
                    type="button"
                  >
                    对话
                  </button>

                  <label
                    className="magpie-switch"
                    title={isConnected ? '已接入 Magpie' : '未接入 Magpie'}
                  >
                    <input
                      checked={isConnected}
                      disabled={busyKey === `${agent.id}:toggle`}
                      onChange={() =>
                        void applyQuick(
                          agent.id,
                          'toggle',
                          isConnected
                            ? { action: 'disconnect' }
                            : { model: modelOptions[0]?.value || '' },
                        )
                      }
                      type="checkbox"
                    />
                    <span />
                  </label>
                </div>
              </div>

              {isExpanded && (
                <div className="magpie-agent-detail">
                  {extraFields.length > 0 ? (
                    <div className="magpie-kv-list">
                      {extraFields.map((field) => (
                        <div className="magpie-kv-row" key={field.key}>
                          <span className="magpie-kv-label">{field.label}</span>
                          <div className="magpie-kv-control">
                            {field.options.length > 0 ? (
                              <select
                                className="magpie-model-pill"
                                disabled={busyKey === `${agent.id}:${field.key}`}
                                onChange={(event) =>
                                  void applyQuick(agent.id, field.key, {
                                    fields: { [field.key]: event.target.value },
                                  })
                                }
                                value={field.value || ''}
                              >
                                <option value="">默认</option>
                                {field.value &&
                                  !field.options.some(
                                    (o) => (o.ref || o.value) === field.value,
                                  ) && (
                                    <option value={field.value}>
                                      {field.value}
                                    </option>
                                  )}
                                {field.options.map((opt) => {
                                  const val = opt.ref || opt.value
                                  return (
                                    <option key={`${field.key}-${val}`} value={val}>
                                      {opt.label || val}
                                    </option>
                                  )
                                })}
                              </select>
                            ) : (
                              <input
                                className="magpie-inline-input"
                                defaultValue={field.value || ''}
                                onBlur={(event) => {
                                  const next = event.target.value.trim()
                                  if (next !== (field.value || '').trim()) {
                                    void applyQuick(agent.id, field.key, {
                                      fields: { [field.key]: next },
                                    })
                                  }
                                }}
                                placeholder="默认"
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="magpie-detail-empty">
                      该 Agent 当前由 Magpie 统一接管主模型路由。
                    </p>
                  )}

                  <div className="magpie-detail-footer">
                    <span className="magpie-config-path">
                      {agent.configPath
                        ? `改动了 ${agent.configPath}`
                        : '本机 Magpie 网关管理'}
                    </span>
                    <div className="magpie-detail-actions">
                      <button
                        className="magpie-link-btn"
                        disabled={busyKey === `${agent.id}:default`}
                        onClick={() =>
                          void applyQuick(agent.id, 'default', {
                            action: 'default',
                          })
                        }
                        type="button"
                      >
                        恢复默认
                      </button>
                      <button
                        className="magpie-danger-btn"
                        disabled={busyKey === `${agent.id}:disconnect`}
                        onClick={() =>
                          void applyQuick(agent.id, 'disconnect', {
                            action: 'disconnect',
                          })
                        }
                        type="button"
                      >
                        断开并还原
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}

        {hiddenCount > 0 && (
          <div className="magpie-card-footer">
            <button
              className="magpie-expand-all-btn"
              onClick={() => setShowAll(true)}
              type="button"
            >
              显示其余 {hiddenCount} 个 ⌄
            </button>
          </div>
        )}
      </section>

      {/* Single-line Magpie Profiles Bar */}
      <section className="magpie-profiles-bar">
        <div className="magpie-profiles-left">
          <strong>方案</strong>
          {magpieProfiles.length === 0 ? (
            <span>保存各 Agent 的设置，之后一键切回</span>
          ) : (
            <div className="magpie-profile-chips">
              {magpieProfiles.map((p) => (
                <span className="magpie-profile-chip" key={p.name}>
                  <button
                    onClick={() => onUseMagpieProfile(p.name)}
                    type="button"
                  >
                    {p.name}
                  </button>
                  <button
                    aria-label={`删除 ${p.name}`}
                    onClick={() => onDeleteMagpieProfile(p.name)}
                    type="button"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="magpie-profiles-right">
          <input
            className="magpie-inline-input"
            onChange={(event) => setProfileName(event.target.value)}
            placeholder="方案名称…"
            value={profileName}
          />
          <button
            className="magpie-save-profile-btn"
            disabled={!profileName.trim()}
            onClick={() => {
              if (!profileName.trim()) return
              onSaveMagpieProfile(profileName.trim())
              setProfileName('')
            }}
            type="button"
          >
            + 保存当前
          </button>
        </div>
      </section>

      {/* Multica Squads in matching compact Magpie list style */}
      <div className="magpie-sub-head">
        <strong>智能体团队</strong>
        <button
          className="magpie-save-profile-btn"
          onClick={onOpenCreateTeam}
          type="button"
        >
          + 新建团队
        </button>
      </div>
      {teams.length > 0 && (
        <section className="magpie-list-card">
          {teams.map((team) => {
            const members = team.agentIds
              .map((id) => agents.find((a) => a.id === id))
              .filter((a): a is Agent => Boolean(a))
            return (
              <div className="magpie-agent-row" key={team.id}>
                <div className="magpie-agent-left">
                  <span className="magpie-team-badge">
                    <UsersRound size={15} />
                  </span>
                  <div className="magpie-agent-text">
                    <div className="magpie-agent-title-line">
                      <strong>{team.name}</strong>
                      <span>{members.length} 名成员</span>
                    </div>
                    <div className="magpie-agent-sub-line">
                      <span>
                        {members.map((m) => m.name).join(' · ') || team.description}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="magpie-agent-controls">
                  <button
                    className="magpie-chat-btn"
                    onClick={() => onStartTeamSession(team.id)}
                    type="button"
                  >
                    发起对话
                  </button>
                  <button
                    aria-label={`删除 ${team.name}`}
                    className="magpie-danger-btn"
                    onClick={() => onDeleteTeam(team.id)}
                    type="button"
                  >
                    删除
                  </button>
                </div>
              </div>
            )
          })}
        </section>
      )}

      {/* Magpie Providers & Live Telemetry */}
      {magpieTelemetry && (
        <>
          <div className="magpie-sub-head">
            <strong>供应商 · {magpieTelemetry.providers.length}</strong>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              近期采样 {magpieTelemetry.summary.recentSampleCount} 次 · 输入{' '}
              {magpieTelemetry.summary.totalInputTokens.toLocaleString()} / 输出{' '}
              {magpieTelemetry.summary.totalOutputTokens.toLocaleString()} tok
            </span>
          </div>
          {magpieTelemetry.providers.length > 0 && (
            <section className="magpie-list-card">
              {magpieTelemetry.providers.map((provider) => (
                <div className="magpie-agent-row" key={provider.id}>
                  <div className="magpie-agent-left">
                    <span className="magpie-team-badge">
                      <Zap size={14} />
                    </span>
                    <div className="magpie-agent-text">
                      <div className="magpie-agent-title-line">
                        <strong>{provider.name}</strong>
                        <span>{provider.models.length} 个模型</span>
                      </div>
                      <div className="magpie-agent-sub-line">
                        <i className={provider.disabled ? '' : 'is-on'} />
                        <span>
                          {provider.host || provider.id}
                          {provider.maskedKey ? ` · ${provider.maskedKey}` : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="magpie-agent-controls">
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {provider.disabled ? '已关闭' : '已启用'}
                    </span>
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  )
}

function MetricCard({
  icon,
  label,
  value,
  copy,
  trend,
  accent,
}: {
  icon: React.ReactNode
  label: string
  value: string | number
  copy: string
  trend: string
  accent: string
}) {
  return (
    <article className={`metric-card metric-${accent}`}>
      <div className="metric-card-top">
        <span className="metric-icon">{icon}</span>
        <button aria-label="更多" type="button">
          <MoreHorizontal size={16} />
        </button>
      </div>
      <span className="metric-label">{label}</span>
      <div className="metric-value-line">
        <strong>{value}</strong>
        <span>{trend}</span>
      </div>
      <p>{copy}</p>
    </article>
  )
}

function ActivityEntry({
  agent,
  label,
  copy,
  time,
}: {
  agent?: Agent
  label: string
  copy: string
  time: string
}) {
  if (!agent) return null
  return (
    <div className="activity-entry">
      <AgentAvatar agent={agent} showStatus size="sm" />
      <div>
        <span>
          <strong>{label}</strong>
          <time>{time}</time>
        </span>
        <p>{copy}</p>
      </div>
    </div>
  )
}

interface ArtifactsViewProps {
  artifacts: Artifact[]
  agents: Agent[]
  onOpenTask: (taskId: string) => void
  onNotify: (title: string, detail?: string) => void
}

export function ArtifactsView({
  artifacts,
  agents,
  onOpenTask,
  onNotify,
}: ArtifactsViewProps) {
  const [filter, setFilter] = useState<'all' | Artifact['type']>('all')
  const visible =
    filter === 'all'
      ? artifacts
      : artifacts.filter((artifact) => artifact.type === filter)

  return (
    <div className="artifacts-view">
      <div className="artifacts-toolbar">
        <div className="filter-tabs">
          {[
            ['all', '全部'],
            ['preview', '预览'],
            ['pull-request', 'Pull Request'],
            ['document', '文档'],
            ['report', '报告'],
          ].map(([value, label]) => (
            <button
              className={filter === value ? 'is-active' : ''}
              key={value}
              onClick={() => setFilter(value as typeof filter)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="toolbar-spacer" />
        <div className="artifact-sync">
          <span>
            <i />
            {artifacts.length} 个产物已与任务同步
          </span>
        </div>
      </div>

      <div className="artifact-grid">
        {visible.map((artifact, index) => {
          const agent =
            agents.find((item) => artifact.source.includes(item.name)) ?? agents[0]
          return (
            <article className="artifact-card" key={artifact.id}>
              <ArtifactPreview artifact={artifact} index={index} />
              <div className="artifact-card-body">
                <div className="artifact-type-line">
                  <span
                    className="artifact-type"
                    style={{ color: artifact.accent, background: `${artifact.accent}14` }}
                  >
                    {artifact.type === 'preview'
                      ? '交互预览'
                      : artifact.type === 'pull-request'
                        ? 'Pull Request'
                        : artifact.type === 'document'
                          ? '决策文档'
                          : '验收报告'}
                  </span>
                  <span>{artifact.updatedAt}</span>
                </div>
                <h2>{artifact.title}</h2>
                <div className="artifact-source">
                  <AgentAvatar agent={agent} size="xs" />
                  <span>{artifact.source}</span>
                  <i />
                  <span>{artifact.meta}</span>
                </div>
                <div className="artifact-card-footer">
                  <button
                    className="button button-ghost button-small"
                    onClick={() => onOpenTask(artifact.taskId)}
                    type="button"
                  >
                    {artifact.taskId}
                    <ChevronRight size={13} />
                  </button>
                  <button
                    className="button button-dark button-small"
                    onClick={() =>
                      onNotify('已打开产物预览', `${artifact.title} · 原型模式`)
                    }
                    type="button"
                  >
                    打开产物
                    <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}

function ArtifactPreview({
  artifact,
  index,
}: {
  artifact: Artifact
  index: number
}) {
  if (artifact.type === 'preview') {
    return (
      <div className="artifact-preview browser-preview">
        <div className="browser-chrome">
          <span />
          <span />
          <span />
          <i>northstar.app/feedback</i>
        </div>
        <div className="preview-ui">
          <div className="preview-ui-bar">
            <strong>反馈</strong>
            <span>42 条结果</span>
            <button type="button">导出 CSV</button>
          </div>
          {[0, 1, 2].map((row) => (
            <div className="preview-ui-row" key={row}>
              <span />
              <span style={{ width: `${58 + row * 8}%` }} />
              <i />
            </div>
          ))}
        </div>
      </div>
    )
  }
  if (artifact.type === 'pull-request') {
    return (
      <div className="artifact-preview code-preview">
        <div className="code-preview-head">
          <GitPullRequestArrow size={15} />
          <span>fix/csv-bom</span>
          <i />
          <span>release/0.9</span>
        </div>
        <div className="code-lines">
          <span>
            <i>42</i>
            <em className="minus">−</em>
            return rows.join(',')
          </span>
          <span>
            <i>42</i>
            <em className="plus">+</em>
            return '\uFEFF' + rows.join(',')
          </span>
          <span>
            <i>43</i>
            <em className="plus">+</em>
            assert(headers[0].startsWith('内容'))
          </span>
        </div>
        <div className="code-check">
          <CheckCircle2 size={13} />
          24 checks passed
        </div>
      </div>
    )
  }
  if (artifact.type === 'report') {
    return (
      <div className="artifact-preview report-preview">
        <div className="report-top">
          <FileCheck2 size={17} />
          <span>
            <strong>导出功能验收</strong>
            <small>Release readiness</small>
          </span>
          <em>8 / 12</em>
        </div>
        <div className="report-progress">
          <span style={{ width: '67%' }} />
        </div>
        {[0, 1, 2].map((row) => (
          <div className="report-row" key={row}>
            <span>{row === 2 ? <CircleDashed size={13} /> : <Check size={13} />}</span>
            <i style={{ width: `${62 + row * 6}%` }} />
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="artifact-preview document-preview">
      <span className="doc-label">DECISION RECORD · 024</span>
      <h3>导出范围与权限边界</h3>
      <p>Feedback export scope & access</p>
      <div className="doc-rule" />
      <div className="doc-lines">
        <span style={{ width: '88%' }} />
        <span style={{ width: '72%' }} />
        <span style={{ width: '80%' }} />
      </div>
      <div className="doc-stamp">
        <ShieldCheck size={13} />
        已批准
      </div>
      <span className="doc-number">0{index + 1}</span>
    </div>
  )
}
