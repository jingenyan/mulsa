import { useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowUp,
  AtSign,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Clock3,
  Code2,
  FileText,
  GitBranch,
  LockKeyhole,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  SendHorizontal,
  Sparkles,
  TerminalSquare,
  UsersRound,
  WandSparkles,
  X,
  Zap,
} from 'lucide-react'
import type {
  Agent,
  AgentSession,
  Artifact,
  ChatMessage,
  Decision,
  Task,
  TaskStatus,
} from '../types'
import {
  AgentAvatar,
  AvatarStack,
  PresencePill,
  PriorityMark,
  ProgressRing,
  StatusPill,
  statusMeta,
} from './ui'

interface TeamWorkbenchProps {
  agents: Agent[]
  tasks: Task[]
  sessions: AgentSession[]
  artifacts: Artifact[]
  messages: ChatMessage[]
  resolvedChoices: Record<string, string>
  onOpenTask: (taskId: string) => void
  onResolveDecision: (decisionId: string, optionId: string) => void
  onSendMessage: (text: string) => void
  onCreateTask: () => void
  onOpenParallel: (agentId?: string) => void
  onInterject: (taskId?: string) => void
  onOpenArtifact: (artifactId: string) => void
}

type ExecutionTab = 'tasks' | 'team' | 'artifacts'

const taskGroups: TaskStatus[] = ['in-progress', 'todo', 'review', 'done']

