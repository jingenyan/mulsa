import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowUp,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  FileDiff,
  Laptop2,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Rocket,
  Shield,
  ShieldCheck,
  SquareTerminal,
  UsersRound,
  X,
} from 'lucide-react'
import type {
  Agent,
  AgentRouteOption,
  AgentSession,
  AgentTeam,
  MagpieModel,
  SessionMessage,
} from '../types'
import { AgentModelPopover } from './AgentModelPopover'
import { AgentAvatar, PresencePill, ProgressRing, StatusPill } from './ui'

interface ParallelWorkbenchProps {
  agents: Agent[]
  teams: AgentTeam[]
  agentRoutes: AgentRouteOption[]
  magpieModels?: MagpieModel[]
  focusedSessionId?: string
  focusSignal?: number
  newSessionSignal?: number
  agentsLoading?: boolean
  sessions: AgentSession[]
  allSessions?: AgentSession[]
  projects?: Array<{
    id: string
    name: string
    path: string
    isGit?: boolean
    branch?: string
    changedFiles?: number
  }>
  activeProjectId?: string
  onAddProject?: (dirPath: string) => void
  onSelectProject?: (projectId: string) => void
  onSelectSession?: (sessionId: string) => void
  onAddSession: () => void
  onOpenMenu?: () => void
  onOpenSession?: (sessionId: string) => void
  onSelectAgentModel?: (agentId: string, model: string) => Promise<void>
  onSelectAgentEffort?: (agentId: string, effort: string) => Promise<void>
  onConfigureAgent?: (agentId: string) => void
  onCreateQuickSession: (input: {
    ownerType: 'agent' | 'team'
    ownerId: string
    modelRoute: string
    brief: string
  }) => void
  onReassignSession: (
    sessionId: string,
    patch: {
      ownerType: 'agent' | 'team'
      ownerId: string
      agentId: string
      modelRoute: string
    },
  ) => void
  onCloseSession: (sessionId: string) => void
  onSendMessage: (sessionId: string, content: string) => void
  onResolveMessage: (sessionId: string, messageId: string) => void
  onNotify: (title: string, detail?: string) => void
}

