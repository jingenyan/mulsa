import { useEffect, useMemo, useState } from 'react'
import {
  Blocks,
  Bot,
  Boxes,
  CheckCircle2,
  ChevronRight,
  Command,
  FileCheck2,
  FileDiff,
  FolderKanban,
  Inbox,
  LayoutPanelLeft,
  Menu,
  Moon,
  PanelLeftClose,
  Plus,
  Search,
  Sparkles,
  SplitSquareHorizontal,
  Sun,
  UsersRound,
  WandSparkles,
} from 'lucide-react'
import { WorkspaceSidebar } from './components/Shell'
import { ParallelWorkbench } from './components/ParallelWorkbench'
import { TeamWorkbench } from './components/TeamWorkbench'
import { ArtifactsView, InboxView, TeamView } from './components/Views'
import { GatewayView } from './components/GatewayView'
import { PluginsView } from './components/PluginsView'
import { MagpieConfigModal, NewTeamModal } from './components/MagpieConfigModal'
import {
  CommandPalette,
  NewSessionModal,
  NewTaskModal,
  TaskDrawer,
  ToastStack,
  type PaletteAction,
} from './components/Overlays'
import { AvatarStack, SegmentedControl } from './components/ui'
import type {
  Agent,
  AgentRouteOption,
  AgentSession,
  AgentTeam,
  ChatMessage,
  Decision,
  GatewayAgent,
  MagpieInfo,
  MagpieProfile,
  Page,
  Priority,
  SessionMessage,
  Task,
  ToastMessage,
  WorkbenchMode,
} from './types'

const localAgentPalettes = [
  { accent: '#fa5615', softAccent: '#fff0ea' },
  { accent: '#26725a', softAccent: '#eaf4ef' },
  { accent: '#3f6fb5', softAccent: '#eaf2fb' },
  { accent: '#7057b6', softAccent: '#f1edfb' },
]

const SESSION_STORAGE_KEY = 'mulsa.sessions.v1'

function isLegacySyntheticMessage(message: SessionMessage): boolean {
  if (message.kind === 'tool' && message.content === '准备本机运行环境') {
    return true
  }
  if (message.kind === 'text' && message.role === 'assistant') {
    return (
      message.content.includes('已接手这条独立会话') ||
      message.content.startsWith('执行资源已切换为 ')
    )
  }
  return false
}

function loadStoredSessions(): AgentSession[] {
  try {
    const value = window.localStorage.getItem(SESSION_STORAGE_KEY)
    if (!value) return []
    const sessions = JSON.parse(value)
    if (!Array.isArray(sessions)) return []
    return sessions
      .filter(
        (session): session is AgentSession =>
          Boolean(
            session &&
              typeof session.id === 'string' &&
              typeof session.title === 'string' &&
              typeof session.ownerId === 'string',
          ),
      )
      .map((session): AgentSession => {
        const rawMessages: SessionMessage[] = Array.isArray(session.messages)
          ? session.messages
          : []
        const messages = rawMessages.filter(
          (message) =>
            !isLegacySyntheticMessage(message) &&
            !(
              message.kind === 'text' &&
              message.role === 'assistant' &&
              !message.content.trim()
            ),
        )
        return {
          ...session,
          open: session.open !== false,
          status: session.status === 'running' ? 'done' : session.status,
          messages:
            messages.length > 0
              ? messages
              : [
                  {
                    id: `${session.id}-m-user`,
                    kind: 'text',
                    role: 'user',
                    content: session.title,
                  },
                ],
        }
      })
  } catch {
    return []
  }
}

function toUiAgent(agent: GatewayAgent, index: number): Agent {
  const palette = localAgentPalettes[index % localAgentPalettes.length]
  const runnable = Boolean(
    agent.status !== 'offline' &&
      (agent.binary || agent.executionMode === 'magpie-gateway'),
  )
  return {
    id: agent.id,
    name: agent.name,
    role: agent.role || '本机 Agent',
    runtime: agent.runtime,
    kind: agent.kind ?? 'builder',
    presence: agent.status === 'busy' ? 'running' : 'idle',
    accent: agent.accent ?? palette.accent,
    softAccent: agent.softAccent ?? palette.softAccent,
    task: agent.magpie?.model ?? '已在本机发现',
    sessions: 0,
    load: 0,
    responseTime: '—',
    successRate: '—',
    model: agent.magpie?.model ?? undefined,
    effort: agent.magpie?.effort ?? undefined,
    configPath: agent.magpie?.configPath,
    source: agent.source,
    executionMode: agent.executionMode,
    runnable,
    magpie: agent.magpie ?? null,
  }
}