export function TeamWorkbench({
  agents,
  tasks,
  sessions,
  artifacts,
  messages,
  resolvedChoices,
  onOpenTask,
  onResolveDecision,
  onSendMessage,
  onCreateTask,
  onOpenParallel,
  onInterject,
  onOpenArtifact,
}: TeamWorkbenchProps) {
  const [executionTab, setExecutionTab] = useState<ExecutionTab>('tasks')
  const [taskQuery, setTaskQuery] = useState('')
  const activeTasks = tasks.filter((task) => task.status !== 'done')
  const completed = tasks.filter((task) => task.status === 'done')
  const runningSessions = sessions.filter(
    (session) => session.status === 'running',
  ).length
  const progress = Math.round(
    tasks.reduce((total, task) => total + task.progress, 0) / Math.max(tasks.length, 1),
  )

  if (agents.length === 0) {
    return (
      <div className="workspace-empty">
        <span>
          <UsersRound size={24} />
        </span>
        <h2>还没有本机 Agent</h2>
        <p>安装 Codex、Claude Code、Gemini CLI 或 OpenCode 等 CLI 后重启网关。</p>
      </div>
    )
  }

  if (tasks.length === 0 && sessions.length === 0 && messages.length === 0) {
    return (
      <div className="workspace-empty">
        <span>
          <Sparkles size={24} />
        </span>
        <h2>协作空间为空</h2>
        <p>可以从插件页安装 Workflow 或 Skill，也可以新建第一条任务。</p>
        <button className="button button-dark" onClick={onCreateTask} type="button">
          <Plus size={14} />
          新建任务
        </button>
      </div>
    )
  }

  return (
    <div className="team-workbench">
      <section className="project-pulse" aria-label="项目概览">
        <div className="pulse-primary">
          <ProgressRing size={48} stroke={4.5} value={progress} />
          <div>
            <span className="eyebrow">CURRENT WORK</span>
            <strong>{activeTasks.length} 项工作正在推进</strong>
            <p>
              {runningSessions} 条会话运行中，平均完成度 {progress}%。
            </p>
          </div>
        </div>
        <div className="pulse-stats">
          <button className="pulse-stat" onClick={() => onOpenParallel('forge')} type="button">
            <span className="pulse-stat-icon live">
              <Radio size={15} />
            </span>
            <span>
              <strong>2</strong>
              <small>正在执行</small>
            </span>
          </button>
          <button className="pulse-stat" onClick={() => onOpenTask('EXP-143')} type="button">
            <span className="pulse-stat-icon review">
              <CheckCircle2 size={15} />
            </span>
            <span>
              <strong>2</strong>
              <small>等待验收</small>
            </span>
          </button>
          <button className="pulse-stat" onClick={() => onOpenTask('EXP-141')} type="button">
            <span className="pulse-stat-icon done">
              <CircleDashed size={15} />
            </span>
            <span>
              <strong>{completed.length}</strong>
              <small>今日完成</small>
            </span>
          </button>
        </div>
      </section>

      <div className="team-workbench-grid">
        <LeadConversation
          agents={agents}
          messages={messages}
          resolvedChoices={resolvedChoices}
          sessions={sessions}
          tasks={tasks}
          onInterject={onInterject}
          onOpenTask={onOpenTask}
          onResolveDecision={onResolveDecision}
          onSendMessage={onSendMessage}
        />

        <section className="execution-pane">
          <header className="pane-header execution-header">
            <div>
              <div className="pane-title-line">
                <span className="pane-icon">
                  <Zap size={15} />
                </span>
                <h2>共享执行面</h2>
                <span className="collab-badge">
                  <UsersRound size={11} />
                  全队可见
                </span>
              </div>
              <p>任务、智能体和产物，不再散落在各自的标签页</p>
            </div>
            <div className="pane-actions">
              <button className="icon-button" title="刷新" type="button">
                <RefreshCw size={15} />
              </button>
              <button
                className="button button-small button-dark"
                onClick={onCreateTask}
                type="button"
              >
                <Plus size={14} />
                新任务
              </button>
            </div>
          </header>

          <div className="execution-tabs">
            <button
              className={executionTab === 'tasks' ? 'is-active' : ''}
              onClick={() => setExecutionTab('tasks')}
              type="button"
            >
              任务
              <span>{activeTasks.length}</span>
            </button>
            <button
              className={executionTab === 'team' ? 'is-active' : ''}
              onClick={() => setExecutionTab('team')}
              type="button"
            >
              团队
              <span>{agents.length}</span>
            </button>
            <button
              className={executionTab === 'artifacts' ? 'is-active' : ''}
              onClick={() => setExecutionTab('artifacts')}
              type="button"
            >
              产物
              <span>{artifacts.length}</span>
            </button>
            <div className="execution-tab-tools">
              {executionTab === 'tasks' && (
                <label className="inline-search">
                  <Search size={13} />
                  <input
                    aria-label="搜索任务"
                    onChange={(event) => setTaskQuery(event.target.value)}
                    placeholder="筛选任务"
                    value={taskQuery}
                  />
                  {taskQuery && (
                    <button
                      aria-label="清除搜索"
                      onClick={() => setTaskQuery('')}
                      type="button"
                    >
                      <X size={12} />
                    </button>
                  )}
                </label>
              )}
            </div>
          </div>

          <div className="execution-content">
            {executionTab === 'tasks' && (
              <TaskBoard
                agents={agents}
                query={taskQuery}
                tasks={tasks}
                onOpenTask={onOpenTask}
              />
            )}
            {executionTab === 'team' && (
              <TeamMiniBoard
                agents={agents}
                sessions={sessions}
                onOpenParallel={onOpenParallel}
              />
            )}
            {executionTab === 'artifacts' && (
              <ArtifactMiniBoard artifacts={artifacts} onOpenArtifact={onOpenArtifact} />
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

function LeadConversation({
  agents,
  messages,
  resolvedChoices,
  sessions,
  tasks,
  onInterject,
  onOpenTask,
  onResolveDecision,
  onSendMessage,
}: {
  agents: Agent[]
  messages: ChatMessage[]
  resolvedChoices: Record<string, string>
  sessions: AgentSession[]
  tasks: Task[]
  onInterject: (taskId?: string) => void
  onOpenTask: (taskId: string) => void
  onResolveDecision: (decisionId: string, optionId: string) => void
  onSendMessage: (text: string) => void
}) {
  const [draft, setDraft] = useState('')
  const [showMention, setShowMention] = useState(false)
  const threadRef = useRef<HTMLDivElement>(null)
  const primaryAgent = agents[0]
  const runningSessions = sessions.filter((session) => session.status === 'running')

  function submit() {
    const value = draft.trim()
    if (!value) return
    onSendMessage(value)
    setDraft('')
    setShowMention(false)
    window.setTimeout(() => {
      threadRef.current?.scrollTo({
        behavior: 'smooth',
        top: threadRef.current.scrollHeight,
      })
    }, 50)
  }

  return (
    <section className="lead-pane">
      <header className="pane-header lead-header">
        <div className="lead-identity">
          <AgentAvatar agent={primaryAgent} size="md" showStatus />
          <div>
            <div className="pane-title-line">
              <h2>{primaryAgent.name}</h2>
              <span className="lead-role">本机 Agent</span>
            </div>
            <span className="lead-presence">
              <i />
              已就绪 · {primaryAgent.runtime}
            </span>
          </div>
        </div>
        <div className="lead-header-actions">
          <span className="private-chip" title="只有你能看到这段对话">
            <LockKeyhole size={11} />
            仅你可见
          </span>
          <button aria-label="更多" className="icon-button" type="button">
            <MoreHorizontal size={17} />
          </button>
        </div>
      </header>

      <div className="conversation-thread" ref={threadRef}>
        <div className="thread-date">
          <span>今天</span>
        </div>
        {messages.map((message) => {
          const linkedTasks = tasks.filter((task) =>
            message.taskIds?.includes(task.id),
          )
          return (
            <ChatEntry
              decision={null}
              key={message.id}
              linkedTasks={linkedTasks}
              message={message}
              resolvedOption={undefined}
              onOpenTask={onOpenTask}
              onResolveDecision={onResolveDecision}
            />
          )
        })}
        <div className="agent-is-thinking">
          <AgentAvatar agent={primaryAgent} size="xs" />
          <span>{primaryAgent.name} 会继续这条会话，不需要重复同步上下文</span>
        </div>
      </div>

      <div className="composer-zone">
        {tasks[0] && (
        <div className="running-strip">
          <span className="running-stack">
            {agents.slice(1, 4).map((agent) => (
              <AgentAvatar agent={agent} key={agent.id} size="xs" showStatus />
            ))}
          </span>
          <span className="running-copy">
            <strong>{runningSessions.length} 条会话正在运行</strong>
            <small>{primaryAgent.name} · {tasks[0].title}</small>
          </span>
          <button className="strip-action" onClick={() => onOpenTask(tasks[0].id)} type="button">
            查看
            <ChevronRight size={13} />
          </button>
          <button className="strip-action" onClick={() => onInterject(tasks[0].id)} type="button">
            <MessageCircle size={13} />
            插话
          </button>
        </div>
        )}

        <div className="composer">
          <textarea
            aria-label={`给 ${primaryAgent.name} 发消息`}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                submit()
              }
            }}
            placeholder={`告诉 ${primaryAgent.name} 接下来要完成什么…`}
            rows={2}
            value={draft}
          />
          {showMention && (
            <div className="mention-menu">
              <span>提醒队友加入上下文</span>
              {agents.map((agent) => (
                <button
                  key={agent.id}
                  onClick={() => {
                    setDraft((value) => `${value}${value ? ' ' : ''}@${agent.name} `)
                    setShowMention(false)
                  }}
                  type="button"
                >
                  <AgentAvatar agent={agent} size="xs" />
                  <span>
                    <strong>{agent.name}</strong>
                    <small>{agent.role}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="composer-toolbar">
            <div>
              <button aria-label="添加附件" className="composer-icon" type="button">
                <Paperclip size={16} />
              </button>
              <button
                aria-label="提及智能体"
                className={`composer-icon ${showMention ? 'is-active' : ''}`}
                onClick={() => setShowMention((value) => !value)}
                type="button"
              >
                <AtSign size={16} />
              </button>
              <button className="composer-mode" type="button">
                <Sparkles size={13} />
                交给 {primaryAgent.name}
              </button>
            </div>
            <button
              aria-label="发送"
              className="send-button"
              disabled={!draft.trim()}
              onClick={submit}
              type="button"
            >
              <ArrowUp size={17} strokeWidth={2.2} />
            </button>
          </div>
        </div>
        <p className="composer-hint">
          <span>
            <kbd>Enter</kbd> 发送 · <kbd>Shift Enter</kbd> 换行
          </span>
          <span>Agent 只能访问当前项目授权的仓库与工具</span>
        </p>
      </div>
    </section>
  )
}

function ChatEntry({
  message,
  linkedTasks,
  decision,
  resolvedOption,
  onOpenTask,
  onResolveDecision,
}: {
  message: ChatMessage
  linkedTasks: Task[]
  decision: Decision | null
  resolvedOption?: string
  onOpenTask: (taskId: string) => void
  onResolveDecision: (decisionId: string, optionId: string) => void
}) {
  if (message.role === 'user') {
    return (
      <div className="chat-entry user-entry">
        <div className="user-bubble">{message.content}</div>
        <span className="chat-time">{message.time}</span>
      </div>
    )
  }

  return (
    <div className="chat-entry assistant-entry">
      <div className="assistant-content">
        <p>{message.content}</p>
        {linkedTasks.length > 0 && (
          <div className="linked-task-list">
            {linkedTasks.map((task, index) => {
              const status = statusMeta[task.status]
              return (
                <button
                  className="linked-task"
                  key={task.id}
                  onClick={() => onOpenTask(task.id)}
                  type="button"
                >
                  <span className="linked-task-index">{index + 1}</span>
                  <span className={`linked-task-state ${status.className}`}>
                    <i />
                  </span>
                  <span className="linked-task-id">{task.id}</span>
                  <span className="linked-task-title">{task.title}</span>
                  <ChevronRight size={14} />
                </button>
              )
            })}
            <div className="linked-task-summary">
              <span>
                <GitBranch size={12} /> 3 个任务已关联项目
              </span>
              <span>可随时打开查看执行记录</span>
            </div>
          </div>
        )}
        {decision && (
          <div className={`inline-decision ${resolvedOption ? 'is-resolved' : ''}`}>
            <div className="decision-question">
              <span>
                {resolvedOption ? <Check size={14} /> : <CircleDashed size={14} />}
              </span>
              <div>
                <strong>{decision.title}</strong>
                <p>{decision.context}</p>
              </div>
            </div>
            <div className="decision-options">
              {decision.options.map((option) => (
                <button
                  className={`${option.recommended ? 'is-recommended' : ''} ${
                    resolvedOption === option.id ? 'is-selected' : ''
                  }`}
                  disabled={Boolean(resolvedOption)}
                  key={option.id}
                  onClick={() => onResolveDecision(decision.id, option.id)}
                  type="button"
                >
                  <span className="option-radio">
                    {resolvedOption === option.id && <Check size={11} />}
                  </span>
                  <span>
                    <strong>{option.label}</strong>
                    <small>{option.description}</small>
                  </span>
                  {option.recommended && <em>推荐</em>}
                </button>
              ))}
            </div>
            {resolvedOption && (
              <div className="decision-resolved-copy">
                <CheckCircle2 size={13} />
                已确认，决定已同步给所有相关 Agent
              </div>
            )}
          </div>
        )}
        {message.attachment && (
          <button className="message-attachment" type="button">
            <span>
              <FileText size={15} />
            </span>
            <span>
              <strong>{message.attachment}</strong>
              <small>打开共享执行面即可继续跟进</small>
            </span>
            <ChevronRight size={14} />
          </button>
        )}
        <span className="chat-time">
          {message.time}
        </span>
      </div>
    </div>
  )
}

function TaskBoard({
  tasks,
  agents,
  query,
  onOpenTask,
}: {
  tasks: Task[]
  agents: Agent[]
  query: string
  onOpenTask: (taskId: string) => void
}) {
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return tasks
    return tasks.filter(
      (task) =>
        task.title.toLowerCase().includes(normalized) ||
        task.id.toLowerCase().includes(normalized) ||
        task.labels.some((label) => label.toLowerCase().includes(normalized)),
    )
  }, [query, tasks])

  return (
    <div className="task-board">
      {taskGroups.map((status) => {
        const groupTasks = filtered.filter((task) => task.status === status)
        const meta = statusMeta[status]
        return (
          <section className={`task-group group-${status}`} key={status}>
            <header className="task-group-header">
              <span className={`group-icon ${meta.className}`}>
                <i />
              </span>
              <strong>{meta.label}</strong>
              <span className="group-count">{groupTasks.length}</span>
              {status === 'in-progress' && <span className="group-live">LIVE</span>}
              <button aria-label={`在${meta.label}中新建任务`} type="button">
                <Plus size={14} />
              </button>
            </header>
            <div className="task-group-stack">
              {groupTasks.map((task) => (
                <TaskCard
                  agent={agents.find((item) => item.id === task.assigneeId)}
                  key={task.id}
                  task={task}
                  onOpen={() => onOpenTask(task.id)}
                />
              ))}
              {groupTasks.length === 0 && (
                <div className="empty-group">没有符合条件的任务</div>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export function TaskCard({
  task,
  agent,
  onOpen,
  compact = false,
}: {
  task: Task
  agent?: Agent
  onOpen: () => void
  compact?: boolean
}) {
  return (
    <button
      className={`task-card ${compact ? 'is-compact' : ''}`}
      onClick={onOpen}
      type="button"
    >
      <div className="task-card-top">
        <span className="task-id">{task.id}</span>
        <PriorityMark priority={task.priority} />
        {agent && <AgentAvatar agent={agent} size="xs" showStatus />}
      </div>
      <h3>{task.title}</h3>
      <div className="task-labels">
        {task.labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      {task.status === 'in-progress' && (
        <div className="task-progress">
          <div className="task-progress-track">
            <span style={{ width: `${task.progress}%` }} />
          </div>
          <small>{task.progress}%</small>
        </div>
      )}
      <div className="task-card-footer">
        <span>
          <Clock3 size={11} />
          {task.updatedAt}
        </span>
        <span>
          <MessageCircle size={11} />
          {task.comments}
        </span>
        {task.sessionIds.length > 0 && (
          <span className="task-session-count">
            <TerminalSquare size={11} />
            {task.sessionIds.length}
          </span>
        )}
      </div>
    </button>
  )
}

function TeamMiniBoard({
  agents,
  sessions,
  onOpenParallel,
}: {
  agents: Agent[]
  sessions: AgentSession[]
  onOpenParallel: (agentId?: string) => void
}) {
  return (
    <div className="team-mini-board">
      {agents.map((agent) => {
        const agentSessions = sessions.filter((session) => session.agentId === agent.id)
        return (
          <button
            className="team-mini-card"
            key={agent.id}
            onClick={() => onOpenParallel(agent.id)}
            type="button"
          >
            <div className="team-mini-head">
              <AgentAvatar agent={agent} size="md" showStatus />
              <div>
                <strong>{agent.name}</strong>
                <small>{agent.role}</small>
              </div>
              <PresencePill agent={agent} />
            </div>
            <p>{agent.task}</p>
            <div className="team-mini-footer">
              <span>{agent.runtime}</span>
              <span>
                {agentSessions.length || agent.sessions} 个会话
                <ChevronRight size={13} />
              </span>
            </div>
          </button>
        )
      })}
    </div>
  )
}

function ArtifactMiniBoard({
  artifacts,
  onOpenArtifact,
}: {
  artifacts: Artifact[]
  onOpenArtifact: (artifactId: string) => void
}) {
  const icons = {
    preview: Code2,
    document: FileText,
    'pull-request': GitBranch,
    report: CheckCircle2,
  }
  return (
    <div className="artifact-mini-list">
      {artifacts.map((artifact) => {
        const Icon = icons[artifact.type]
        return (
          <button
            className="artifact-mini-card"
            key={artifact.id}
            onClick={() => onOpenArtifact(artifact.id)}
            type="button"
          >
            <span
              className="artifact-mini-icon"
              style={{ background: `${artifact.accent}18`, color: artifact.accent }}
            >
              <Icon size={18} />
            </span>
            <span>
              <strong>{artifact.title}</strong>
              <small>
                {artifact.source} · {artifact.meta}
              </small>
            </span>
            <span className="artifact-time">{artifact.updatedAt}</span>
            <ChevronRight size={15} />
          </button>
        )
      })}
    </div>
  )
}
