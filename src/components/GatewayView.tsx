import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowDownUp,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clipboard,
  Cloud,
  Code2,
  Copy,
  Cpu,
  DatabaseZap,
  Eye,
  EyeOff,
  Fingerprint,
  Globe2,
  KeyRound,
  Laptop2,
  Layers3,
  Link2,
  LockKeyhole,
  MoreHorizontal,
  Network,
  Plus,
  Radio,
  RefreshCw,
  Route,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react'
import type {
  Agent,
  AgentVisibility,
  GatewayAgent,
  GatewayMachine,
  MagpieInfo,
  SharedApiRoute,
  ToastMessage,
} from '../types'
import { AgentAvatar, PresencePill } from './ui'

interface GatewayViewProps {
  agents: Agent[]
  onAgentsChange?: (agents: GatewayAgent[]) => void
  onConfigureAgent?: (agentId: string) => void
  onNotify: (
    title: string,
    detail?: string,
    tone?: ToastMessage['tone'],
  ) => void
}

export function GatewayView({
  agents,
  onAgentsChange,
  onConfigureAgent,
  onNotify,
}: GatewayViewProps) {
  const [machines, setMachines] = useState<GatewayMachine[]>([])
  const [gatewayAgents, setGatewayAgents] = useState<GatewayAgent[]>([])
  const [routes, setRoutes] = useState<SharedApiRoute[]>([])
  const [magpie, setMagpie] = useState<MagpieInfo | null>(null)
  const [createRouteOpen, setCreateRouteOpen] = useState(false)
  const [connectDeviceOpen, setConnectDeviceOpen] = useState(false)
  const [inviteInfo, setInviteInfo] = useState<{
    relayUrl: string
    localRelayUrl: string
    lanIps: string[]
    windowsCommand?: string
    unixCommand?: string
    joinCommand: string
  } | null>(null)
  const [inviteOs, setInviteOs] = useState<'windows' | 'unix'>('windows')
  const [liveConnected, setLiveConnected] = useState(false)

  async function openConnectDevice() {
    setConnectDeviceOpen(true)
    try {
      const res = await fetch('/api/gateway/invite')
      if (res.ok) {
        setInviteInfo(await res.json())
      }
    } catch {
      // keep fallback state
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/gateway/state', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((state) => {
        if (!state) return
        if (state.machines) setMachines(state.machines)
        if (state.agents) setGatewayAgents(state.agents)
        if (state.routes) setRoutes(state.routes)
        if (state.magpie) setMagpie(state.magpie)
        setLiveConnected(true)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  useEffect(() => {
    onAgentsChange?.(gatewayAgents)
  }, [gatewayAgents, onAgentsChange])

  async function refreshGatewayState() {
    try {
      const response = await fetch('/api/magpie/refresh', { method: 'POST' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json()
      if (data.machines) setMachines(data.machines)
      if (data.agents) setGatewayAgents(data.agents)
      if (data.magpie) setMagpie(data.magpie)
      onNotify('已同步本机 Magpie 与设备状态')
    } catch {
      onNotify('同步失败', '请确认本地网关正在运行', 'warning')
    }
  }
  const onlineMachines = machines.filter((machine) => machine.status === 'online')
  const requestsToday = routes.reduce(
    (total, route) => total + route.requestsToday,
    0,
  )
  const primaryMachine = machines[0]
  const primaryMagpieEndpoint =
    magpie?.address ?? primaryMachine?.magpieEndpoint ?? '127.0.0.1:3425'
  const magpieEndpoint = magpie?.endpoint ?? 'http://127.0.0.1:3425/v1'
  const magpieProtocols =
    magpie?.protocols?.length
      ? magpie.protocols
      : ['OpenAI Chat', 'OpenAI Responses', 'Anthropic Messages', 'Gemini']

  function toggleRoute(routeId: string) {
    const route = routes.find((item) => item.id === routeId)
    if (!route) return
    const active = !route.active
    setRoutes((current) =>
      current.map((item) => (item.id === routeId ? { ...item, active } : item)),
    )
    void fetch(`/api/gateway/routes/${routeId}`, {
      body: JSON.stringify({ active }),
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
    }).catch(() => undefined)
    onNotify(
      active ? '共享 API 已启用' : '共享 API 已暂停',
      `${route.name} · /g/${route.slug}`,
    )
  }

  function setVisibility(agentId: string, visibility: AgentVisibility) {
    setGatewayAgents((current) =>
      current.map((agent) =>
        agent.id === agentId ? { ...agent, visibility } : agent,
      ),
    )
    void fetch(`/api/gateway/agents/${agentId}`, {
      body: JSON.stringify({ visibility }),
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
    }).catch(() => undefined)
    const visibilityLabel = {
      team: '团队可见',
      members: '指定成员',
      private: '仅自己',
    }[visibility]
    onNotify('Agent 可见范围已更新', `${agentId} → ${visibilityLabel}`)
  }

  function createDerivedRoute(agent: GatewayAgent): SharedApiRoute {
    return {
      id: `agent-proxy-${agent.id}`,
      slug: `models-${agent.id}`,
      name: `${agent.name} · 模型 API`,
      machineId: agent.machineId,
      service: 'magpie',
      upstream: magpieEndpoint,
      protocols: magpieProtocols,
      allowedAgentIds: [agent.id],
      active: true,
      requestsToday: 0,
      errorRate: 0,
      latencyMs: machines.find((machine) => machine.id === agent.machineId)?.latencyMs ?? 0,
      keyPreview: `msk_agent_••••_${Math.random().toString(36).slice(2, 6)}`,
      rateLimit: '120 req/min',
      authRequired: true,
      autoGenerated: true,
      sourceAgentId: agent.id,
      modelRoute: agent.modelRoute,
    }
  }

  function toggleShared(agentId: string) {
    const agent = gatewayAgents.find((item) => item.id === agentId)
    if (!agent) return
    const shared = !agent.shared
    const proxyEnabled = shared ? agent.proxyEnabled : false
    setGatewayAgents((current) =>
      current.map((item) =>
        item.id === agentId ? { ...item, shared, proxyEnabled } : item,
      ),
    )
    if (!shared) {
      setRoutes((current) =>
        current.filter((route) => route.sourceAgentId !== agentId),
      )
    }
    void fetch(`/api/gateway/agents/${agentId}`, {
      body: JSON.stringify({ shared }),
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
    }).catch(() => undefined)
    onNotify(
      shared ? 'Agent 已加入共享目录' : 'Agent 已停止共享',
      shared
        ? `${agent.name} 可按权限被团队发现`
        : `${agent.name} 已从共享目录与反代入口移除`,
    )
  }

  function toggleProxy(agentId: string) {
    const agent = gatewayAgents.find((item) => item.id === agentId)
    if (!agent) return
    const proxyEnabled = !agent.proxyEnabled
    const shared = proxyEnabled ? true : agent.shared
    setGatewayAgents((current) =>
      current.map((item) =>
        item.id === agentId
          ? { ...item, shared, proxyEnabled }
          : item,
      ),
    )
    setRoutes((current) => {
      const withoutCurrent = current.filter(
        (route) => route.sourceAgentId !== agentId,
      )
      return proxyEnabled
        ? [createDerivedRoute({ ...agent, shared: true, proxyEnabled: true }), ...withoutCurrent]
        : withoutCurrent
    })
    void fetch(`/api/gateway/agents/${agentId}`, {
      body: JSON.stringify({ proxyEnabled }),
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
    }).catch(() => undefined)
    onNotify(
      proxyEnabled ? '统一模型 API 已自动派生' : 'Agent 反代已关闭',
      proxyEnabled
        ? `/g/models-${agent.id} → ${agent.modelRoute}`
        : `${agent.name} 不再接受网关反向代理`,
    )
  }

  async function copyEndpoint(route: SharedApiRoute) {
    const endpoint = `${window.location.origin}/g/${route.slug}`
    try {
      await navigator.clipboard.writeText(endpoint)
      onNotify('共享地址已复制', endpoint)
    } catch {
      onNotify('共享地址', endpoint, 'default')
    }
  }

  function createRoute(input: {
    name: string
    machineId: string
    protocols: string[]
    allowedAgentIds: string[]
    rateLimit: string
  }) {
    const slugBase = `shared-${routes.length + 1}`
    const machine = machines.find((item) => item.id === input.machineId)
    const route: SharedApiRoute = {
      id: `route-${Date.now()}`,
      slug: slugBase,
      name: input.name,
      machineId: input.machineId,
      service: 'magpie',
      upstream: magpieEndpoint,
      protocols: input.protocols,
      allowedAgentIds: input.allowedAgentIds,
      active: true,
      requestsToday: 0,
      errorRate: 0,
      latencyMs: machine?.latencyMs ?? 0,
      keyPreview: `msk_live_••••_${Math.random().toString(36).slice(2, 6)}`,
      rateLimit: input.rateLimit,
      authRequired: true,
    }
    setRoutes((current) => [route, ...current])
    setCreateRouteOpen(false)
    void fetch('/api/gateway/routes', {
      body: JSON.stringify(route),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    }).catch(() => undefined)
    onNotify('跨机共享 API 已创建', `/g/${route.slug} → ${machine?.name ?? input.machineId}`)
  }

  return (
    <div className="gateway-view">
      <div className="gateway-topline">
        <div className="gateway-live-state">
          <span className={`live-indicator ${liveConnected ? 'is-live' : ''}`}>
            <Radio size={13} />
          </span>
          <span>
            <strong>{liveConnected ? '已连接控制面网关' : '尚未连接本地网关'}</strong>
            <small>
              {liveConnected
                ? '状态来自本地 Mulsa Gateway'
                : '启动 npm run gateway 后将自动连接真实 Relay'}
            </small>
          </span>
        </div>
        <div className="gateway-topline-stats">
          <span>
            <strong>{onlineMachines.length}</strong> 台设备在线
          </span>
          <span>
            <strong>{gatewayAgents.filter((agent) => agent.status !== 'offline').length}</strong>{' '}
            个 Agent 在线
          </span>
          <span>
            <strong>{gatewayAgents.filter((agent) => agent.proxyEnabled).length}</strong>{' '}
            个可反代
          </span>
          <span>
            <strong>{requestsToday.toLocaleString()}</strong> 次代理请求
          </span>
          <span>
            <strong>{routes.filter((route) => route.active).length}</strong> 条启用路由
          </span>
        </div>
      </div>

      <div className="gateway-hero-grid">
        <section className="gateway-flow-card">
          <header className="gateway-card-header">
            <div>
              <span className="eyebrow">ZERO-INBOUND RELAY</span>
              <h2>从任意客户端，到任意一台机器</h2>
              <p>
                设备主动建立出站隧道；共享入口只负责鉴权和转发，不为每台电脑暴露公网端口。
              </p>
            </div>
            <button className="button button-ghost button-small" type="button">
              <Settings2 size={13} />
              隧道策略
            </button>
          </header>

          <div className="gateway-flow">
            <div className="flow-node client-node">
              <span className="flow-node-icon blue">
                <Globe2 size={20} />
              </span>
              <div>
                <small>ANYWHERE</small>
                <strong>远程客户端</strong>
                <span>Codex · Claude Code · CI · Webhook</span>
              </div>
              <div className="flow-client-icons">
                <span>CX</span>
                <span>CC</span>
                <span>CI</span>
              </div>
            </div>

            <FlowLink label="HTTPS · Auth" />

            <div className="flow-node hub-node">
              <span className="flow-hub-glow" />
              <span className="flow-node-icon coral">
                <Network size={21} />
              </span>
              <div>
                <small>CONTROL PLANE</small>
                <strong>Mulsa Gateway</strong>
                <span>127.0.0.1:8787</span>
              </div>
              <div className="flow-tags">
                <em>API Key</em>
                <em>Policy</em>
                <em>Quota</em>
              </div>
            </div>

            <FlowLink
              label={
                primaryMachine?.latencyMs
                  ? `${primaryMachine.latencyMs} ms · WSS`
                  : 'WSS · 等待 Connector'
              }
              secure
            />

            <div className="flow-node device-node">
              <span className="flow-node-icon green">
                <Laptop2 size={20} />
              </span>
              <div>
                <small>REVERSE TUNNEL</small>
                <strong>{primaryMachine?.name ?? '等待 Connector'}</strong>
                <span>
                  {primaryMachine?.status === 'online'
                    ? 'mulsa-connector · 出站连接'
                    : '尚未建立出站隧道'}
                </span>
              </div>
              <div className="flow-device-arrow">
                <ArrowRight size={13} />
              </div>
              <div className="flow-local-target">
                <span className="magpie-glyph">M</span>
                <span>
                  <strong>Magpie</strong>
                  <small>{primaryMagpieEndpoint}</small>
                </span>
                <i />
              </div>
            </div>
          </div>

          <div className="flow-legend">
            <span>
              <i className="legend-dot coral" />
              公网入口
            </span>
            <span>
              <i className="legend-dot green" />
              出站加密隧道
            </span>
            <span>
              <i className="legend-dot amber" />
              本机 Magpie 网关
            </span>
            <span className="flow-latency">
              <Activity size={12} />
              {primaryMachine?.latencyMs
                ? `当前隧道 ${primaryMachine.latencyMs} ms`
                : '等待隧道数据'}
            </span>
          </div>
        </section>

        <aside className="magpie-bridge-card">
          <header>
            <span className="magpie-logo">
              <span>M</span>
            </span>
            <div>
              <span className="eyebrow">LOCAL UPSTREAM</span>
              <h2>Magpie Bridge</h2>
            </div>
            <span className="bridge-state">
              <i />
              {magpie?.gatewayOnline
                ? 'Magpie 在线'
                : magpie?.installed
                  ? 'Magpie 未启动'
                  : '未检测到 Magpie'}
            </span>
          </header>
          <p>
            Mulsa 不复制供应商密钥。设备上的 Magpie 继续管理账号池、路由组、配额与插件，Mulsa
            只安全地暴露选定的模型能力。
          </p>
          <div className="bridge-endpoint">
            <span>
              <TerminalSquare size={14} />
              本机上游
            </span>
            <code>{primaryMagpieEndpoint}</code>
            <button
              aria-label="复制 Magpie 地址"
              onClick={() =>
                onNotify('已复制本机 Magpie 地址', primaryMagpieEndpoint)
              }
              type="button"
            >
              <Copy size={13} />
            </button>
          </div>
          <div className="magpie-live-grid">
            <div>
              <small>版本</small>
              <strong>{magpie?.version ? `v${magpie.version}` : '未检测'}</strong>
            </div>
            <div>
              <small>已配置 Agent</small>
              <strong>{magpie?.agents?.length ?? 0}</strong>
            </div>
            <div>
              <small>可用模型</small>
              <strong>{magpie?.models?.length ?? 0}</strong>
            </div>
          </div>
          {magpie?.models?.length ? (
            <div
              className="magpie-model-list"
              title={magpie.models.map((model) => model.id).join('\n')}
            >
              {magpie.models.slice(0, 6).map((model) => (
                <span key={model.id}>{model.id}</span>
              ))}
              {magpie.models.length > 6 && (
                <em>+{magpie.models.length - 6}</em>
              )}
            </div>
          ) : null}
          <div className="bridge-feature-grid">
            <div>
              <span className="bridge-feature-icon">
                <ArrowDownUp size={15} />
              </span>
              <strong>多协议翻译</strong>
              <small>OpenAI · Anthropic · Gemini</small>
            </div>
            <div>
              <span className="bridge-feature-icon">
                <ShieldCheck size={15} />
              </span>
              <strong>隐私脱敏</strong>
              <small>密钥与 PII 离机前处理</small>
            </div>
            <div>
              <span className="bridge-feature-icon">
                <DatabaseZap size={15} />
              </span>
              <strong>故障转移</strong>
              <small>账号池与路由组自动接管</small>
            </div>
            <div>
              <span className="bridge-feature-icon">
                <Fingerprint size={15} />
              </span>
              <strong>密钥留在本机</strong>
              <small>控制面只保存路由策略</small>
            </div>
          </div>
          <div className="bridge-footer">
            <span>
              <CheckCircle2 size={13} />
              {magpie?.gatewayOnline
                ? 'Agent 配置与模型目录来自 Magpie 实时数据'
                : '读取本机 Magpie 配置与 Agent 缓存'}
            </span>
          </div>
        </aside>
      </div>

      <div className="gateway-main-grid">
        <section className="shared-routes-panel">
          <header className="gateway-section-head">
            <div>
              <div className="gateway-section-title">
                <span className="section-icon">
                  <Route size={16} />
                </span>
                <h2>统一模型 API 与共享路由</h2>
                <span className="count-badge">{routes.length}</span>
              </div>
              <p>可反代 Agent 会自动派生模型 API；组合路由再按协议和团队授权。</p>
            </div>
            <button
              className="button button-dark"
              onClick={() => setCreateRouteOpen(true)}
              type="button"
            >
              <Plus size={15} />
              新建组合路由
            </button>
          </header>

          <div className="route-list">
            {routes.map((route) => (
              <SharedRouteCard
                agents={gatewayAgents}
                key={route.id}
                machine={machines.find((item) => item.id === route.machineId)}
                onCopy={() => copyEndpoint(route)}
                onNotify={onNotify}
                onToggle={() => toggleRoute(route.id)}
                route={route}
              />
            ))}
          </div>
        </section>

        <aside className="gateway-devices-panel">
          <header className="gateway-section-head">
            <div>
              <div className="gateway-section-title">
                <span className="section-icon">
                  <Server size={16} />
                </span>
                <h2>设备与 Connector</h2>
              </div>
              <p>所有机器只需主动访问控制面。</p>
            </div>
            <button
              className="icon-button"
              onClick={refreshGatewayState}
              title="刷新连接与 Magpie 状态"
              type="button"
            >
              <RefreshCw size={14} />
            </button>
          </header>
          <div className="device-list">
            {machines.map((machine) => (
              <GatewayDeviceCard
                agents={gatewayAgents}
                key={machine.id}
                machine={machine}
                routeCount={routes.filter((route) => route.machineId === machine.id).length}
              />
            ))}
          </div>
          <button
            className="add-device-button"
            onClick={() => void openConnectDevice()}
            type="button"
          >
            <span>
              <Plus size={16} />
            </span>
            <div>
              <strong>连接另一台设备</strong>
              <small>生成多机共享接入命令</small>
            </div>
            <ChevronRight size={15} />
          </button>
        </aside>
      </div>

      <section className="gateway-agents-panel">
        <header className="gateway-section-head">
          <div>
            <div className="gateway-section-title">
              <span className="section-icon violet">
                <Bot size={16} />
              </span>
              <h2>可见 Agent 目录</h2>
              <span className="count-badge">{gatewayAgents.length}</span>
            </div>
            <p>“共享”控制目录可见性；“可反代”允许统一网关自动抽出它的模型 API。</p>
          </div>
          <div className="agent-directory-tools">
            <label>
              <Search size={14} />
              <input placeholder="搜索 Agent 或设备" />
            </label>
            <button className="button button-ghost button-small" type="button">
              <Layers3 size={13} />
              按设备查看
            </button>
          </div>
        </header>

        <div className="gateway-agent-table">
          <div className="gateway-agent-table-head">
            <span>Agent</span>
            <span>所在设备</span>
            <span>运行与模型路由</span>
            <span>今日请求</span>
            <span>是否共享</span>
            <span>是否可反代</span>
            <span>状态</span>
          </div>
          {gatewayAgents.map((agent) => (
            <GatewayAgentRow
              agent={agent}
              baseAgent={agents.find((item) => item.id === agent.id)}
              key={agent.id}
              machine={machines.find((item) => item.id === agent.machineId)}
              onConfigure={
                onConfigureAgent ? () => onConfigureAgent(agent.id) : undefined
              }
              onProxyChange={() => toggleProxy(agent.id)}
              onSharedChange={() => toggleShared(agent.id)}
            />
          ))}
        </div>
      </section>

      <div className="gateway-security-note">
        <span>
          <ShieldCheck size={16} />
        </span>
        <div>
          <strong>共享的是能力，不是整台机器</strong>
          <p>
            隧道只转发已发布的路由；默认屏蔽管理端口、文件系统、Shell 与 Magpie 管理 API。每个入口都可单独设置 Agent
            可见范围、速率限制、额度与审计日志。
          </p>
        </div>
        <button className="button button-ghost button-small" type="button">
          查看安全模型
          <ArrowRight size={13} />
        </button>
      </div>

      {createRouteOpen && (
        <NewGatewayRouteModal
          agents={gatewayAgents}
          machines={machines}
          onClose={() => setCreateRouteOpen(false)}
          onCreate={createRoute}
        />
      )}
      {connectDeviceOpen && (
        <div className="modal-layer">
          <button
            aria-label="关闭"
            className="modal-scrim"
            onClick={() => setConnectDeviceOpen(false)}
            type="button"
          />
          <div className="modal-card new-task-modal">
            <header className="modal-header">
              <div>
                <span className="eyebrow">MULTICA MULTI-MACHINE</span>
                <h2>连接另一台设备</h2>
                <p>
                  在另一台 Mac / Linux / Windows 上运行下方出站 Connector 命令，该设备及其本机 /
                  Magpie Agent 会自动出现在当前工作台，无需开放入站端口。
                </p>
              </div>
              <button
                aria-label="关闭"
                className="icon-button"
                onClick={() => setConnectDeviceOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </header>
            <div className="modal-body">
              <div className="session-route-summary">
                <Network size={14} />
                <span>
                  <small>局域网 Relay 地址</small>
                  <strong>{inviteInfo?.relayUrl || '正在读取本机局域网地址…'}</strong>
                </span>
              </div>
              <div className="field-label">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>在目标设备终端执行 · 无需克隆代码</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className={`button button-small ${inviteOs === 'windows' ? 'button-dark' : 'button-ghost'}`}
                      onClick={() => setInviteOs('windows')}
                      type="button"
                    >
                      Windows PowerShell
                    </button>
                    <button
                      className={`button button-small ${inviteOs === 'unix' ? 'button-dark' : 'button-ghost'}`}
                      onClick={() => setInviteOs('unix')}
                      type="button"
                    >
                      macOS / Linux
                    </button>
                  </div>
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: '12px 14px',
                    borderRadius: 12,
                    background: 'var(--surface-soft)',
                    border: '1px solid var(--line)',
                    fontSize: 12,
                    fontFamily: 'var(--mono)',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                  }}
                >
                  {inviteOs === 'windows'
                    ? inviteInfo?.windowsCommand ||
                      'irm http://<主控机IP>:8787/connector/install.ps1 | iex'
                    : inviteInfo?.unixCommand ||
                      'curl -fsSL http://<主控机IP>:8787/connector/install.sh | sh'}
                </pre>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                目标电脑只需安装了 Node.js 21+，执行后会自动下载零依赖脚本并直连本机网关。
              </p>
            </div>
            <footer className="modal-footer">
              <span>当前已在线 {onlineMachines.length} 台设备</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="button button-ghost"
                  onClick={() => setConnectDeviceOpen(false)}
                  type="button"
                >
                  关闭
                </button>
                <button
                  className="button button-dark"
                  disabled={!inviteInfo}
                  onClick={async () => {
                    const cmd =
                      inviteOs === 'windows'
                        ? inviteInfo?.windowsCommand
                        : inviteInfo?.unixCommand
                    if (!cmd) return
                    try {
                      await navigator.clipboard.writeText(cmd)
                      onNotify('接入命令已复制', cmd)
                    } catch {
                      onNotify('请手动复制接入命令', cmd, 'default')
                    }
                  }}
                  type="button"
                >
                  <Copy size={14} />
                  复制一键接入命令
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}

function FlowLink({
  label,
  secure = false,
}: {
  label: string
  secure?: boolean
}) {
  return (
    <div className="flow-link">
      <span className={`flow-link-label ${secure ? 'secure' : ''}`}>
        {secure && <LockKeyhole size={10} />}
        {label}
      </span>
      <div className="flow-line">
        <i />
        <span>
          <Zap size={9} />
        </span>
      </div>
    </div>
  )
}

function SharedRouteCard({
  route,
  machine,
  agents,
  onToggle,
  onCopy,
  onNotify,
}: {
  route: SharedApiRoute
  machine?: GatewayMachine
  agents: GatewayAgent[]
  onToggle: () => void
  onCopy: () => void
  onNotify: (title: string, detail?: string) => void
}) {
  const [testing, setTesting] = useState(false)
  const allowedAgents = agents.filter((agent) =>
    route.allowedAgentIds.includes(agent.id),
  )

  async function testRoute() {
    setTesting(true)
    try {
      const response = await fetch(`/api/gateway/routes/${route.id}/test`, {
        method: 'POST',
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.ok) {
        throw new Error(data?.message || `HTTP ${response.status}`)
      }
      onNotify(
        '共享入口测试通过',
        `HTTP ${data.status} · ${data.latencyMs} ms · ${data.upstream}`,
      )
    } catch (error) {
      onNotify(
        '共享入口测试失败',
        error instanceof Error ? error.message : '无法连通本机上游',
      )
    } finally {
      setTesting(false)
    }
  }

  return (
    <article className={`shared-route-card ${route.active ? '' : 'is-paused'}`}>
      <div className="route-card-main">
        <div className="route-card-head">
          <span className="route-type-icon">
            <Cloud size={17} />
          </span>
          <div>
            <div className="route-name-line">
              <h3>{route.name}</h3>
              {route.autoGenerated && (
                <span className="auto-route-badge">
                  <Bot size={9} />
                  Agent 派生
                </span>
              )}
              {route.active ? (
                <span className="route-active">
                  <i />
                  在线
                </span>
              ) : (
                <span className="route-paused">已暂停</span>
              )}
            </div>
            <button className="route-endpoint" onClick={onCopy} type="button">
              <code>/g/{route.slug}</code>
              <Copy size={12} />
            </button>
          </div>
          <label className="switch" title={route.active ? '暂停入口' : '启用入口'}>
            <input checked={route.active} onChange={onToggle} type="checkbox" />
            <span />
          </label>
          <button aria-label="更多" className="icon-button" type="button">
            <MoreHorizontal size={16} />
          </button>
        </div>

        <div className="route-target-line">
          <span>
            <Laptop2 size={13} />
            {machine?.name ?? route.machineId}
          </span>
          <ChevronRight size={12} />
          <span>
            <span className="magpie-mini">M</span>
            {route.upstream.replace('http://', '')}
          </span>
          {route.modelRoute && (
            <span className="route-model-alias">
              <Zap size={10} />
              {route.modelRoute}
            </span>
          )}
          <span className="route-auth">
            <KeyRound size={11} />
            {route.keyPreview}
          </span>
        </div>

        <div className="route-policy-row">
          <div className="route-protocols">
            {route.protocols.map((protocol) => (
              <span key={protocol}>{protocol}</span>
            ))}
          </div>
          <div className="route-agent-access">
            <span>可用 Agent</span>
            {allowedAgents.map((agent) => {
              return (
                <AgentAvatar
                  agent={gatewayAgentAvatar(agent)}
                  key={agent.id}
                  size="xs"
                />
              )
            })}
            <button type="button">＋</button>
          </div>
        </div>
      </div>

      <div className="route-card-side">
        <div className="route-metrics">
          <span>
            <strong>{route.requestsToday.toLocaleString()}</strong>
            <small>今日请求</small>
          </span>
          <span>
            <strong>{route.latencyMs ? `${route.latencyMs} ms` : '—'}</strong>
            <small>P50 延迟</small>
          </span>
          <span>
            <strong>{route.errorRate}%</strong>
            <small>错误率</small>
          </span>
        </div>
        <div className="route-limit-line">
          <ShieldCheck size={12} />
          {route.rateLimit} · 单 Key 鉴权 · 保留 14 天审计
        </div>
        <div className="route-actions">
          <button className="button button-ghost button-small" onClick={onCopy} type="button">
            <Clipboard size={13} />
            复制地址
          </button>
          <button
            className="button button-ghost button-small"
            disabled={testing || !route.active}
            onClick={testRoute}
            type="button"
          >
            {testing ? <RefreshCw className="spin" size={13} /> : <Zap size={13} />}
            {testing ? '测试中…' : '测试连接'}
          </button>
          <button className="button button-dark button-small" type="button">
            管理策略
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
    </article>
  )
}

function gatewayAgentAvatar(agent: GatewayAgent): Agent {
  return {
    id: agent.id,
    name: agent.name,
    role: agent.role,
    runtime: agent.runtime,
    kind: agent.kind ?? 'builder',
    presence: agent.status === 'busy' ? 'running' : 'idle',
    accent: agent.accent ?? '#656a66',
    softAccent: agent.softAccent ?? '#f0f0ed',
    task: '',
    sessions: 0,
    load: 0,
    responseTime: '',
    successRate: '',
  }
}

function GatewayDeviceCard({
  machine,
  agents,
  routeCount,
}: {
  machine: GatewayMachine
  agents: GatewayAgent[]
  routeCount: number
}) {
  const machineAgents = agents.filter(
    (agent) => agent.machineId === machine.id && agent.shared,
  )
  const online = machine.status === 'online'
  return (
    <article className={`gateway-device-card ${online ? '' : 'is-offline'}`}>
      <div className="device-card-top">
        <span className={`device-platform-icon ${online ? '' : 'offline'}`}>
          {online ? <Laptop2 size={18} /> : <WifiOff size={18} />}
        </span>
        <div>
          <strong>{machine.name}</strong>
          <small>{machine.platform}</small>
        </div>
        <span className={`device-state ${online ? 'online' : 'offline'}`}>
          <i />
          {online ? '在线' : '离线'}
        </span>
        <button aria-label="更多" className="icon-button" type="button">
          <MoreHorizontal size={15} />
        </button>
      </div>
      <div className="device-address-line">
        <span>
          <Globe2 size={12} />
          {machine.address}
        </span>
        {online && (
          <span>
            <Activity size={12} />
            隧道 {machine.latencyMs} ms
          </span>
        )}
      </div>
      <div className="device-magpie-line">
        <span className="magpie-mini">M</span>
        <div>
          <strong>Magpie</strong>
          <small>{machine.magpieEndpoint}</small>
        </div>
        <span className={machine.magpieStatus === 'connected' ? 'connected' : 'disconnected'}>
          {machine.magpieStatus === 'connected' ? (
            <>
              <Check size={11} /> 已接入
            </>
          ) : (
            '未连接'
          )}
        </span>
      </div>
      <div className="device-card-footer">
        <div className="device-visible-agents">
          <span>可见 Agent</span>
          <div>
            {machineAgents.slice(0, 3).map((agent) => (
              <AgentAvatar
                agent={gatewayAgentAvatar(agent)}
                key={agent.id}
                size="xs"
              />
            ))}
            <em>{machineAgents.length}</em>
          </div>
        </div>
        <span>
          <Route size={12} />
          {routeCount} 条共享路由
        </span>
        <code>{machine.connectorVersion.replace('mulsa-connector ', 'v')}</code>
      </div>
    </article>
  )
}

function GatewayAgentRow({
  agent,
  baseAgent,
  machine,
  onConfigure,
  onSharedChange,
  onProxyChange,
}: {
  agent: GatewayAgent
  baseAgent?: Agent
  machine?: GatewayMachine
  onConfigure?: () => void
  onSharedChange: () => void
  onProxyChange: () => void
}) {
  const avatar = baseAgent ?? gatewayAgentAvatar(agent)

  return (
    <div className="gateway-agent-row">
      <div className="gateway-agent-identity">
        <AgentAvatar agent={avatar} showStatus size="sm" />
        <span>
          <strong>{agent.name}</strong>
          <small>{agent.role}</small>
        </span>
      </div>
      <div className="gateway-agent-machine">
        <span className={machine?.status === 'online' ? 'online' : 'offline'}>
          <Laptop2 size={13} />
          {machine?.name ?? agent.machineId}
        </span>
        <small>{machine?.address}</small>
      </div>
      <div className="gateway-agent-runtime">
        <span>
          <Code2 size={12} />
          {agent.source === 'magpie' || agent.source === 'magpie+local'
            ? 'Magpie 配置'
            : agent.runtime}
        </span>
        <code title={agent.modelRoute}>
          {agent.modelRoute || '未绑定模型'}
        </code>
        {agent.magpie && (
          <small className="gateway-agent-magpie-meta">
            {[
              agent.magpie.effort
                ? `${agent.magpie.effortLabel || 'effort'} ${agent.magpie.effort}`
                : null,
              agent.magpie.provider ? `provider ${agent.magpie.provider}` : null,
              agent.magpie.configPath,
            ]
              .filter(Boolean)
              .join(' · ') || 'Magpie Agent'}
          </small>
        )}
      </div>
      <div className="gateway-agent-requests">
        <strong>{agent.requestsToday}</strong>
        <small>次 / 今天</small>
      </div>
      <div className="gateway-agent-toggle">
        <label className="switch">
          <input
            aria-label={`${agent.name} 是否共享`}
            checked={agent.shared}
            onChange={onSharedChange}
            type="checkbox"
          />
          <span />
        </label>
        <small>{agent.shared ? '目录可见' : '仅自己可见'}</small>
      </div>
      <div className="gateway-agent-toggle proxy-toggle">
        <label className="switch">
          <input
            aria-label={`${agent.name} 是否可反代`}
            checked={agent.proxyEnabled}
            onChange={onProxyChange}
            type="checkbox"
          />
          <span />
        </label>
        <small>
          {agent.proxyEnabled ? `/g/models-${agent.id}` : '模型 API 未暴露'}
        </small>
      </div>
      <div className="gateway-agent-status" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span className={`agent-network-state ${agent.status}`}>
          <i />
          {agent.status === 'online'
            ? '可调用'
            : agent.status === 'busy'
              ? '忙碌'
              : '离线'}
        </span>
        {onConfigure && (
          <button
            className="button button-ghost button-small"
            onClick={onConfigure}
            style={{ height: 26, padding: '0 8px' }}
            type="button"
          >
            <Settings2 size={12} />
            配置
          </button>
        )}
      </div>
    </div>
  )
}

function UsersIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.6"
      viewBox="0 0 24 24"
      width={size}
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

function NewGatewayRouteModal({
  machines,
  agents,
  onClose,
  onCreate,
}: {
  machines: GatewayMachine[]
  agents: GatewayAgent[]
  onClose: () => void
  onCreate: (input: {
    name: string
    machineId: string
    protocols: string[]
    allowedAgentIds: string[]
    rateLimit: string
  }) => void
}) {
  const [name, setName] = useState('')
  const [machineId, setMachineId] = useState(machines[0]?.id ?? '')
  const [protocols, setProtocols] = useState<string[]>([
    'OpenAI Chat',
    'Anthropic Messages',
  ])
  const [allowedAgentIds, setAllowedAgentIds] = useState<string[]>(
    agents[0]?.id ? [agents[0].id] : [],
  )
  const [rateLimit, setRateLimit] = useState('60 req/min')
  const machineAgents = agents.filter((agent) => agent.machineId === machineId)

  function toggleItem(
    value: string,
    current: string[],
    setter: (value: string[]) => void,
  ) {
    setter(
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    )
  }

  return (
    <div className="modal-layer">
      <button aria-label="关闭" className="modal-scrim" onClick={onClose} type="button" />
      <form
        className="modal-card gateway-route-modal"
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim() || !protocols.length || !allowedAgentIds.length) return
          onCreate({
            name: name.trim(),
            machineId,
            protocols,
            allowedAgentIds,
            rateLimit,
          })
        }}
      >
        <header className="modal-header">
          <div>
            <span className="eyebrow">SHARED API</span>
            <h2>发布一条跨机共享 API</h2>
            <p>只暴露选定的 Magpie 模型协议，并限定设备、Agent 与调用速率。</p>
          </div>
          <button aria-label="关闭" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          <label className="field-label">
            <span>入口名称</span>
            <input
              autoFocus
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：移动端语音接口"
              value={name}
            />
          </label>
          <label className="field-label">
            <span>运行在哪台设备</span>
            <div className="gateway-machine-options">
              {machines.map((machine) => (
                <button
                  className={machineId === machine.id ? 'is-active' : ''}
                  disabled={machine.status !== 'online'}
                  key={machine.id}
                  onClick={() => {
                    setMachineId(machine.id)
                    setAllowedAgentIds([])
                  }}
                  type="button"
                >
                  <Laptop2 size={16} />
                  <span>
                    <strong>{machine.name}</strong>
                    <small>
                      {machine.status === 'online'
                        ? `Magpie · ${machine.latencyMs} ms`
                        : 'Connector 离线'}
                    </small>
                  </span>
                  {machineId === machine.id && <Check size={14} />}
                </button>
              ))}
            </div>
          </label>
          <div className="field-label">
            <span>允许的模型协议</span>
            <div className="checkbox-chip-grid">
              {['OpenAI Chat', 'OpenAI Responses', 'Anthropic Messages', 'Gemini'].map(
                (protocol) => (
                  <button
                    className={protocols.includes(protocol) ? 'is-active' : ''}
                    key={protocol}
                    onClick={() =>
                      toggleItem(protocol, protocols, setProtocols)
                    }
                    type="button"
                  >
                    <span>{protocols.includes(protocol) && <Check size={11} />}</span>
                    {protocol}
                  </button>
                ),
              )}
            </div>
          </div>
          <div className="field-label">
            <span>哪些 Agent 可以通过此入口调用</span>
            <div className="route-agent-options">
              {agents.map((agent) => {
                const isThisMachine = agent.machineId === machineId
                return (
                  <button
                    className={allowedAgentIds.includes(agent.id) ? 'is-active' : ''}
                    disabled={!isThisMachine}
                    key={agent.id}
                    onClick={() =>
                      toggleItem(agent.id, allowedAgentIds, setAllowedAgentIds)
                    }
                    type="button"
                  >
                    <AgentAvatar agent={gatewayAgentAvatar(agent)} size="xs" />
                    <span>
                      <strong>{agent.name}</strong>
                      <small>{isThisMachine ? agent.role : '位于其他设备'}</small>
                    </span>
                    <i>{allowedAgentIds.includes(agent.id) && <Check size={11} />}</i>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="field-grid">
            <label className="field-label">
              <span>速率限制</span>
              <select
                onChange={(event) => setRateLimit(event.target.value)}
                value={rateLimit}
              >
                <option>20 req/min</option>
                <option>60 req/min</option>
                <option>120 req/min</option>
                <option>300 req/min</option>
              </select>
            </label>
            <div className="field-label">
              <span>入口鉴权</span>
              <div className="fixed-setting">
                <KeyRound size={14} />
                独立 API Key
                <span>自动生成</span>
              </div>
            </div>
          </div>
          <div className="route-publish-preview">
            <span>
              <Globe2 size={16} />
            </span>
            <div>
              <strong>发布后可从任意已授权设备访问</strong>
              <p>
                <code>
                  {window.location.origin}/g/shared-{agents.length + 1}
                </code>
                <CheckCircle2 size={12} />
                TLS 自动签发
              </p>
            </div>
          </div>
        </div>
        <footer className="modal-footer">
          <span>
            <ShieldCheck size={13} />
            仅转发已选协议，不开放 Magpie 管理 API
          </span>
          <div>
            <button className="button button-ghost" onClick={onClose} type="button">
              取消
            </button>
            <button
              className="button button-dark"
              disabled={!name.trim() || !protocols.length || !allowedAgentIds.length}
              type="submit"
            >
              <Link2 size={14} />
              发布共享 API
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}
