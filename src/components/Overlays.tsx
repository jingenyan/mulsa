import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Clock3,
  Command,
  FileText,
  GitBranch,
  Layers3,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Plus,
  Search,
  SendHorizontal,
  Sparkles,
  SquareTerminal,
  UserRound,
  UsersRound,
  X,
  Zap,
} from 'lucide-react'
import type {
  Agent,
  AgentRouteOption,
  AgentSession,
  AgentTeam,
  Priority,
  Task,
  ToastMessage,
} from '../types'
import {
  AgentAvatar,
  CheckDot,
  PresencePill,
  PriorityMark,
  ProgressRing,
  StatusPill,
} from './ui'

interface TaskDrawerProps {
  task: Task
  agents: Agent[]
  sessions: AgentSession[]
  onClose: () => void
  onUpdateTask: (taskId: string, patch: Partial<Task>) => void
  onAddComment: (taskId: string, comment: string) => void
  onOpenSession: (agentId: string, sessionId: string) => void
  onDispatchSession?: (task: Task) => void
  onInterject: (taskId: string) => void
}

export function TaskDrawer({
  task,
  agents,
  sessions,
  onClose,
  onUpdateTask,
  onAddComment,
  onOpenSession,
  onDispatchSession,
  onInterject,
}: TaskDrawerProps) {
  const [comment, setComment] = useState('')
  const agent = agents.find((item) => item.id === task.assigneeId) ?? agents[0]
  const linkedSessions = sessions.filter((session) => task.sessionIds.includes(session.id))

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  function submitComment() {
    if (!comment.trim()) return
    onAddComment(task.id, comment.trim())
    setComment('')
  }

  return (
    <div className="drawer-layer">
      <button aria-label="关闭任务详情" className="drawer-scrim" onClick={onClose} type="button" />
      <aside aria-label="任务详情" className="task-drawer" role="dialog">
        <header className="drawer-header">
          <div className="drawer-id-line">
            <span className="task-id">{task.id}</span>
            <StatusPill status={task.status} />
            <span className="drawer-shared">
              <UsersRound size={11} />
              共享任务
            </span>
          </div>
          <div className="drawer-header-actions">
            <button aria-label="更多" className="icon-button" type="button">
              <MoreHorizontal size={17} />
            </button>
            <button aria-label="关闭" className="icon-button" onClick={onClose} type="button">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="drawer-scroll">
          <section className="drawer-title-section">
            <h2>{task.title}</h2>
            <p>{task.description}</p>
          </section>

          <section className="drawer-properties">
            <label>
              <span>
                <CircleDashed size={14} />
                状态
              </span>
              <select
                onChange={(event) =>
                  onUpdateTask(task.id, {
                    status: event.target.value as Task['status'],
                  })
                }
                value={task.status}
              >
                <option value="todo">待处理</option>
                <option value="in-progress">进行中</option>
                <option value="review">待验收</option>
                <option value="done">已完成</option>
              </select>
            </label>
            <label>
              <span>
                <Bot size={14} />
                负责人
              </span>
              <select
                onChange={(event) =>
                  onUpdateTask(task.id, { assigneeId: event.target.value })
                }
                value={task.assigneeId}
              >
                {agents.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.role}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                <Zap size={14} />
                优先级
              </span>
              <select
                onChange={(event) =>
                  onUpdateTask(task.id, {
                    priority: event.target.value as Priority,
                  })
                }
                value={task.priority}
              >
                <option value="high">高</option>
                <option value="medium">中</option>
                <option value="low">低</option>
              </select>
            </label>
            <label>
              <span>
                <CalendarDays size={14} />
                更新时间
              </span>
              <strong>{task.updatedAt}</strong>
            </label>
          </section>

          {task.status === 'in-progress' && (
            <section className="drawer-progress-card">
              <div>
                <span className="drawer-progress-icon">
                  <AgentAvatar agent={agent} showStatus size="sm" />
                </span>
                <div>
                  <strong>{agent.name} 正在推进这项工作</strong>
                  <small>{agent.runtime} · 已完成 {task.progress}%</small>
                </div>
              </div>
              <ProgressRing size={42} stroke={4} value={task.progress} />
            </section>
          )}

          <section className="drawer-section">
            <div className="drawer-section-head">
              <h3>验收条件</h3>
              <span>
                {task.acceptance.filter((item) => item.done).length}/{task.acceptance.length}
              </span>
            </div>
            <div className="acceptance-list">
              {task.acceptance.map((item, index) => (
                <button
                  className={item.done ? 'is-checked' : ''}
                  key={`${item.label}-${index}`}
                  onClick={() => {
                    const acceptance = task.acceptance.map((entry, entryIndex) =>
                      entryIndex === index ? { ...entry, done: !entry.done } : entry,
                    )
                    const completed = acceptance.filter((entry) => entry.done).length
                    onUpdateTask(task.id, {
                      acceptance,
                      progress: Math.round((completed / acceptance.length) * 100),
                    })
                  }}
                  type="button"
                >
                  <CheckDot checked={item.done} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </section>

          {linkedSessions.length > 0 && (
            <section className="drawer-section">
              <div className="drawer-section-head">
                <h3>关联会话</h3>
                <span>{linkedSessions.length} 个并行上下文</span>
              </div>
              <div className="drawer-session-list">
                {linkedSessions.map((session) => (
                  <button
                    key={session.id}
                    onClick={() => onOpenSession(agent.id, session.id)}
                    type="button"
                  >
                    <span
                      className="drawer-session-icon"
                      style={{ backgroundColor: `${session.accent}17`, color: session.accent }}
                    >
                      <SquareTerminal size={15} />
                    </span>
                    <span>
                      <strong>{session.title}</strong>
                      <small>{session.stage}</small>
                    </span>
                    <span className={`session-mini-status status-${session.status}`}>
                      {session.status === 'running'
                        ? '执行中'
                        : session.status === 'waiting'
                          ? '待确认'
                          : session.status === 'review'
                            ? '待评审'
                            : '已完成'}
                    </span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="drawer-section drawer-activity">
            <div className="drawer-section-head">
              <h3>讨论与记录</h3>
              <span>{task.comments} 条</span>
            </div>
            <div className="drawer-comment">
              <div className="comment-head">
                <AgentAvatar agent={agent} size="xs" />
                <span>
                  <strong>{agent.name}</strong> 更新了任务
                </span>
                <time>{task.updatedAt}</time>
              </div>
              <p>
                已把当前进展同步到共享执行面。需要你判断时，我会在收件箱里说明影响和推荐选项。
              </p>
            </div>
            <div className="drawer-add-comment">
              <textarea
                onChange={(event) => setComment(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    submitComment()
                  }
                }}
                placeholder="补充上下文，或直接向 Agent 提问…"
                rows={3}
                value={comment}
              />
              <div>
                <button aria-label="添加附件" className="icon-button" type="button">
                  <Paperclip size={14} />
                </button>
                <span>Enter 发送</span>
                <button
                  className="button button-dark button-small"
                  disabled={!comment.trim()}
                  onClick={submitComment}
                  type="button"
                >
                  <SendHorizontal size={13} />
                  评论
                </button>
              </div>
            </div>
          </section>
        </div>

        <footer className="drawer-footer">
          {onDispatchSession ? (
            <button
              className="button button-ghost"
              onClick={() => onDispatchSession(task)}
              type="button"
            >
              <SquareTerminal size={14} />
              派发到并行会话
            </button>
          ) : (
            <button className="button button-ghost" onClick={() => onInterject(task.id)} type="button">
              <MessageCircle size={14} />
              插话到当前运行
            </button>
          )}
          <button
            className="button button-dark"
            onClick={() =>
              onUpdateTask(task.id, {
                status: task.status === 'done' ? 'review' : 'review',
              })
            }
            type="button"
          >
            <CheckCircle2 size={14} />
            {task.status === 'review' ? '保持待验收' : '提交人工验收'}
          </button>
        </footer>
      </aside>
    </div>
  )
}

interface NewTaskModalProps {
  agents: Agent[]
  onClose: () => void
  onCreate: (input: {
    title: string
    description: string
    assigneeId: string
    priority: Priority
  }) => void
}

export function NewTaskModal({ agents, onClose, onCreate }: NewTaskModalProps) {
  const [description, setDescription] = useState('')
  const [assigneeId, setAssigneeId] = useState(agents[0]?.id ?? '')
  const [priority, setPriority] = useState<Priority>('medium')
  const selectedAgent = agents.find((agent) => agent.id === assigneeId) ?? agents[0]

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="modal-layer">
      <button aria-label="关闭" className="modal-scrim" onClick={onClose} type="button" />
      <form
        className="modal-card new-task-modal"
        onSubmit={(event) => {
          event.preventDefault()
          if (!description.trim() || !selectedAgent) return
          onCreate({
            title: description.trim(),
            description: description.trim(),
            assigneeId,
            priority,
          })
        }}
      >
        <header className="modal-header">
          <div>
            <span className="eyebrow">NEW TASK</span>
            <h2>把一项工作交给团队</h2>
            <p>直接写清要解决的问题或期望结果即可，不需要另起标题。</p>
          </div>
          <button aria-label="关闭" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          <label className="field-label">
            <span>要完成什么</span>
            <textarea
              autoFocus
              onChange={(event) => setDescription(event.target.value)}
              placeholder="直接描述要解决的问题、交付结果或边界。"
              rows={4}
              value={description}
            />
          </label>
          <div className="field-grid">
            <label className="field-label">
              <span>交给谁</span>
              <div className="select-with-avatar">
                <AgentAvatar agent={selectedAgent} size="sm" />
                <select
                  onChange={(event) => setAssigneeId(event.target.value)}
                  value={assigneeId}
                >
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name} · {agent.role}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </div>
            </label>
            <label className="field-label">
              <span>优先级</span>
              <div className="priority-segment">
                {(['low', 'medium', 'high'] as Priority[]).map((value) => (
                  <button
                    className={priority === value ? 'is-active' : ''}
                    key={value}
                    onClick={() => setPriority(value)}
                    type="button"
                  >
                    <PriorityMark priority={value} />
                    {value === 'low' ? '低' : value === 'medium' ? '中' : '高'}
                  </button>
                ))}
              </div>
            </label>
          </div>
          <div className="assignment-preview">
            <span
              className="assignment-icon"
              style={{ background: selectedAgent.softAccent, color: selectedAgent.accent }}
            >
              <Sparkles size={16} />
            </span>
            <div>
              <strong>
                {selectedAgent.name} 会接手并同步上下文
              </strong>
              <p>
                {selectedAgent.runtime} · 可使用项目仓库、已有决策和历史交付物
              </p>
            </div>
            <PresencePill agent={selectedAgent} />
          </div>
        </div>
        <footer className="modal-footer">
          <span>
            <kbd>⌘ Enter</kbd> 创建任务
          </span>
          <div>
            <button className="button button-ghost" onClick={onClose} type="button">
              取消
            </button>
            <button
              className="button button-dark"
              disabled={!description.trim() || !selectedAgent}
              type="submit"
            >
              <Plus size={15} />
              创建并指派
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}

interface NewSessionModalProps {
  agents: Agent[]
  teams: AgentTeam[]
  agentRoutes: AgentRouteOption[]
  defaultAgentId?: string
  onClose: () => void
  onCreate: (input: {
    ownerType: 'agent' | 'team'
    ownerId: string
    modelRoute: string
    title: string
    brief: string
  }) => void
}

export function NewSessionModal({
  agents,
  teams,
  agentRoutes,
  defaultAgentId = 'forge',
  onClose,
  onCreate,
}: NewSessionModalProps) {
  const [ownerType, setOwnerType] = useState<'agent' | 'team'>('agent')
  const [ownerId, setOwnerId] = useState(
    agentRoutes.find((route) => route.agentId === defaultAgentId)?.agentId ??
      agentRoutes[0]?.agentId ??
      defaultAgentId,
  )
  const [brief, setBrief] = useState('')
  const selectedTeam =
    ownerType === 'team'
      ? teams.find((team) => team.id === ownerId) ?? teams[0]
      : undefined
  const selectedAgent =
    agents.find(
      (agent) =>
        agent.id === (ownerType === 'team' ? selectedTeam?.leadAgentId : ownerId),
    ) ?? agents[0]
  const selectedRoute =
    ownerType === 'agent'
      ? agentRoutes.find((route) => route.agentId === selectedAgent?.id)
      : undefined
  const canCreate = Boolean(
    brief.trim() &&
      (ownerType === 'team' ? selectedTeam : selectedRoute),
  )
  const presets = ['处理异常边界', '补一轮回归验证', '整理实现说明']

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="modal-layer">
      <button aria-label="关闭" className="modal-scrim" onClick={onClose} type="button" />
      <form
        className="modal-card new-task-modal"
        onSubmit={(event) => {
          event.preventDefault()
          if (!canCreate) return
          const value = brief.trim()
          onCreate({
            ownerType,
            ownerId,
            modelRoute:
              ownerType === 'team'
                ? 'team/auto'
                : selectedRoute?.modelRoute ?? '',
            title: value,
            brief: value,
          })
        }}
      >
        <header className="modal-header">
          <div>
            <span className="eyebrow">NEW SESSION</span>
            <h2>开始一条独立会话</h2>
            <p>本机 Agent 与它的反代 API 作为同一个入口；选择团队时由团队自行调度，不需要选择模型。</p>
          </div>
          <button aria-label="关闭" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          <label className="field-label">
            <span>交给谁</span>
            <div className="target-type-tabs">
              <button
                className={ownerType === 'agent' ? 'is-active' : ''}
                onClick={() => {
                  setOwnerType('agent')
                  setOwnerId(defaultAgentId)
                }}
                type="button"
              >
                <Bot size={14} />
                单个 Agent
                <small>明确指定一位执行者</small>
              </button>
              <button
                className={ownerType === 'team' ? 'is-active' : ''}
                disabled={teams.length === 0}
                onClick={() => {
                  setOwnerType('team')
                  setOwnerId(teams[0]?.id ?? '')
                }}
                type="button"
              >
                <UsersRound size={14} />
                团队
                <small>
                  {teams.length > 0 ? '自动调度，无需选择模型' : '前往「本机 Agent」页创建团队'}
                </small>
              </button>
            </div>
            {ownerType === 'agent' ? (
              <div className="session-agent-picker">
                {agents.map((agent) => {
                  const route = agentRoutes.find(
                    (item) => item.agentId === agent.id,
                  )
                  return (
                    <button
                      className={agent.id === ownerId ? 'is-active' : ''}
                      disabled={!route}
                      key={agent.id}
                      onClick={() => setOwnerId(agent.id)}
                      type="button"
                    >
                      <AgentAvatar agent={agent} size="sm" showStatus />
                      <span>
                        <strong>{agent.name}</strong>
                        <small>
                          {route?.endpoint ?? '本机 Agent · 尚未开启可反代'}
                        </small>
                      </span>
                      {agent.id === ownerId && <Check size={14} />}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="session-team-picker">
                {teams.map((team) => (
                  <button
                    className={team.id === ownerId ? 'is-active' : ''}
                    key={team.id}
                    onClick={() => setOwnerId(team.id)}
                    type="button"
                  >
                    <span
                      className="team-picker-icon"
                      style={{ background: team.softAccent, color: team.accent }}
                    >
                      <UsersRound size={14} />
                    </span>
                    <span>
                      <strong>{team.name}</strong>
                      <small>{team.description}</small>
                    </span>
                    {team.id === ownerId && <Check size={14} />}
                  </button>
                ))}
              </div>
            )}
          </label>
          {ownerType === 'agent' && (
            <div className="session-route-summary">
              <Zap size={14} />
              <span>
                <small>当前执行入口</small>
                <strong>
                  {selectedAgent?.name ?? '本机 Agent'} ·{' '}
                  {selectedRoute?.endpoint ?? '本机运行'}
                </strong>
              </span>
            </div>
          )}
          <label className="field-label">
            <span>要完成什么</span>
            <textarea
              autoFocus
              onChange={(event) => setBrief(event.target.value)}
              placeholder="直接描述要解决的问题。"
              rows={4}
              value={brief}
            />
          </label>
          <div className="preset-row">
            <span>试试：</span>
            {presets.map((preset) => (
              <button
                key={preset}
                onClick={() => setBrief((current) => current || preset)}
                type="button"
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="session-context-preview">
            <span className="context-preview-icon">
              <Layers3 size={17} />
            </span>
            <div>
              <strong>
                {selectedTeam?.name ?? selectedAgent?.name ?? '本机 Agent'} 将建立独立会话
              </strong>
              <p>
                {selectedTeam
                  ? '团队自行决定成员与模型，不需要单独选择 API'
                  : 'Agent 与反代 API 成对切换，历史上下文只保留在这条会话中'}
              </p>
            </div>
            <span
              className="context-count"
              style={{
                background: selectedAgent?.softAccent,
                color: selectedAgent?.accent,
              }}
            >
              {selectedTeam
                ? '团队自动编排'
                : selectedRoute?.endpoint ?? '本机运行'}
            </span>
          </div>
        </div>
        <footer className="modal-footer">
          <span>
            <kbd>⌘ Enter</kbd> 启动会话
          </span>
          <div>
            <button className="button button-ghost" onClick={onClose} type="button">
              取消
            </button>
            <button
              className="button button-dark"
              disabled={!canCreate}
              type="submit"
            >
              <Plus size={15} />
              创建并运行
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}

export interface PaletteAction {
  id: string
  label: string
  detail: string
  group: string
  icon: React.ReactNode
  shortcut?: string
  run: () => void
}

export function CommandPalette({
  actions,
  onClose,
}: {
  actions: PaletteAction[]
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase()
    if (!value) return actions
    return actions.filter((action) =>
      `${action.label} ${action.detail} ${action.group}`.toLowerCase().includes(value),
    )
  }, [actions, query])

  useEffect(() => {
    inputRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)))
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((index) => Math.max(index - 1, 0))
      }
      if (event.key === 'Enter' && filtered[activeIndex]) {
        event.preventDefault()
        filtered[activeIndex].run()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeIndex, filtered, onClose])

  useEffect(() => setActiveIndex(0), [query])

  const groups = Array.from(new Set(filtered.map((action) => action.group)))

  return (
    <div className="palette-layer">
      <button aria-label="关闭命令面板" className="modal-scrim" onClick={onClose} type="button" />
      <div aria-label="命令面板" className="command-palette" role="dialog">
        <div className="palette-search">
          <Search size={18} />
          <input
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索任务、页面或执行一个动作…"
            ref={inputRef}
            value={query}
          />
          <kbd>ESC</kbd>
        </div>
        <div className="palette-results">
          {filtered.length === 0 && (
            <div className="palette-empty">
              <Search size={20} />
              没有找到匹配的命令
            </div>
          )}
          {groups.map((group) => (
            <div className="palette-group" key={group}>
              <span className="palette-group-label">{group}</span>
              {filtered
                .filter((action) => action.group === group)
                .map((action) => {
                  const index = filtered.indexOf(action)
                  return (
                    <button
                      className={index === activeIndex ? 'is-active' : ''}
                      key={action.id}
                      onClick={() => {
                        action.run()
                        onClose()
                      }}
                      onMouseEnter={() => setActiveIndex(index)}
                      type="button"
                    >
                      <span className="palette-action-icon">{action.icon}</span>
                      <span>
                        <strong>{action.label}</strong>
                        <small>{action.detail}</small>
                      </span>
                      {action.shortcut && <kbd>{action.shortcut}</kbd>}
                      {index === activeIndex && <ArrowRight size={14} />}
                    </button>
                  )
                })}
            </div>
          ))}
        </div>
        <footer className="palette-footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择
          </span>
          <span>
            <kbd>Enter</kbd> 打开
          </span>
          <span className="palette-footer-brand">
            Mulsa Command
          </span>
        </footer>
      </div>
    </div>
  )
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[]
  onDismiss: (id: string) => void
}) {
  return (
    <div aria-live="polite" className="toast-stack">
      {toasts.map((toast) => (
        <div className={`toast toast-${toast.tone ?? 'default'}`} key={toast.id}>
          <span className="toast-icon">
            {toast.tone === 'warning' ? (
              <AlertCircle size={16} />
            ) : (
              <CheckCircle2 size={16} />
            )}
          </span>
          <div>
            <strong>{toast.title}</strong>
            {toast.detail && <p>{toast.detail}</p>}
          </div>
          <button aria-label="关闭通知" onClick={() => onDismiss(toast.id)} type="button">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
