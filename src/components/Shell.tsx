import {
  Bell,
  Blocks,
  Bot,
  Boxes,
  CheckSquare2,
  ChevronDown,
  CircleHelp,
  Command,
  FolderKanban,
  Gauge,
  Globe2,
  Inbox,
  LayoutPanelLeft,
  MessageSquare,
  Moon,
  Network,
  PanelLeftClose,
  Pin,
  Puzzle,
  Plus,
  Search,
  Settings2,
  SquarePen,
  Sun,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react'
import type { Agent, AgentSession, AgentTeam, Page, WorkbenchMode } from '../types'
import { AgentAvatar, BrandMark, UserAvatar } from './ui'

interface AppRailProps {
  page: Page
  inboxCount: number
  theme: 'light' | 'dark'
  onNavigate: (page: Page) => void
  onCommand: () => void
  onThemeToggle: () => void
}

const railItems: Array<{
  page: Page
  label: string
  icon: typeof LayoutPanelLeft
}> = [
  { page: 'workbench', label: '工作台', icon: LayoutPanelLeft },
  { page: 'inbox', label: '收件箱', icon: Inbox },
  { page: 'team', label: '智能体团队', icon: UsersRound },
  { page: 'gateway', label: '跨机网关', icon: Network },
  { page: 'artifacts', label: '交付物', icon: Boxes },
]

export function AppRail({
  page,
  inboxCount,
  theme,
  onNavigate,
  onCommand,
  onThemeToggle,
}: AppRailProps) {
  return (
    <nav className="app-rail" aria-label="主要导航">
      <button
        aria-label="Mulsa 首页"
        className="rail-brand"
        onClick={() => onNavigate('workbench')}
        type="button"
      >
        <BrandMark size={38} />
      </button>

      <div className="rail-main">
        {railItems.map((item) => {
          const Icon = item.icon
          const active =
            item.page === page ||
            (page === 'parallel' && item.page === 'workbench')
          return (
            <button
              aria-label={item.label}
              className={`rail-button ${active ? 'is-active' : ''}`}
              data-tooltip={item.label}
              key={item.page}
              onClick={() => onNavigate(item.page)}
              type="button"
            >
              <Icon size={19} strokeWidth={1.8} />
              {item.page === 'inbox' && inboxCount > 0 && (
                <span className="rail-badge">{inboxCount}</span>
              )}
            </button>
          )
        })}
        <span className="rail-divider" />
        <button
          aria-label="快速搜索"
          className="rail-button"
          data-tooltip="快速搜索  ⌘K"
          onClick={onCommand}
          type="button"
        >
          <Search size={19} strokeWidth={1.8} />
        </button>
        <button
          aria-label="用量"
          className="rail-button"
          data-tooltip="用量与运行"
          type="button"
        >
          <Gauge size={19} strokeWidth={1.8} />
        </button>
      </div>

      <div className="rail-bottom">
        <button
          aria-label={theme === 'light' ? '切换至深色模式' : '切换至浅色模式'}
          className="rail-button"
          data-tooltip={theme === 'light' ? '深色模式' : '浅色模式'}
          onClick={onThemeToggle}
          type="button"
        >
          {theme === 'light' ? (
            <Moon size={18} strokeWidth={1.8} />
          ) : (
            <Sun size={18} strokeWidth={1.8} />
          )}
        </button>
        <button
          aria-label="帮助"
          className="rail-button"
          data-tooltip="帮助与快捷键"
          type="button"
        >
          <CircleHelp size={18} strokeWidth={1.8} />
        </button>
        <button
          aria-label="设置"
          className="rail-button"
          data-tooltip="工作区设置"
          type="button"
        >
          <Settings2 size={18} strokeWidth={1.8} />
        </button>
        <button className="rail-user" title="本机用户" type="button">
          <UserAvatar size="sm" />
        </button>
      </div>
    </nav>
  )
}

interface WorkspaceSidebarProps {
  page: Page
  mode: WorkbenchMode
  open: boolean
  inboxCount: number
  sessions: AgentSession[]
  agents: Agent[]
  teams: AgentTeam[]
  activeSessionId?: string
  theme: 'light' | 'dark'
  lanEnabled?: boolean
  onClose: () => void
  onNavigate: (page: Page) => void
  onModeChange: (mode: WorkbenchMode) => void
  onCommand: () => void
  onOpenSession: (sessionId: string) => void
  onTogglePinSession: (sessionId: string) => void
  onDeleteSession: (sessionId: string) => void
  onNewSession: () => void
  onOpenCreateTeam: () => void
  onToggleTheme: () => void
  onOpenAccess: () => void
}

export function WorkspaceSidebar({
  page,
  open,
  inboxCount,
  sessions,
  agents,
  teams,
  activeSessionId,
  theme,
  lanEnabled,
  onClose,
  onNavigate,
  onModeChange,
  onCommand,
  onOpenSession,
  onTogglePinSession,
  onDeleteSession,
  onNewSession,
  onOpenCreateTeam,
  onToggleTheme,
  onOpenAccess,
}: WorkspaceSidebarProps) {
  return (
    <>
      {open && (
        <button
          aria-label="关闭侧栏"
          className="sidebar-scrim"
          onClick={onClose}
          type="button"
        />
      )}
      <aside className={`workspace-sidebar kettu-sidebar ${open ? 'is-open' : ''}`}>
        <div className="kettu-sidebar-header">
          <div className="kettu-sidebar-brand">
            <span className="kettu-brand-dot">M</span>
            <strong>Mulsa</strong>
          </div>
          <div className="kettu-sidebar-header-actions">
            <button
              aria-label="搜索"
              className="icon-button"
              onClick={onCommand}
              title="搜索或跳转 ⌘K"
              type="button"
            >
              <Search size={15} />
            </button>
            <button
              aria-label="收起侧栏"
              className="mobile-sidebar-close"
              onClick={onClose}
              type="button"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="sidebar-scroll">
          <section className="sidebar-section kettu-nav-section">
            <button
              className="sidebar-row kettu-new-chat-row"
              onClick={onNewSession}
              type="button"
            >
              <SquarePen size={15} />
              <span>新建会话</span>
              <kbd className="kettu-shortcut">⌘N</kbd>
            </button>
            <button
              className={`sidebar-row ${page === 'parallel' ? 'is-active' : ''}`}
              onClick={() => onModeChange('parallel')}
              type="button"
            >
              <PanelLeftClose size={15} />
              <span>并行会话</span>
            </button>
            <button
              className={`sidebar-row ${page === 'workbench' ? 'is-active' : ''}`}
              onClick={() => onModeChange('team')}
              type="button"
            >
              <UsersRound size={15} />
              <span>团队空间</span>
            </button>
            <button
              className={`sidebar-row ${page === 'team' ? 'is-active' : ''}`}
              onClick={() => onNavigate('team')}
              type="button"
            >
              <Bot size={15} />
              <span>本机 Agent</span>
              <span className="kettu-row-meta">{agents.length}</span>
            </button>
            <button
              className={`sidebar-row ${page === 'gateway' ? 'is-active' : ''}`}
              onClick={() => onNavigate('gateway')}
              type="button"
            >
              <Network size={15} />
              <span>跨机网关</span>
            </button>
            <button
              className={`sidebar-row ${page === 'plugins' ? 'is-active' : ''}`}
              onClick={() => onNavigate('plugins')}
              type="button"
            >
              <Puzzle size={15} />
              <span>插件市场</span>
            </button>
            <button
              className={`sidebar-row ${page === 'artifacts' ? 'is-active' : ''}`}
              onClick={() => onNavigate('artifacts')}
              type="button"
            >
              <Blocks size={15} />
              <span>交付物</span>
            </button>
            {inboxCount > 0 && (
              <button
                className={`sidebar-row ${page === 'inbox' ? 'is-active' : ''}`}
                onClick={() => onNavigate('inbox')}
                type="button"
              >
                <Inbox size={15} />
                <span>收件箱</span>
                <span className="kettu-row-meta">{inboxCount}</span>
              </button>
            )}
          </section>

          <section className="sidebar-section kettu-bot-section">
            <div className="sidebar-section-label">
              <span>团队</span>
              {teams.length > 0 && <span>{teams.length}</span>}
            </div>
            <button
              className="kettu-create-bot-row"
              onClick={onOpenCreateTeam}
              type="button"
            >
              <span className="kettu-plus-box">
                <Plus size={14} />
              </span>
              <span>
                <strong>新建团队</strong>
                <small>多 Agent 协作，自动分工</small>
              </span>
            </button>
          </section>

          <section className="sidebar-section">
            <div className="sidebar-section-label">
              <span>历史会话</span>
              {sessions.length > 0 && <span>{sessions.length}</span>}
            </div>
            {sessions.length === 0 ? (
              <div className="sidebar-empty-projects">暂无历史会话</div>
            ) : (
              <div className="sidebar-session-list">
                {[...sessions]
                  .reverse()
                  .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
                  .map((session) => {
                    const isActive =
                      page === 'parallel' && activeSessionId === session.id
                    return (
                      <div
                        className={`sidebar-session-row kettu-history-row ${isActive ? 'is-active' : ''} ${session.pinned ? 'is-pinned' : ''}`}
                        key={session.id}
                        onClick={() => onOpenSession(session.id)}
                        role="button"
                        tabIndex={0}
                        title={session.title}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            onOpenSession(session.id)
                          }
                        }}
                      >
                        {session.ownerType === 'team' ? (
                          <UsersRound size={13} />
                        ) : (
                          <MessageSquare size={13} />
                        )}
                        <strong>{session.title}</strong>
                        <small className="kettu-history-time">
                          {session.updatedAt || '刚刚'}
                        </small>
                        <div className="kettu-history-actions">
                          <button
                            aria-label={session.pinned ? '取消置顶' : '置顶会话'}
                            className={`kettu-history-act ${session.pinned ? 'is-pinned' : ''}`}
                            onClick={(event) => {
                              event.preventDefault()
                              event.stopPropagation()
                              onTogglePinSession(session.id)
                            }}
                            title={session.pinned ? '取消置顶' : '置顶'}
                            type="button"
                          >
                            <Pin size={12} />
                          </button>
                          <button
                            aria-label="删除会话"
                            className="kettu-history-act is-danger"
                            onClick={(event) => {
                              event.preventDefault()
                              event.stopPropagation()
                              onDeleteSession(session.id)
                            }}
                            title="删除"
                            type="button"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
              </div>
            )}
          </section>
        </div>

        <footer className="kettu-sidebar-footer">
          <button
            className="kettu-footer-user"
            onClick={onOpenAccess}
            title="查看本机与局域网网页版入口"
            type="button"
          >
            <span className="kettu-user-avatar">M</span>
            <span>{lanEnabled ? '本机 · 网页' : 'Mulsa'}</span>
          </button>
          <div className="kettu-footer-icons">
            <button
              aria-label="本机与网页版入口"
              className="icon-button"
              onClick={onOpenAccess}
              title="局域网网页版地址"
              type="button"
            >
              <Globe2 size={15} />
            </button>
            <button
              aria-label={theme === 'light' ? '深色模式' : '浅色模式'}
              className="icon-button"
              onClick={onToggleTheme}
              title={theme === 'light' ? '切换深色模式' : '切换浅色模式'}
              type="button"
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button
              aria-label="跨机网关"
              className="icon-button"
              onClick={() => onNavigate('gateway')}
              title="网关与设备设置"
              type="button"
            >
              <Settings2 size={15} />
            </button>
          </div>
        </footer>
      </aside>
    </>
  )
}

export function MobileRailActions({
  onNotify,
}: {
  onNotify: () => void
}) {
  return (
    <button className="topbar-icon-button mobile-notify" onClick={onNotify} type="button">
      <Bell size={17} />
    </button>
  )
}