function greetingByHour() {
  const hour = new Date().getHours()
  if (hour < 12) return '上午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export function ParallelWorkbench({
  agents,
  teams,
  agentRoutes,
  magpieModels = [],
  focusedSessionId = '',
  focusSignal = 0,
  newSessionSignal = 0,
  agentsLoading = false,
  sessions,
  allSessions = sessions,
  projects = [],
  activeProjectId = '',
  onAddProject,
  onSelectProject,
  onSelectSession,
  onOpenMenu,
  onOpenSession,
  onSelectAgentModel,
  onSelectAgentEffort,
  onConfigureAgent,
  onCreateQuickSession,
  onReassignSession,
  onCloseSession,
  onSendMessage,
  onResolveMessage,
  onNotify,
}: ParallelWorkbenchProps) {
  const [activeSessionId, setActiveSessionId] = useState(sessions[0]?.id ?? '')
  const [paneCount, setPaneCount] = useState<1 | 2 | 3 | 4>(() => {
    try {
      const saved = Number(window.localStorage.getItem('mulsa.paneCount.v1'))
      if (saved === 1 || saved === 2 || saved === 3 || saved === 4) return saved
    } catch {
      // ignore storage errors
    }
    return 1
  })
  const [composingNew, setComposingNew] = useState(false)
  const [quickOwner, setQuickOwner] = useState('')
  const [quickBrief, setQuickBrief] = useState('')
  const [launcherFocused, setLauncherFocused] = useState(false)
  const quickInputRef = useRef<HTMLTextAreaElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const quickRoute = quickOwner.startsWith('agent:')
    ? agentRoutes.find(
        (route) => route.agentId === quickOwner.split(':')[1],
      )
    : undefined
  const quickTeam = quickOwner.startsWith('team:')
    ? teams.find((team) => team.id === quickOwner.split(':')[1])
    : undefined
  const selectableAgentIds = new Set(
    agentRoutes.map((route) => route.agentId),
  )
  const selectableAgents = agents.filter((agent) =>
    selectableAgentIds.has(agent.id),
  )
  const canStartQuickSession =
    Boolean(quickBrief.trim()) &&
    (quickOwner.startsWith('team:') ? Boolean(quickTeam) : Boolean(quickRoute))

  useEffect(() => {
    try {
      window.localStorage.setItem('mulsa.paneCount.v1', String(paneCount))
    } catch {
      // ignore storage errors
    }
  }, [paneCount])

  useEffect(() => {
    if (focusedSessionId) {
      setActiveSessionId(focusedSessionId)
      setComposingNew(false)
    }
  }, [focusedSessionId, focusSignal])

  useEffect(() => {
    if (newSessionSignal > 0) {
      setComposingNew(true)
      window.setTimeout(() => quickInputRef.current?.focus(), 30)
    }
  }, [newSessionSignal])

  useEffect(() => {
    if (sessions.length > 0 && !sessions.some((item) => item.id === activeSessionId)) {
      setActiveSessionId(sessions[sessions.length - 1].id)
    }
    if (sessions.length === 0) {
      setComposingNew(false)
    }
  }, [activeSessionId, sessions])

  useEffect(() => {
    const currentOwnerId = quickOwner.split(':')[1]
    const validAgent =
      quickOwner.startsWith('agent:') &&
      agentRoutes.some((route) => route.agentId === currentOwnerId)
    const validTeam =
      quickOwner.startsWith('team:') &&
      teams.some((team) => team.id === currentOwnerId)
    if (validAgent || validTeam) return
    if (agentRoutes[0]) {
      setQuickOwner(`agent:${agentRoutes[0].agentId}`)
    } else if (teams[0]) {
      setQuickOwner(`team:${teams[0].id}`)
    } else {
      setQuickOwner('')
    }
  }, [agentRoutes, quickOwner, teams])

  const visibleSessions = (() => {
    if (sessions.length === 0) return []
    if (paneCount === 1) {
      const current =
        sessions.find((item) => item.id === activeSessionId) ??
        sessions[sessions.length - 1]
      return current ? [current] : []
    }
    const activeIndex = Math.max(
      0,
      sessions.findIndex((item) => item.id === activeSessionId),
    )
    const maxStart = Math.max(0, sessions.length - paneCount)
    const start = Math.min(activeIndex, maxStart)
    return sessions.slice(start, start + paneCount)
  })()

  function focusSession(sessionId: string) {
    setComposingNew(false)
    setActiveSessionId(sessionId)
    onSelectSession?.(sessionId)
    document
      .getElementById(`session-pane-${sessionId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' })
  }

  function startQuickSession() {
    const value = quickBrief.trim()
    if (!value || !canStartQuickSession) {
      quickInputRef.current?.focus()
      return
    }
    const [ownerType, ownerId] = quickOwner.split(':') as [
      'agent' | 'team',
      string,
    ]
    onCreateQuickSession({
      ownerType,
      ownerId,
      modelRoute:
        ownerType === 'team' ? 'team/auto' : quickRoute?.modelRoute ?? '',
      brief: value,
    })
    setQuickBrief('')
    setLauncherFocused(false)
    setComposingNew(false)
  }

  const showNewComposer = sessions.length === 0 || composingNew
  const anyStreaming = sessions.some((session) => session.status === 'running')
  const recentSessions = [...allSessions].reverse().slice(0, 4)
  const activeSession =
    sessions.find((item) => item.id === activeSessionId) ??
    sessions[sessions.length - 1]
  const activeAgent = activeSession
    ? agents.find((a) => a.id === activeSession.agentId)
    : undefined

  return (
    <div className={`parallel-workbench ${anyStreaming ? 'is-streaming' : ''} ${showNewComposer ? 'is-home-stage' : ''}`}>
      {showNewComposer && <div aria-hidden="true" className="kettu-aurora-backdrop" />}
      <WaterWaveBackdrop active={anyStreaming} />
      {!showNewComposer && (
        <div className="kettu-chat-topbar">
          <div className="kettu-chat-topbar-left">
            {onOpenMenu && (
              <button
                aria-label="打开侧栏"
                className="mobile-menu"
                onClick={onOpenMenu}
                type="button"
              >
                <Menu size={17} />
              </button>
            )}
            {paneCount === 1 && activeSession ? (
              <div className="kettu-chat-title">
                {activeSession.ownerType === 'team' ? (
                  <UsersRound size={15} />
                ) : activeAgent ? (
                  <AgentAvatar agent={activeAgent} size="xs" />
                ) : (
                  <Bot size={15} />
                )}
                <strong>{activeSession.title}</strong>
              </div>
            ) : (
              <div className="session-tabs-scroll">
                {sessions.map((session) => {
                  const ownerAgent =
                    agents.find((item) => item.id === session.agentId) ?? agents[0]
                  return (
                    <button
                      className={`session-tab ${activeSessionId === session.id ? 'is-active' : ''}`}
                      key={session.id}
                      onClick={() => focusSession(session.id)}
                      title={session.title}
                      type="button"
                    >
                      {session.ownerType === 'team' ? (
                        <span className="session-tab-owner team">
                          <UsersRound size={10} />
                        </span>
                      ) : (
                        <AgentAvatar agent={ownerAgent} size="xs" />
                      )}
                      <span>{session.title}</span>
                      <span
                        aria-label={`关闭 ${session.title}`}
                        className="session-tab-close"
                        onClick={(event) => {
                          event.stopPropagation()
                          onCloseSession(session.id)
                        }}
                        role="button"
                        tabIndex={0}
                      >
                        <X size={12} />
                      </span>
                    </button>
                  )
                })}
                <button
                  className="new-session-tab"
                  onClick={() => {
                    setComposingNew(true)
                    window.setTimeout(() => quickInputRef.current?.focus(), 30)
                  }}
                  type="button"
                >
                  <Plus size={14} />
                  新建会话
                </button>
              </div>
            )}
          </div>

          <div className="pane-count-switcher" role="group" aria-label="并行会话数">
            <span>分栏</span>
            {([1, 2, 3, 4] as const).map((count) => (
              <button
                className={paneCount === count ? 'is-active' : ''}
                key={count}
                onClick={() => {
                  setPaneCount(count)
                  setComposingNew(false)
                }}
                title={count === 1 ? '单会话视图' : `同时显示 ${count} 个并行会话`}
                type="button"
              >
                {count}
              </button>
            ))}
          </div>
        </div>
      )}

      {showNewComposer ? (
        <div className="kettu-home-stage">
          <div className="kettu-home-center">
            <h1 className="kettu-home-greeting">
              {agentsLoading ? '正在识别本机 Agent…' : `${greetingByHour()}，Mulsa`}
            </h1>

            <div className="kettu-home-composer-shell">
              <div
                className={`session-composer kettu-home-composer ${launcherFocused ? 'is-focused' : ''}`}
              >
                <textarea
                  aria-label="新会话目标"
                  autoFocus
                  onChange={(event) => setQuickBrief(event.target.value)}
                  onFocus={() => setLauncherFocused(true)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      startQuickSession()
                    }
                  }}
                  placeholder="描述一个任务..."
                  ref={quickInputRef}
                  rows={3}
                  value={quickBrief}
                />
                <div className="session-composer-tools">
                  <div className="kettu-composer-left-tools">
                    <span className="kettu-tool-chip">
                      <Plus size={14} />
                    </span>
                    <span className="kettu-tool-chip">
                      <Shield size={13} />
                      默认
                    </span>
                  </div>
                  <div className="kettu-composer-right-tools">
                    <AgentModelPopover
                      agentRoutes={agentRoutes}
                      agents={agents}
                      magpieModels={magpieModels}
                      onChange={setQuickOwner}
                      onOpenFullConfig={onConfigureAgent}
                      onSelectEffort={onSelectAgentEffort}
                      onSelectModel={onSelectAgentModel}
                      teams={teams}
                      value={quickOwner}
                    />
                    <button
                      aria-label="开始会话"
                      className="session-send"
                      disabled={!canStartQuickSession}
                      onClick={startQuickSession}
                      type="button"
                    >
                      <ArrowUp size={15} />
                    </button>
                  </div>
                </div>
              </div>
              <div className="kettu-home-composer-foot">
                <div className="kettu-foot-left">
                  <span>
                    <Laptop2 size={12} />
                    本机
                  </span>
                  {projects.length > 0 ? (
                    <select
                      aria-label="选择项目目录"
                      onChange={(event) => {
                        if (event.target.value === '__add__') {
                          const dir = window.prompt('输入本地项目文件夹绝对路径：')
                          if (dir?.trim()) onAddProject?.(dir.trim())
                          return
                        }
                        onSelectProject?.(event.target.value)
                      }}
                      style={{
                        background: 'transparent',
                        fontSize: 12,
                        color: 'var(--muted)',
                        cursor: 'pointer',
                      }}
                      value={activeProjectId}
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.branch ? ` · ${p.branch}` : ''}
                        </option>
                      ))}
                      <option value="__add__">+ 添加项目目录…</option>
                    </select>
                  ) : (
                    <button
                      onClick={() => {
                        const dir = window.prompt('输入本地项目文件夹绝对路径：')
                        if (dir?.trim()) onAddProject?.(dir.trim())
                      }}
                      style={{
                        background: 'transparent',
                        color: 'var(--muted)',
                        fontSize: 12,
                        padding: 0,
                      }}
                      type="button"
                    >
                      无项目 · 点击绑定目录
                    </button>
                  )}
                </div>
                <div className="pane-count-switcher" role="group" aria-label="并行会话数">
                  <span>分栏</span>
                  {([1, 2, 3, 4] as const).map((count) => (
                    <button
                      className={paneCount === count ? 'is-active' : ''}
                      key={count}
                      onClick={() => setPaneCount(count)}
                      type="button"
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {recentSessions.length > 0 && (
              <div className="kettu-continue-list">
                <span className="kettu-continue-title">接着上次继续</span>
                {recentSessions.map((item) => {
                  const itemAgent = agents.find((a) => a.id === item.agentId)
                  return (
                    <button
                      className="kettu-continue-row"
                      key={item.id}
                      onClick={() => {
                        setComposingNew(false)
                        if (onOpenSession) {
                          onOpenSession(item.id)
                        } else {
                          focusSession(item.id)
                        }
                      }}
                      type="button"
                    >
                      {item.ownerType === 'team' ? (
                        <UsersRound size={14} />
                      ) : (
                        <MessageSquare size={14} />
                      )}
                      <strong>{item.title}</strong>
                      <small>{itemAgent?.name ?? '本机'}</small>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div
          className="session-track"
          data-panes={Math.min(paneCount, Math.max(1, visibleSessions.length))}
          ref={trackRef}
        >
          {visibleSessions.map((session) => (
            <SessionPane
              agentRoutes={agentRoutes}
              agents={agents}
              magpieModels={magpieModels}
              onConfigureAgent={onConfigureAgent}
              onSelectAgentEffort={onSelectAgentEffort}
              onSelectAgentModel={onSelectAgentModel}
              teams={teams}
              isActive={activeSessionId === session.id}
              key={session.id}
              onFocus={() => setActiveSessionId(session.id)}
              onNotify={onNotify}
              onReassign={(patch) => onReassignSession(session.id, patch)}
              onResolveMessage={onResolveMessage}
              onSendMessage={onSendMessage}
              session={session}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function SessionPane({
  agents,
  teams,
  agentRoutes,
  magpieModels,
  session,
  isActive,
  onFocus,
  onReassign,
  onSendMessage,
  onResolveMessage,
  onNotify,
  onSelectAgentModel,
  onSelectAgentEffort,
  onConfigureAgent,
}: {
  agents: Agent[]
  teams: AgentTeam[]
  agentRoutes: AgentRouteOption[]
  magpieModels: MagpieModel[]
  session: AgentSession
  isActive: boolean
  onFocus: () => void
  onReassign: (patch: {
    ownerType: 'agent' | 'team'
    ownerId: string
    agentId: string
    modelRoute: string
  }) => void
  onSendMessage: (sessionId: string, content: string) => void
  onResolveMessage: (sessionId: string, messageId: string) => void
  onNotify: (title: string, detail?: string) => void
  onSelectAgentModel?: (agentId: string, model: string) => Promise<void>
  onSelectAgentEffort?: (agentId: string, effort: string) => Promise<void>
  onConfigureAgent?: (agentId: string) => void
}) {
  const [draft, setDraft] = useState('')
  const [approved, setApproved] = useState<Record<string, boolean>>({})
  const team =
    session.ownerType === 'team'
      ? teams.find((item) => item.id === session.ownerId)
      : undefined
  const ownerAgent =
    agents.find((item) => item.id === session.agentId) ??
    agents.find((item) => item.id === team?.leadAgentId) ??
    agents[0]
  const isRunning = session.status === 'running'
  const selectableAgentIds = new Set(
    agentRoutes.map((route) => route.agentId),
  )
  const selectableAgents = agents.filter((agent) =>
    selectableAgentIds.has(agent.id),
  )

  function sendMessage() {
    const text = draft.trim()
    if (!text || isRunning) return
    onSendMessage(session.id, text)
    setDraft('')
  }

  return (
    <article
      className={`session-pane ${isActive ? 'is-active' : ''}`}
      id={`session-pane-${session.id}`}
      onClick={onFocus}
      style={{ '--session-accent': session.accent } as React.CSSProperties}
    >
      <div className="session-conversation">
        {session.messages.map((message) => (
          <SessionMessageView
            approved={Boolean(approved[message.id])}
            key={message.id}
            message={message}
            streaming={isRunning && !message.content}
            onApprove={() => {
              setApproved((value) => ({ ...value, [message.id]: true }))
              onNotify('改动已批准', '补丁已保留在当前会话分支中')
            }}
            onResolve={() => onResolveMessage(session.id, message.id)}
            onView={() => onNotify('已打开完整 Diff', '当前为原型体验，未连接真实仓库')}
          />
        ))}
      </div>

      <div className="session-composer-wrap">
        <div className="session-composer">
          <textarea
            aria-label={`向 ${session.title} 追加指令`}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                sendMessage()
              }
            }}
            placeholder="输入消息…"
            rows={2}
            value={draft}
          />
          <div className="session-composer-tools">
            <div className="kettu-composer-left-tools">
              <span className="kettu-tool-chip">
                <Plus size={14} />
              </span>
              <span className="kettu-tool-chip">
                <Shield size={13} />
                默认
              </span>
            </div>
            <div className="kettu-composer-right-tools">
              <AgentModelPopover
                agentRoutes={agentRoutes}
                agents={agents}
                disabled={isRunning}
                magpieModels={magpieModels}
                onChange={(nextVal) => {
                  const [ownerType, ownerId] = nextVal.split(':') as [
                    'agent' | 'team',
                    string,
                  ]
                  const nextTeam = teams.find((item) => item.id === ownerId)
                  const nextAgent = agents.find((item) => item.id === ownerId)
                  const nextRoute = agentRoutes.find(
                    (item) => item.agentId === ownerId,
                  )
                  onReassign({
                    ownerType,
                    ownerId,
                    agentId:
                      ownerType === 'team'
                        ? nextTeam?.leadAgentId ?? ownerAgent.id
                        : nextAgent?.id ?? ownerId,
                    modelRoute:
                      ownerType === 'team'
                        ? 'team/auto'
                        : nextRoute?.modelRoute ?? session.modelRoute,
                  })
                }}
                onOpenFullConfig={onConfigureAgent}
                onSelectEffort={onSelectAgentEffort}
                onSelectModel={onSelectAgentModel}
                teams={teams}
                value={`${session.ownerType}:${session.ownerId}`}
              />
              <button
                aria-label="发送指令"
                className="session-send"
                disabled={!draft.trim() || isRunning}
                onClick={sendMessage}
                type="button"
              >
                <ArrowUp size={15} />
              </button>
            </div>
          </div>
        </div>
        <div className="kettu-pane-status-strip">
          <span>
            <Laptop2 size={11} />
            本机 · Mulsa
          </span>
          <span>
            {ownerAgent?.name ?? 'Agent'} · {ownerAgent?.model || 'Magpie'}
          </span>
        </div>
      </div>
    </article>
  )
}

function SessionMessageView({
  message,
  approved,
  streaming,
  onApprove,
  onResolve,
  onView,
}: {
  message: SessionMessage
  approved: boolean
  streaming: boolean
  onApprove: () => void
  onResolve: () => void
  onView: () => void
}) {
  if (message.kind === 'text') {
    if (message.role === 'user') {
      return (
        <div className="session-message user-message">
          <div>
            <p>{message.content}</p>
            {message.meta && <small>{message.meta}</small>}
          </div>
        </div>
      )
    }
    return (
      <div
        className={`session-message text-message kettu-assistant-message ${message.error ? 'is-error' : ''}`}
      >
        <div>
          <p>
            {message.content ||
              (streaming && (
                <span aria-label="Agent 正在回复" className="typing-dots">
                  <i />
                  <i />
                  <i />
                </span>
              ))}
          </p>
          {message.content && !streaming && (
            <div className="kettu-assistant-meta">
              <button
                aria-label="复制回复"
                className="kettu-copy-btn"
                onClick={() => void navigator.clipboard?.writeText(message.content)}
                title="复制回复"
                type="button"
              >
                <Copy size={12} />
              </button>
              {message.meta && <span>{message.meta}</span>}
            </div>
          )}
        </div>
      </div>
    )
  }

  if (message.kind === 'tool') {
    return (
      <div className="session-tool-card">
        <div className="tool-card-head">
          <span className="tool-icon">
            <SquareTerminal size={14} />
          </span>
          <div>
            <strong>{message.content}</strong>
            <small>{message.meta}</small>
          </div>
          <ChevronDown size={14} />
        </div>
        {message.detail && (
          <pre className="tool-detail">
            {message.detail.split('\n').map((line, index) => (
              <span
                className={
                  line.startsWith('!') || line.startsWith('✓')
                    ? 'tool-status-line'
                    : ''
                }
                key={`${line}-${index}`}
              >
                {line}
              </span>
            ))}
          </pre>
        )}
      </div>
    )
  }

  if (message.kind === 'diff') {
    return (
      <div className={`session-diff-card ${approved ? 'is-approved' : ''}`}>
        <div className="diff-card-head">
          <span className="diff-icon">
            <FileDiff size={15} />
          </span>
          <div>
            <strong>{message.content}</strong>
            <small>{message.meta}</small>
          </div>
          <div className="diff-stats">
            <span>+{message.additions}</span>
            <em>−{message.deletions}</em>
          </div>
        </div>
        <pre className="diff-code">
          {message.detail?.split('\n').map((line, index) => (
            <span key={`${line}-${index}`}>
              <i>{index + 1}</i>
              {line}
            </span>
          ))}
        </pre>
        <div className="diff-card-actions">
          <button className="button button-ghost button-small" onClick={onView} type="button">
            <Code2 size={13} />
            查看完整改动
          </button>
          <button
            className={`button button-small ${approved ? 'button-success' : 'button-dark'}`}
            disabled={approved}
            onClick={onApprove}
            type="button"
          >
            {approved ? (
              <>
                <Check size={13} />
                已批准
              </>
            ) : (
              <>
                <ShieldCheck size={13} />
                批准改动
              </>
            )}
          </button>
        </div>
      </div>
    )
  }

  if (message.kind === 'question') {
    return (
      <div className={`session-question-card ${message.resolved ? 'is-resolved' : ''}`}>
        <div className="question-card-top">
          <span>
            {message.resolved ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          </span>
          <div>
            <small>{message.resolved ? '已确认' : '需要你确认'}</small>
            <p>{message.content}</p>
          </div>
        </div>
        <div className="question-card-foot">
          <span>{message.meta}</span>
          {!message.resolved && (
            <div>
              <button className="button button-ghost button-small" type="button">
                查看上下文
              </button>
              <button
                className="button button-dark button-small"
                onClick={onResolve}
                type="button"
              >
                采用推荐方案
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="session-result-card">
      <span className="result-icon">
        <Rocket size={17} />
      </span>
      <div>
        <strong>{message.content}</strong>
        <small>{message.meta}</small>
      </div>
      <button aria-label="查看结果" className="icon-button" type="button">
        <ChevronRight size={15} />
      </button>
    </div>
  )
}

function WaterWaveBackdrop({ active }: { active: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`water-wave-backdrop ${active ? 'is-active' : ''}`}
    >
      <svg
        className="water-wave-svg wave-back"
        preserveAspectRatio="none"
        viewBox="0 0 1440 220"
      >
        <path
          d="M0,128 C240,68 480,188 720,128 C960,68 1200,188 1440,128 L1440,220 L0,220 Z"
          fill="currentColor"
        />
      </svg>
      <svg
        className="water-wave-svg wave-front"
        preserveAspectRatio="none"
        viewBox="0 0 1440 220"
      >
        <path
          d="M0,152 C280,204 520,96 760,148 C1000,200 1220,104 1440,152 L1440,220 L0,220 Z"
          fill="currentColor"
        />
      </svg>
    </div>
  )
}

function MulsaHubEmblem() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="44"
      viewBox="0 0 48 48"
      width="44"
    >
      <defs>
        <linearGradient id="mulsaGrad" x1="6" x2="42" y1="6" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="55%" stopColor="#4f46e5" />
          <stop offset="100%" stopColor="#06b6d4" />
        </linearGradient>
      </defs>
      {/* Orbital mesh links */}
      <circle cx="24" cy="24" r="16.5" stroke="url(#mulsaGrad)" strokeDasharray="3 3" strokeOpacity="0.45" strokeWidth="1.4" />
      <path d="M24 24L12 14.5M24 24L36.5 14.5M24 24L12.5 34M24 24L36 34" stroke="url(#mulsaGrad)" strokeLinecap="round" strokeOpacity="0.65" strokeWidth="1.6" />
      {/* Orbiting Agent nodes */}
      <circle cx="12" cy="14.5" fill="#3b82f6" r="3.6" />
      <circle cx="36.5" cy="14.5" fill="#6366f1" r="3.6" />
      <circle cx="12.5" cy="34" fill="#0ea5e9" r="3.6" />
      <circle cx="36" cy="34" fill="#10b981" r="3.6" />
      {/* Central Mulsa Core */}
      <circle cx="24" cy="24" fill="url(#mulsaGrad)" r="7.5" />
      <path d="M20.6 26.8V21.2L24 24.4L27.4 21.2V26.8" stroke="#ffffff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  )
}

function BotGlyph() {
  return (
    <svg height="16" viewBox="0 0 20 20" width="16">
      <path
        d="M4 6.5h12v8.2H4zM7 3.8v2.7M13 3.8v2.7M2.3 10.3h1.8M15.9 10.3h1.8M7 10.2h.1M12.9 10.2h.1"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    </svg>
  )
}