function App() {
  const [page, setPage] = useState<Page>('parallel')
  const [mode, setMode] = useState<WorkbenchMode>('parallel')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [tasks, setTasks] = useState<Task[]>([])
  const [sessions, setSessions] = useState<AgentSession[]>(loadStoredSessions)
  const [gatewayAgents, setGatewayAgents] =
    useState<GatewayAgent[]>([])
  const [magpieInfo, setMagpieInfo] = useState<MagpieInfo | null>(null)
  const [magpieProfiles, setMagpieProfiles] = useState<MagpieProfile[]>([])
  const [magpieTelemetry, setMagpieTelemetry] = useState<{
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
  } | null>(null)
  const [projects, setProjects] = useState<
    Array<{
      id: string
      name: string
      path: string
      isGit?: boolean
      branch?: string
      changedFiles?: number
    }>
  >([])
  const [activeProjectId, setActiveProjectId] = useState('')
  const [leadMessages, setLeadMessages] = useState<ChatMessage[]>([])
  const [decisions] = useState<Decision[]>([])
  const [teams, setTeams] = useState<AgentTeam[]>([])
  const [agentsLoading, setAgentsLoading] = useState(true)
  const [resolvedChoices, setResolvedChoices] = useState<Record<string, string>>({})
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [parallelAgentId, setParallelAgentId] = useState('')
  const [selectedSessionId, setSelectedSessionId] = useState('')
  const [focusSessionTick, setFocusSessionTick] = useState(0)
  const [newSessionTick, setNewSessionTick] = useState(0)
  const [createTaskOpen, setCreateTaskOpen] = useState(false)
  const [createTeamOpen, setCreateTeamOpen] = useState(false)
  const [accessOpen, setAccessOpen] = useState(false)
  const [runtimeAccess, setRuntimeAccess] = useState<{
    localUrl: string
    lanUrls: string[]
    lanEnabled: boolean
    onlineMachines: number
  } | null>(null)
  const [configuringAgentId, setConfiguringAgentId] = useState<string | null>(null)
  const [newSessionForAgent, setNewSessionForAgent] = useState<string | null>(null)
  const [commandOpen, setCommandOpen] = useState(false)
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const selectedTask = tasks.find((task) => task.id === selectedTaskId)
  const configuringGatewayAgent = gatewayAgents.find(
    (item) => item.id === configuringAgentId,
  )
  const pendingCount = decisions.filter(
    (decision) => !resolvedChoices[decision.id],
  ).length
  const agents = useMemo<Agent[]>(
    () => gatewayAgents.map(toUiAgent),
    [gatewayAgents],
  )
  const agentRoutes = useMemo<AgentRouteOption[]>(
    () =>
      gatewayAgents
        .filter(
          (agent) =>
            agent.status !== 'offline' &&
            (Boolean(agent.binary) || agent.executionMode === 'magpie-gateway'),
        )
        .map((agent) => ({
          agentId: agent.id,
          endpoint:
            agent.shared && agent.proxyEnabled
              ? `/g/models-${agent.id}`
              : agent.magpie?.model || null,
          modelRoute: agent.magpie?.model || agent.modelRoute,
          machineId: agent.machineId,
        }))
        .filter((route) =>
          agents.some((agent) => agent.id === route.agentId),
        ),
    [agents, gatewayAgents],
  )
  const openSessions = useMemo(
    () =>
      sessions.filter(
        (session) =>
          session.open !== false &&
          (session.ownerType === 'team' ||
            agents.some((agent) => agent.id === session.agentId)),
      ),
    [agents, sessions],
  )

  useEffect(() => {
    try {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessions))
    } catch {
      // The session list remains usable in memory when local storage is unavailable.
    }
    const timer = window.setTimeout(() => {
      void fetch('/api/sessions', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessions }),
      }).catch(() => undefined)
    }, 500)
    return () => window.clearTimeout(timer)
  }, [sessions])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetch('/api/gateway/state', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
      fetch('/api/magpie/profiles', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
      fetch('/api/teams', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
      fetch('/api/runtime/access', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
      fetch('/api/sessions', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
      fetch('/api/tasks', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
      fetch('/api/projects', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
      fetch('/api/magpie/telemetry', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
    ])
      .then(([state, profilesRes, teamsRes, accessRes, sessionsRes, tasksRes, projectsRes, telemetryRes]) => {
        if (Array.isArray(state?.agents)) setGatewayAgents(state.agents)
        if (state?.magpie) setMagpieInfo(state.magpie)
        if (Array.isArray(profilesRes?.profiles)) {
          setMagpieProfiles(profilesRes.profiles)
        }
        if (Array.isArray(teamsRes?.teams)) {
          setTeams(teamsRes.teams)
        }
        if (accessRes?.localUrl) {
          setRuntimeAccess(accessRes)
        }
        if (Array.isArray(sessionsRes?.sessions) && sessionsRes.sessions.length > 0) {
          setSessions((current) =>
            current.length > 0 ? current : sessionsRes.sessions,
          )
        }
        if (Array.isArray(tasksRes?.tasks)) {
          setTasks(tasksRes.tasks)
        }
        if (Array.isArray(projectsRes?.projects)) {
          setProjects(projectsRes.projects)
          if (projectsRes.projects[0]) {
            setActiveProjectId((cur) => cur || projectsRes.projects[0].id)
          }
        }
        if (telemetryRes) {
          setMagpieTelemetry(telemetryRes)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setAgentsLoading(false)
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (
      agents.length > 0 &&
      !agents.some((agent) => agent.id === parallelAgentId)
    ) {
      setParallelAgentId(agents[0].id)
    }
  }, [agents, parallelAgentId])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandOpen((value) => !value)
      }
      if (
        event.key.toLowerCase() === 'c' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement) &&
        !(event.target instanceof HTMLSelectElement)
      ) {
        setCreateTaskOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function notify(
    title: string,
    detail?: string,
    tone: ToastMessage['tone'] = 'success',
  ) {
    const id = `toast-${Date.now()}-${Math.random()}`
    setToasts((current) => [...current, { id, title, detail, tone }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 4200)
  }

  function navigate(nextPage: Page) {
    setPage(nextPage)
    setSidebarOpen(false)
    if (nextPage === 'workbench') setMode('team')
  }

  function changeMode(nextMode: WorkbenchMode) {
    setMode(nextMode)
    setPage(nextMode === 'parallel' ? 'parallel' : 'workbench')
    if (nextMode === 'parallel' && agents[0]) {
      setParallelAgentId(agents[0].id)
    }
    setSidebarOpen(false)
  }

  function openParallel(agentId?: string) {
    setParallelAgentId(agentId || agents[0]?.id || '')
    setPage('parallel')
    setMode('parallel')
  }

  function openTask(taskId: string) {
    setSelectedTaskId(taskId)
  }

  function resolveDecision(decisionId: string, optionId: string) {
    setResolvedChoices((current) => ({ ...current, [decisionId]: optionId }))
    const decision = decisions.find((item) => item.id === decisionId)
    if (decision) {
      const option = decision.options.find((item) => item.id === optionId)
      notify(
        `已确认：${option?.label ?? '已处理'}`,
        `${decision.source} 已收到决定并继续执行`,
      )
    }
  }

  async function quickUpdateMagpieField(
    agentId: string,
    payload: { action?: string; model?: string; fields?: Record<string, string> },
  ) {
    const gwAgent = gatewayAgents.find((a) => a.id === agentId)
    const targetId = gwAgent?.magpie?.agentId || agentId
    try {
      const res = await fetch(
        `/api/magpie/agents/${encodeURIComponent(targetId)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        },
      )
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        throw new Error(data?.message || 'Magpie 写入失败')
      }
      if (Array.isArray(data.agents)) setGatewayAgents(data.agents)
      if (data.magpie) setMagpieInfo(data.magpie)
    } catch (error) {
      notify(
        '切换失败',
        error instanceof Error ? error.message : String(error),
        'warning',
      )
    }
  }

  async function refreshMagpie() {
    try {
      const [refreshRes, profilesRes] = await Promise.all([
        fetch('/api/magpie/refresh', { method: 'POST' }).then((r) => r.json()),
        fetch('/api/magpie/profiles').then((r) => r.json()).catch(() => null),
      ])
      if (Array.isArray(refreshRes?.agents)) setGatewayAgents(refreshRes.agents)
      if (refreshRes?.magpie) setMagpieInfo(refreshRes.magpie)
      if (Array.isArray(profilesRes?.profiles)) {
        setMagpieProfiles(profilesRes.profiles)
      }
      notify('已同步本机 Magpie 配置')
    } catch {
      notify('同步 Magpie 失败', '请确认本地网关正在运行', 'warning')
    }
  }

  async function saveMagpieProfile(name: string) {
    try {
      const res = await fetch('/api/magpie/profiles', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) throw new Error(data?.message || '保存失败')
      if (Array.isArray(data.profiles)) setMagpieProfiles(data.profiles)
      notify('Magpie 配置方案已保存', name)
    } catch (error) {
      notify(
        '保存方案失败',
        error instanceof Error ? error.message : String(error),
        'warning',
      )
    }
  }

  async function useMagpieProfile(name: string) {
    try {
      const res = await fetch(
        `/api/magpie/profiles/${encodeURIComponent(name)}/use`,
        { method: 'POST' },
      )
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) throw new Error(data?.message || '切换失败')
      if (Array.isArray(data.agents)) setGatewayAgents(data.agents)
      if (data.magpie) setMagpieInfo(data.magpie)
      if (Array.isArray(data.profiles)) setMagpieProfiles(data.profiles)
      notify('已应用 Magpie 配置方案', name)
    } catch (error) {
      notify(
        '应用方案失败',
        error instanceof Error ? error.message : String(error),
        'warning',
      )
    }
  }

  async function deleteMagpieProfile(name: string) {
    try {
      const res = await fetch(
        `/api/magpie/profiles/${encodeURIComponent(name)}`,
        { method: 'DELETE' },
      )
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) throw new Error(data?.message || '删除失败')
      if (Array.isArray(data.profiles)) setMagpieProfiles(data.profiles)
      notify('已删除 Magpie 配置方案', name)
    } catch (error) {
      notify(
        '删除方案失败',
        error instanceof Error ? error.message : String(error),
        'warning',
      )
    }
  }

  async function createTeam(input: {
    name: string
    description: string
    leadAgentId: string
    agentIds: string[]
  }) {
    const res = await fetch('/api/teams', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.team) {
      notify('创建团队失败', data?.message || '请检查团队信息', 'warning')
      return
    }
    if (Array.isArray(data.teams)) setTeams(data.teams)
    notify('智能体团队已创建', `${data.team.name} · ${data.team.agentIds.length} 名成员`)
  }

  async function deleteTeam(teamId: string) {
    const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}`, {
      method: 'DELETE',
    })
    const data = await res.json().catch(() => null)
    if (res.ok && Array.isArray(data?.teams)) {
      setTeams(data.teams)
      notify('团队已删除')
    }
  }

  async function sendLeadMessage(text: string) {
    const primaryAgent = agents.find((a) => a.runnable) ?? agents[0]
    const now = new Date()
    const time = now.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    const userMessage: ChatMessage = {
      id: `m-user-${Date.now()}`,
      role: 'user',
      content: text,
      time,
    }
    const replyId = `m-agent-${Date.now() + 1}`
    setLeadMessages((current) => [
      ...current,
      userMessage,
      { id: replyId, role: 'assistant', content: '', time },
    ])
    if (!primaryAgent?.runnable) {
      setLeadMessages((current) =>
        current.map((m) =>
          m.id === replyId
            ? { ...m, content: '当前没有可执行的本机 Agent，请先在「本机 Agent」配置 Magpie 模型。' }
            : m,
        ),
      )
      return
    }
    try {
      const response = await fetch('/api/sessions/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agentId: primaryAgent.id, prompt: text }),
      })
      if (!response.ok || !response.body) {
        const err = await response.json().catch(() => null)
        throw new Error(err?.message || '请求失败')
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let pendingBuf = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        pendingBuf += decoder.decode(value, { stream: true })
        const lines = pendingBuf.split('\n')
        pendingBuf = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.trim()) continue
          try {
            const ev = JSON.parse(line)
            if (ev.type === 'delta' && ev.text) {
              setLeadMessages((current) =>
                current.map((m) =>
                  m.id === replyId ? { ...m, content: `${m.content}${ev.text}` } : m,
                ),
              )
            }
            if (ev.type === 'error') {
              setLeadMessages((current) =>
                current.map((m) =>
                  m.id === replyId ? { ...m, content: ev.message || '执行失败' } : m,
                ),
              )
            }
          } catch {
            // ignore malformed chunks
          }
        }
      }
    } catch (error) {
      setLeadMessages((current) =>
        current.map((m) =>
          m.id === replyId
            ? {
                ...m,
                content: error instanceof Error ? error.message : '执行失败',
              }
            : m,
        ),
      )
    }
  }

  async function addProject(dirPath: string) {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: dirPath }),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.project) {
      notify('添加项目目录失败', data?.message || '请确认路径存在', 'warning')
      return
    }
    if (Array.isArray(data.projects)) setProjects(data.projects)
    setActiveProjectId(data.project.id)
    notify('已绑定本地项目目录', data.project.path)
  }

  function createTask(input: {
    title: string
    description: string
    assigneeId: string
    priority: Priority
  }) {
    const nextNumber =
      Math.max(140, ...tasks.map((task) => Number(task.id.split('-')[1]) || 140)) + 1
    const newTask: Task = {
      id: `MUL-${nextNumber}`,
      title: input.title,
      description: input.description,
      status: 'todo',
      priority: input.priority,
      assigneeId: input.assigneeId,
      labels: ['新任务'],
      progress: 0,
      updatedAt: '刚刚',
      acceptance: [
        { label: '明确并记录期望结果', done: false },
        { label: '完成实现并补充验证', done: false },
        { label: '由负责人验收并同步产物', done: false },
      ],
      sessionIds: [],
      comments: 0,
    }
    setTasks((current) => [newTask, ...current])
    void fetch('/api/tasks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(newTask),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.tasks)) setTasks(data.tasks)
      })
      .catch(() => undefined)
    setCreateTaskOpen(false)
    setPage('workbench')
    setMode('team')
    setSelectedTaskId(newTask.id)
    notify('任务已创建并指派', `${newTask.id} · ${input.title}`)
  }

  function updateTask(taskId: string, patch: Partial<Task>) {
    setTasks((current) =>
      current.map((task) =>
        task.id === taskId
          ? { ...task, ...patch, updatedAt: '刚刚' }
          : task,
      ),
    )
    void fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => undefined)
    if (patch.status) {
      const label = {
        todo: '待处理',
        'in-progress': '进行中',
        review: '待验收',
        done: '已完成',
      }[patch.status]
      notify('任务状态已更新', `${taskId} → ${label}`)
    }
  }

  function addComment(taskId: string, comment: string) {
    setTasks((current) =>
      current.map((task) =>
        task.id === taskId
          ? { ...task, comments: task.comments + 1, updatedAt: '刚刚' }
          : task,
      ),
    )
    notify('评论已发布', `${taskId} 的负责人会收到新的上下文`)
  }

  function buildTurnPrompt(
    previousMessages: SessionMessage[],
    prompt: string,
  ) {
    const history = previousMessages
      .filter(
        (message) =>
          message.kind === 'text' &&
          !message.error &&
          message.content.trim(),
      )
      .map(
        (message) =>
          `${message.role === 'user' ? '用户' : 'Agent'}：${message.content.trim()}`,
      )
    if (history.length === 0) return prompt
    return [
      '你正在接手 Mulsa 中一段已有会话。请结合以下历史继续处理用户的最新消息，不要复述这段说明。',
      '<conversation_history>',
      history.join('\n\n'),
      '</conversation_history>',
      '<current_user_message>',
      prompt,
      '</current_user_message>',
    ].join('\n\n')
  }

  async function executeSessionTurn(input: {
    sessionId: string
    agentId: string
    prompt: string
    runtimeSessionId?: string
    systemPrompt?: string
    meta?: string
  }): Promise<string> {
    const messageId = `m-agent-${Date.now()}-${Math.random()}`
    const placeholder: SessionMessage = {
      id: messageId,
      kind: 'text',
      role: 'assistant',
      content: '',
      meta: input.meta,
    }
    setSessions((current) =>
      current.map((session) =>
        session.id === input.sessionId
          ? {
              ...session,
              status: 'running',
              updatedAt: '刚刚',
              messages: [...session.messages, placeholder],
            }
          : session,
      ),
    )

    let collected = ''
    try {
      const activeProject = projects.find((p) => p.id === activeProjectId)
      const response = await fetch('/api/sessions/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          agentId: input.agentId,
          prompt: input.prompt,
          cwd: activeProject?.path || undefined,
          runtimeSessionId: input.runtimeSessionId || undefined,
          systemPrompt: input.systemPrompt || undefined,
        }),
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.message || '无法启动这个 Agent')
      }
      if (!response.body) throw new Error('浏览器不支持读取流式回复')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let pending = ''
      let failed = false
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        pending += decoder.decode(value, { stream: true })
        const lines = pending.split('\n')
        pending = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.trim()) continue
          let event
          try {
            event = JSON.parse(line)
          } catch {
            continue
          }
          if (event.type === 'delta' && typeof event.text === 'string') {
            collected += event.text
            setSessions((current) =>
              current.map((session) =>
                session.id === input.sessionId
                  ? {
                      ...session,
                      messages: session.messages.map((message) =>
                        message.id === messageId
                          ? {
                              ...message,
                              content: `${message.content}${event.text}`,
                            }
                          : message,
                      ),
                    }
                  : session,
              ),
            )
          }
          if (
            event.type === 'runtime_session' &&
            typeof event.sessionId === 'string' &&
            event.sessionId
          ) {
            setSessions((current) =>
              current.map((session) =>
                session.id === input.sessionId
                  ? {
                      ...session,
                      runtimeSessionId: event.sessionId,
                      runtimeAgentId: input.agentId,
                    }
                  : session,
              ),
            )
          }
          if (event.type === 'error') {
            failed = true
            setSessions((current) =>
              current.map((session) =>
                session.id === input.sessionId
                  ? {
                      ...session,
                      messages: session.messages.map((message) =>
                        message.id === messageId
                          ? {
                              ...message,
                              content:
                                event.message || 'Agent 本轮执行失败',
                              error: true,
                            }
                          : message,
                      ),
                    }
                  : session,
              ),
            )
          }
        }
      }
      if (failed) return collected
    } catch (error) {
      setSessions((current) =>
        current.map((session) =>
          session.id === input.sessionId
            ? {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId
                    ? {
                        ...message,
                        content:
                          error instanceof Error
                            ? error.message
                            : 'Agent 本轮执行失败',
                        error: true,
                      }
                    : message,
                ),
              }
            : session,
        ),
      )
    } finally {
      setSessions((current) =>
        current.map((session) =>
          session.id === input.sessionId
            ? {
                ...session,
                status: 'done',
                updatedAt: '刚刚',
                messages: session.messages.map((message) =>
                  message.id === messageId && !message.content
                    ? {
                        ...message,
                        content: 'Agent 没有返回文本。',
                        error: true,
                      }
                    : message,
                ),
              }
            : session,
        ),
      )
    }
    return collected
  }

  async function executeTeamTurn(input: {
    sessionId: string
    team: AgentTeam
    prompt: string
  }) {
    const memberAgents = input.team.agentIds
      .map((id) => agents.find((a) => a.id === id))
      .filter((a): a is Agent => Boolean(a && a.runnable))
    if (memberAgents.length === 0) {
      notify('团队成员均不可执行', '请先为团队成员配置 Magpie 模型', 'warning')
      return
    }
    const lead =
      memberAgents.find((a) => a.id === input.team.leadAgentId) ??
      memberAgents[0]
    const helpers = memberAgents.filter((a) => a.id !== lead.id)
    const notes: string[] = []
    for (const helper of helpers) {
      const out = await executeSessionTurn({
        sessionId: input.sessionId,
        agentId: helper.id,
        prompt: input.prompt,
        meta: `${input.team.name} · 成员 ${helper.name}`,
        systemPrompt: `你是团队「${input.team.name}」的成员 ${helper.name}。团队分工：${input.team.description}。请围绕用户目标给出你的专业分析与可执行建议，简洁聚焦。`,
      })
      if (out.trim()) notes.push(`【${helper.name}】\n${out.trim()}`)
    }
    const leadPrompt =
      notes.length > 0
        ? `用户需求：\n${input.prompt}\n\n团队成员已给出以下意见：\n${notes.join('\n\n')}\n\n请你作为团队「${input.team.name}」的主理 Agent (${lead.name}) 综合上述意见，输出最终完整答复与下一步行动。`
        : input.prompt
    await executeSessionTurn({
      sessionId: input.sessionId,
      agentId: lead.id,
      prompt: leadPrompt,
      meta: `${input.team.name} · 主理 ${lead.name}`,
      systemPrompt: `你是团队「${input.team.name}」的主理 Agent (${lead.name})。团队分工：${input.team.description}。请统筹给出清晰结论。`,
    })
  }

  function createSession(input: {
    ownerType: 'agent' | 'team'
    ownerId: string
    modelRoute: string
    title: string
    brief: string
  }) {
    const id = `session-${Date.now()}`
    const team =
      input.ownerType === 'team'
        ? teams.find((item) => item.id === input.ownerId)
        : undefined
    const agentId =
      input.ownerType === 'team'
        ? team?.leadAgentId ?? ''
        : input.ownerId
    const agent = agents.find((item) => item.id === agentId)
    if (!agent && !team) {
      notify('无法创建会话', '没有找到可用的本机 Agent 或团队', 'warning')
      return
    }
    const ownerName = team ? team.name : agent!.name
    const accent = team ? team.accent : agent!.accent
    const route = agentRoutes.find((item) => item.agentId === agentId)
    const modelRoute =
      input.ownerType === 'team'
        ? 'team/auto'
        : route?.modelRoute ?? input.modelRoute
    const newSession: AgentSession = {
      id,
      agentId,
      ownerType: input.ownerType,
      ownerId: input.ownerId,
      modelRoute,
      open: true,
      taskId: '',
      title: input.title,
      status: 'done',
      stage: '',
      progress: 0,
      updatedAt: '刚刚',
      accent,
      branch: `session/${input.title
        .toLowerCase()
        .replace(/\s+/g, '-')
        .slice(0, 18)}`,
      messages: [
        {
          id: `${id}-m-user`,
          kind: 'text',
          role: 'user',
          content: input.brief,
        },
      ],
    }
    setSessions((current) => [...current, newSession])
    setNewSessionForAgent(null)
    setParallelAgentId(agentId)
    setSelectedSessionId(id)
    setFocusSessionTick((v) => v + 1)
    setPage('parallel')
    setMode('parallel')
    if (team) {
      void executeTeamTurn({
        sessionId: id,
        team,
        prompt: input.brief,
      })
    } else if (agent?.runnable) {
      void executeSessionTurn({
        sessionId: id,
        agentId: agent.id,
        prompt: input.brief,
      })
    }
  }

  function createQuickSession(input: {
    ownerType: 'agent' | 'team'
    ownerId: string
    modelRoute: string
    brief: string
  }) {
    createSession({ ...input, title: input.brief })
  }

  function reassignSession(
    sessionId: string,
    patch: {
      ownerType: 'agent' | 'team'
      ownerId: string
      agentId: string
      modelRoute: string
    },
  ) {
    const agent = agents.find((item) => item.id === patch.agentId)
    const team =
      patch.ownerType === 'team'
        ? teams.find((item) => item.id === patch.ownerId)
        : undefined
    if (!agent && !team) return
    const ownerName = team ? team.name : agent!.name
    const accent = team ? team.accent : agent!.accent
    const route = agent
      ? agentRoutes.find((item) => item.agentId === agent.id)
      : undefined
    const modelRoute =
      patch.ownerType === 'team'
        ? 'team/auto'
        : route?.modelRoute ?? patch.modelRoute
    setSessions((current) =>
      current.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              ...patch,
              modelRoute,
              accent,
              updatedAt: '刚刚',
            }
          : session,
      ),
    )
  }

  function sendSessionMessage(sessionId: string, content: string) {
    const text = content.trim()
    if (!text) return
    const session = sessions.find((item) => item.id === sessionId)
    if (!session || session.status === 'running') return
    const agent = agents.find((item) => item.id === session.agentId)
    const canResume =
      Boolean(session.runtimeSessionId) &&
      session.runtimeAgentId === agent?.id
    const runtimePrompt = canResume
      ? text
      : buildTurnPrompt(session.messages, text)
    const userMessage: SessionMessage = {
      id: `m-user-${Date.now()}`,
      kind: 'text',
      role: 'user',
      content: text,
    }
    setSessions((current) =>
      current.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              updatedAt: '刚刚',
              messages: [...session.messages, userMessage],
            }
          : session,
      ),
    )
    const team =
      session.ownerType === 'team'
        ? teams.find((item) => item.id === session.ownerId)
        : undefined
    if (team) {
      void executeTeamTurn({
        sessionId,
        team,
        prompt: buildTurnPrompt(session.messages, text),
      })
      return
    }
    if (!agent?.runnable) {
      setSessions((current) =>
        current.map((item) =>
          item.id === sessionId
            ? {
                ...item,
                status: 'done',
                messages: [
                  ...item.messages,
                  {
                    id: `m-agent-error-${Date.now()}`,
                    kind: 'text',
                    role: 'assistant',
                    content: '这个 Agent 当前没有可执行的本机 CLI。',
                    error: true,
                  },
                ],
              }
            : item,
        ),
      )
      return
    }
    void executeSessionTurn({
      sessionId,
      agentId: agent.id,
      prompt: runtimePrompt,
      runtimeSessionId: canResume ? session.runtimeSessionId : undefined,
    })
  }

  function closeSession(sessionId: string) {
    const session = sessions.find((item) => item.id === sessionId)
    if (!session) return
    setSessions((current) =>
      current.map((item) =>
        item.id === sessionId ? { ...item, open: false } : item,
      ),
    )
  }

  function togglePinSession(sessionId: string) {
    setSessions((current) =>
      current.map((item) =>
        item.id === sessionId ? { ...item, pinned: !item.pinned } : item,
      ),
    )
  }

  function deleteSession(sessionId: string) {
    setSessions((current) => current.filter((item) => item.id !== sessionId))
  }

  function resolveSessionMessage(sessionId: string, messageId: string) {
    setSessions((current) =>
      current.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              status: 'running',
              stage: '已采用推荐方案，继续执行',
              updatedAt: '刚刚',
              messages: session.messages.map((message) =>
                message.id === messageId
                  ? { ...message, resolved: true, meta: '已采用推荐方案，继续执行' }
                  : message,
              ),
            }
          : session,
      ),
    )
    notify('方案已确认', 'Agent 已恢复运行，不需要重复描述上下文')
  }

  function openSession(agentId: string, sessionId: string) {
    const session = sessions.find((item) => item.id === sessionId)
    if (!session) return
    if (
      session.ownerType === 'agent' &&
      !agents.some((agent) => agent.id === session.agentId)
    ) {
      notify(
        '无法打开历史会话',
        `${session.agentId} 当前未被本机识别`,
        'warning',
      )
      return
    }
    setSessions((current) =>
      current.map((item) =>
        item.id === sessionId ? { ...item, open: true } : item,
      ),
    )
    setParallelAgentId(agentId)
    setSelectedSessionId(sessionId)
    setFocusSessionTick((v) => v + 1)
    setPage('parallel')
    setMode('parallel')
    setSelectedTaskId(null)
    window.setTimeout(() => {
      document.getElementById(`session-pane-${sessionId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'start',
      })
    }, 100)
  }

  const paletteActions: PaletteAction[] = useMemo(
    () => [
      {
        id: 'go-workbench',
        label: '回到团队工作台',
        detail: '查看协作会话与共享执行面',
        group: '前往',
        icon: <LayoutPanelLeft size={16} />,
        shortcut: 'G W',
        run: () => changeMode('team'),
      },
      {
        id: 'go-parallel',
        label: '打开并行会话',
        detail: '为已发现的本机 Agent 创建独立 Session',
        group: '前往',
        icon: <SplitSquareHorizontal size={16} />,
        shortcut: 'G P',
        run: () => openParallel(),
      },
      {
        id: 'go-inbox',
        label: '打开收件箱',
        detail: `${pendingCount} 项需要你拍板`,
        group: '前往',
        icon: <Inbox size={16} />,
        shortcut: 'G I',
        run: () => navigate('inbox'),
      },
      {
        id: 'go-team',
        label: '查看智能体团队',
        detail: '成员状态、会话负载与交付记录',
        group: '前往',
        icon: <UsersRound size={16} />,
        run: () => navigate('team'),
      },
      {
        id: 'go-gateway',
        label: '打开跨机网关',
        detail: '共享 API、可见 Agent 与出站反向隧道',
        group: '前往',
        icon: <PanelLeftClose size={16} />,
        run: () => navigate('gateway'),
      },
      {
        id: 'go-plugins',
        label: '打开插件',
        detail: '安装 MCP、Skill、Workflow、Channel 与 Provider',
        group: '前往',
        icon: <Blocks size={16} />,
        run: () => navigate('plugins'),
      },
      {
        id: 'new-task',
        label: '新建任务并交给 Agent',
        detail: '写清结果，由负责人继续拆解',
        group: '创建',
        icon: <Plus size={16} />,
        shortcut: 'C',
        run: () => setCreateTaskOpen(true),
      },
      {
        id: 'new-session',
        label: '新建并行会话',
        detail: '从已发现的本机 Agent 开始',
        group: '创建',
        icon: <Sparkles size={16} />,
        shortcut: 'N',
        run: () => setNewSessionForAgent(agents[0]?.id || parallelAgentId),
      },
      ...tasks.slice(0, 3).map(
        (task): PaletteAction => ({
          id: `open-${task.id}`,
          label: `${task.id} · ${task.title}`,
          detail: `打开任务详情 · ${task.progress}% 完成`,
          group: '最近任务',
          icon: <FileCheck2 size={16} />,
          run: () => openTask(task.id),
        }),
      ),
      {
        id: 'theme',
        label: theme === 'light' ? '切换到深色模式' : '切换到浅色模式',
        detail: '改变整个工作区的外观',
        group: '偏好',
        icon: theme === 'light' ? <Moon size={16} /> : <Sun size={16} />,
        run: () => setTheme((value) => (value === 'light' ? 'dark' : 'light')),
      },
    ],
    [agents, parallelAgentId, pendingCount, tasks, theme],
  )

  return (
    <div className="app-stage">
      <div className="app-frame">
        <WorkspaceSidebar
          activeSessionId={selectedSessionId || openSessions[openSessions.length - 1]?.id}
          agents={agents}
          inboxCount={pendingCount}
          lanEnabled={Boolean(runtimeAccess?.lanEnabled)}
          mode={mode}
          onClose={() => setSidebarOpen(false)}
          onCommand={() => setCommandOpen(true)}
          onDeleteSession={deleteSession}
          onModeChange={changeMode}
          onNavigate={navigate}
          onTogglePinSession={togglePinSession}
          onNewSession={() => {
            setPage('parallel')
            setMode('parallel')
            setNewSessionTick((v) => v + 1)
            setSidebarOpen(false)
          }}
          onOpenAccess={() => setAccessOpen(true)}
          onOpenCreateTeam={() => setCreateTeamOpen(true)}
          onOpenSession={(sessionId) => {
            const session = sessions.find((item) => item.id === sessionId)
            if (session) openSession(session.agentId, session.id)
          }}
          onToggleTheme={() =>
            setTheme((value) => (value === 'light' ? 'dark' : 'light'))
          }
          open={sidebarOpen}
          page={page}
          sessions={sessions}
          teams={teams}
          theme={theme}
        />

        <main className="app-main">
          {page !== 'parallel' && (
            <Topbar
              lanEnabled={Boolean(runtimeAccess?.lanEnabled)}
              onCommand={() => setCommandOpen(true)}
              onMenu={() => setSidebarOpen(true)}
              onOpenAccess={() => setAccessOpen(true)}
              onToggleTheme={() =>
                setTheme((value) => (value === 'light' ? 'dark' : 'light'))
              }
              theme={theme}
            />
          )}
          <div className="main-content">
            {page === 'inbox' && (
              <StandardHeader
                action={
                  <button
                    className="button button-ghost"
                    onClick={() => navigate('workbench')}
                    type="button"
                  >
                    <LayoutPanelLeft size={14} />
                    返回项目
                  </button>
                }
                description="这里不放每一步日志，只聚合会改变任务方向、成本、权限或上线状态的判断。"
                eyebrow="HUMAN IN THE LOOP"
                title="需要你拍板的事"
              />
            )}
            {page === 'artifacts' && (
              <StandardHeader
                action={
                  <button className="button button-ghost" type="button">
                    <Search size={14} />
                    查找产物
                  </button>
                }
                description="交付物不埋在聊天记录里：每个文件、PR 与预览都回链到任务、负责人和最新上下文。"
                eyebrow="SHARED ARTIFACTS"
                title="项目共享的交付物"
              />
            )}
            {page === 'gateway' && (
              <StandardHeader
                action={
                  <button className="button button-ghost" type="button">
                    <PanelLeftClose size={14} />
                    查看连接文档
                  </button>
                }
                description="共享目录决定谁能看见 Agent；“可反代”开关则从同一个网关自动派生对应的模型 API。"
                eyebrow="CROSS-MACHINE GATEWAY"
                title="共享 Agent，不共享整台机器"
              />
            )}

            {page === 'workbench' && (
              <div className="page-fill">
                <TeamWorkbench
                  agents={agents}
                  artifacts={[]}
                  messages={leadMessages}
                  onOpenArtifact={() => navigate('artifacts')}
                  onOpenParallel={openParallel}
                  onCreateTask={() => setCreateTaskOpen(true)}
                  onInterject={(taskId) => {
                    if (taskId) openTask(taskId)
                    notify('已定位到当前运行', '可在任务详情中补充指令', 'default')
                  }}
                  onOpenTask={openTask}
                  onResolveDecision={resolveDecision}
                  onSendMessage={sendLeadMessage}
                  resolvedChoices={resolvedChoices}
                  sessions={sessions}
                  tasks={tasks}
                />
              </div>
            )}

            {page === 'parallel' && (
              <div className="page-fill parallel-page-fill">
                <ParallelWorkbench
                  activeProjectId={activeProjectId}
                  agentRoutes={agentRoutes}
                  agents={agents}
                  agentsLoading={agentsLoading}
                  allSessions={sessions}
                  focusSignal={focusSessionTick}
                  focusedSessionId={selectedSessionId}
                  magpieModels={magpieInfo?.models ?? []}
                  newSessionSignal={newSessionTick}
                  onAddProject={(dir) => void addProject(dir)}
                  onAddSession={() => setNewSessionTick((v) => v + 1)}
                  onCloseSession={closeSession}
                  onConfigureAgent={(agentId) => setConfiguringAgentId(agentId)}
                  onCreateQuickSession={createQuickSession}
                  onNotify={(title, detail) => notify(title, detail)}
                  onOpenMenu={() => setSidebarOpen(true)}
                  onOpenSession={(sessionId) => {
                    const s = sessions.find((item) => item.id === sessionId)
                    if (s) openSession(s.agentId, s.id)
                  }}
                  onReassignSession={reassignSession}
                  onResolveMessage={resolveSessionMessage}
                  onSelectAgentEffort={(agentId, effort) =>
                    quickUpdateMagpieField(agentId, { fields: { effort } })
                  }
                  onSelectAgentModel={(agentId, model) =>
                    quickUpdateMagpieField(agentId, { model })
                  }
                  onSelectProject={setActiveProjectId}
                  onSelectSession={(sessionId) => setSelectedSessionId(sessionId)}
                  onSendMessage={sendSessionMessage}
                  projects={projects}
                  sessions={openSessions}
                  teams={teams}
                />
              </div>
            )}

            {page === 'inbox' && (
              <InboxView
                agents={agents}
                decisions={decisions}
                onOpenTask={openTask}
                onResolveDecision={resolveDecision}
                resolvedChoices={resolvedChoices}
                tasks={tasks}
              />
            )}

            {page === 'team' && (
              <TeamView
                agents={agents}
                magpieModels={magpieInfo?.models ?? []}
                magpieProfiles={magpieProfiles}
                magpieTelemetry={magpieTelemetry}
                onConfigureAgent={(agentId) => setConfiguringAgentId(agentId)}
                onDeleteMagpieProfile={(name) => void deleteMagpieProfile(name)}
                onDeleteTeam={(teamId) => void deleteTeam(teamId)}
                onNewSession={(agentId) => {
                  setParallelAgentId(agentId ?? agents[0]?.id ?? '')
                  setPage('parallel')
                  setMode('parallel')
                  setNewSessionTick((v) => v + 1)
                }}
                onOpenCreateTeam={() => setCreateTeamOpen(true)}
                onOpenParallel={openParallel}
                onQuickUpdateMagpie={quickUpdateMagpieField}
                onRefreshMagpie={() => void refreshMagpie()}
                onSaveMagpieProfile={(name) => void saveMagpieProfile(name)}
                onStartTeamSession={(teamId) => {
                  const picked = teams.find((t) => t.id === teamId)
                  if (!picked) return
                  setPage('parallel')
                  setMode('parallel')
                  setNewSessionTick((v) => v + 1)
                }}
                onUseMagpieProfile={(name) => void useMagpieProfile(name)}
                sessions={sessions}
                tasks={tasks}
                teams={teams}
              />
            )}

            {page === 'artifacts' && (
              <ArtifactsView
                agents={agents}
                artifacts={[]}
                onNotify={(title, detail) => notify(title, detail)}
                onOpenTask={openTask}
              />
            )}
            {page === 'gateway' && (
              <GatewayView
                agents={agents}
                onAgentsChange={setGatewayAgents}
                onConfigureAgent={(agentId) => setConfiguringAgentId(agentId)}
                onNotify={(title, detail, tone) => notify(title, detail, tone)}
              />
            )}
            {page === 'plugins' && (
              <div className="page-fill">
                <PluginsView
                  onNotify={(title, detail, tone) =>
                    notify(title, detail, tone)
                  }
                />
              </div>
            )}
          </div>
        </main>
      </div>

      {selectedTask && (
        <TaskDrawer
          agents={agents}
          onAddComment={addComment}
          onClose={() => setSelectedTaskId(null)}
          onDispatchSession={(task) => {
            createSession({
              ownerType: 'agent',
              ownerId: task.assigneeId,
              modelRoute:
                agentRoutes.find((r) => r.agentId === task.assigneeId)
                  ?.modelRoute ?? '',
              title: task.title,
              brief: `${task.id}: ${task.description}`,
            })
            updateTask(task.id, { status: 'in-progress' })
            setSelectedTaskId(null)
          }}
          onInterject={(taskId) => {
            notify('当前运行可插话', '已打开任务上下文，指令不会打断 Agent')
          }}
          onOpenSession={openSession}
          onUpdateTask={updateTask}
          sessions={sessions}
          task={selectedTask}
        />
      )}
      {configuringGatewayAgent && (
        <MagpieConfigModal
          agent={configuringGatewayAgent}
          magpie={magpieInfo}
          onClose={() => setConfiguringAgentId(null)}
          onNotify={(title, detail, tone) => notify(title, detail, tone)}
          onUpdated={({ agents: nextAgents, magpie: nextMagpie }) => {
            if (Array.isArray(nextAgents)) setGatewayAgents(nextAgents)
            if (nextMagpie) setMagpieInfo(nextMagpie)
          }}
        />
      )}
      {createTeamOpen && (
        <NewTeamModal
          agents={agents}
          onClose={() => setCreateTeamOpen(false)}
          onCreate={createTeam}
        />
      )}
      {accessOpen && (
        <div className="modal-layer">
          <button
            aria-label="关闭"
            className="modal-scrim"
            onClick={() => setAccessOpen(false)}
            type="button"
          />
          <div className="modal-card new-task-modal">
            <header className="modal-header">
              <div>
                <span className="eyebrow">KETTU LOCAL + WEB ACCESS</span>
                <h2>本机与局域网网页版入口</h2>
                <p>
                  同一套 Mulsa 守护进程同时提供本机工作台与局域网 Web 访问，手机、平板或其他电脑打开下方地址即可直接协作。
                </p>
              </div>
              <button
                aria-label="关闭"
                className="icon-button"
                onClick={() => setAccessOpen(false)}
                type="button"
              >
                ×
              </button>
            </header>
            <div className="modal-body">
              <div className="session-route-summary">
                <span>
                  <small>本机入口</small>
                  <strong>{runtimeAccess?.localUrl || 'http://127.0.0.1:8787'}</strong>
                </span>
              </div>
              {(runtimeAccess?.lanUrls ?? []).map((url) => (
                <div className="session-route-summary" key={url}>
                  <span>
                    <small>局域网网页版</small>
                    <strong>{url}</strong>
                  </span>
                </div>
              ))}
              <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                当前状态：
                {runtimeAccess?.lanEnabled
                  ? '已开启局域网网页访问 · 0.0.0.0'
                  : '仅本机监听，运行 npm run start:lan 即可开放局域网访问'}
              </p>
            </div>
            <footer className="modal-footer">
              <span>已在线设备：{runtimeAccess?.onlineMachines ?? 0} 台</span>
              <button
                className="button button-dark"
                onClick={() => setAccessOpen(false)}
                type="button"
              >
                知道了
              </button>
            </footer>
          </div>
        </div>
      )}
      {createTaskOpen && (
        <NewTaskModal
          agents={agents}
          onClose={() => setCreateTaskOpen(false)}
          onCreate={createTask}
        />
      )}
      {newSessionForAgent && (
        <NewSessionModal
          agentRoutes={agentRoutes}
          agents={agents}
          defaultAgentId={newSessionForAgent}
          onClose={() => setNewSessionForAgent(null)}
          onCreate={createSession}
          teams={teams}
        />
      )}
      {commandOpen && (
        <CommandPalette
          actions={paletteActions}
          onClose={() => setCommandOpen(false)}
        />
      )}
      <ToastStack
        onDismiss={(id) =>
          setToasts((current) => current.filter((toast) => toast.id !== id))
        }
        toasts={toasts}
      />
    </div>
  )
}

function Topbar({
  onMenu,
  onCommand,
  theme,
  onToggleTheme,
  lanEnabled,
  onOpenAccess,
}: {
  onMenu: () => void
  onCommand: () => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  lanEnabled: boolean
  onOpenAccess: () => void
}) {
  return (
    <header className="topbar">
      <button aria-label="打开侧栏" className="mobile-menu" onClick={onMenu} type="button">
        <Menu size={18} />
      </button>
      <span className="topbar-spacer" />
      <div className="topbar-right">
        <button
          className="sync-state"
          onClick={onOpenAccess}
          style={{ background: 'transparent' }}
          title="查看本机与局域网网页版入口"
          type="button"
        >
          <i />
          {lanEnabled ? '本机 + 网页版' : '本机模式'}
        </button>
        <button className="topbar-search" onClick={onCommand} type="button">
          <Search size={15} />
          <span>搜索或执行命令</span>
          <kbd>
            <Command size={10} />K
          </kbd>
        </button>
        <button
          aria-label={theme === 'light' ? '切换深色主题' : '切换浅色主题'}
          className="topbar-icon-button"
          onClick={onToggleTheme}
          title={theme === 'light' ? '切换深色模式' : '切换浅色模式'}
          type="button"
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
        <button aria-label="收件箱" className="topbar-icon-button" type="button">
          <Inbox size={17} />
        </button>
        <span className="topbar-divider" />
        <span className="topbar-user">
          <span>M</span>
          <small>本机</small>
        </span>
      </div>
    </header>
  )
}

function StandardHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <section className="standard-header">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && <div className="standard-header-action">{action}</div>}
    </section>
  )
}

export default App
