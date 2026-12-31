import type { ReactNode } from 'react'
import {
  Bot,
  Check,
  Circle,
  Feather,
  ScanSearch,
  Sparkles,
  Workflow,
} from 'lucide-react'
import type { Agent, AgentKind, AgentPresence, TaskStatus } from '../types'

export const statusMeta: Record<
  TaskStatus,
  { label: string; className: string }
> = {
  todo: { label: '待处理', className: 'status-todo' },
  'in-progress': { label: '进行中', className: 'status-progress' },
  review: { label: '待验收', className: 'status-review' },
  done: { label: '已完成', className: 'status-done' },
}

export const presenceMeta: Record<
  AgentPresence,
  { label: string; className: string }
> = {
  running: { label: '执行中', className: 'presence-running' },
  waiting: { label: '等待确认', className: 'presence-waiting' },
  review: { label: '评审中', className: 'presence-review' },
  idle: { label: '空闲', className: 'presence-idle' },
}

const agentIcon: Record<AgentKind, typeof Bot> = {
  lead: Sparkles,
  builder: Bot,
  reviewer: ScanSearch,
  writer: Feather,
  operator: Workflow,
}

const agentInitials: Record<string, string> = {
  claude: 'C',
  codex: 'X',
  gemini: 'G',
  antigravity: 'A',
  agy: 'A',
  dsh: 'D',
  hermes: 'H',
  openclaw: 'O',
  workbuddy: 'W',
  orca: 'R',
  'openviking-models': 'V',
  'copilot-jetbrains': 'J',
}

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      aria-label="Mulsa"
      className="brand-mark"
      height={size}
      viewBox="0 0 40 40"
      width={size}
    >
      <rect fill="#1f2421" height="40" rx="12" width="40" />
      <path
        d="M10.5 25.6c2.8 0 2.8-11.2 5.7-11.2s2.8 11.2 5.6 11.2 2.8-11.2 5.7-11.2c1.8 0 2.4 2.5 2.4 5"
        fill="none"
        stroke="#f3f1eb"
        strokeLinecap="round"
        strokeWidth="3.1"
      />
      <circle cx="30" cy="19.1" fill="#f16a46" r="2.9" />
    </svg>
  )
}

export function AgentAvatar({
  agent,
  size = 'md',
  showStatus = false,
}: {
  agent: Agent
  size?: 'xs' | 'sm' | 'md' | 'lg'
  showStatus?: boolean
}) {
  const Icon = agentIcon[agent.kind]
  const letter =
    agentInitials[agent.id] ||
    agent.name?.trim().charAt(0).toUpperCase() ||
    ''
  return (
    <span
      aria-label={`${agent.name}，${agent.role}`}
      className={`agent-avatar agent-avatar-${size}`}
      style={
        {
          '--agent-accent': agent.accent,
          '--agent-soft': agent.softAccent,
        } as React.CSSProperties
      }
      title={`${agent.name} · ${agent.role} · ${agent.runtime}`}
    >
      {letter ? (
        <span
          style={{
            fontSize: size === 'xs' ? 10 : size === 'sm' ? 11.5 : size === 'lg' ? 18 : 13,
            fontWeight: 700,
            lineHeight: 1,
          }}
        >
          {letter}
        </span>
      ) : (
        <Icon size={size === 'xs' ? 11 : size === 'sm' ? 13 : size === 'lg' ? 22 : 16} />
      )}
      {showStatus && (
        <span
          className={`avatar-status avatar-status-${agent.presence}`}
          aria-hidden="true"
        />
      )}
    </span>
  )
}

export function UserAvatar({
  initials = 'LY',
  size = 'md',
}: {
  initials?: string
  size?: 'sm' | 'md' | 'lg'
}) {
  return <span className={`user-avatar user-avatar-${size}`}>{initials}</span>
}

export function AvatarStack({ agents }: { agents: Agent[] }) {
  return (
    <div className="avatar-stack" aria-label="项目成员">
      {agents.slice(0, 4).map((agent) => (
        <AgentAvatar agent={agent} key={agent.id} size="sm" />
      ))}
      {agents.length > 4 && (
        <span className="avatar-more">+{agents.length - 4}</span>
      )}
    </div>
  )
}

export function StatusPill({
  status,
  children,
}: {
  status: TaskStatus
  children?: ReactNode
}) {
  const meta = statusMeta[status]
  return (
    <span className={`status-pill ${meta.className}`}>
      <span className="status-dot" />
      {children ?? meta.label}
    </span>
  )
}

export function PresencePill({ agent }: { agent: Agent }) {
  const meta = presenceMeta[agent.presence]
  return (
    <span className={`presence-pill ${meta.className}`}>
      <span className="presence-dot" />
      {meta.label}
    </span>
  )
}

export function PriorityMark({ priority }: { priority: 'low' | 'medium' | 'high' }) {
  return (
    <span className={`priority-mark priority-${priority}`} title={`优先级：${priority}`}>
      <i />
      <i />
      <i />
    </span>
  )
}

export function ProgressRing({
  value,
  size = 44,
  stroke = 4,
}: {
  value: number
  size?: number
  stroke?: number
}) {
  const radius = (size - stroke) / 2
  const circumference = radius * 2 * Math.PI
  const offset = circumference - (value / 100) * circumference
  return (
    <span className="progress-ring-wrap" style={{ height: size, width: size }}>
      <svg className="progress-ring" height={size} width={size}>
        <circle
          className="progress-ring-track"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          strokeWidth={stroke}
        />
        <circle
          className="progress-ring-value"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          strokeWidth={stroke}
        />
      </svg>
      <span>{value}%</span>
    </span>
  )
}

export function CheckDot({ checked }: { checked: boolean }) {
  return checked ? (
    <span className="check-dot is-checked">
      <Check size={11} strokeWidth={3} />
    </span>
  ) : (
    <span className="check-dot">
      <Circle size={10} />
    </span>
  )
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T
  options: Array<{ value: T; label: string; icon?: ReactNode }>
  onChange: (value: T) => void
  ariaLabel: string
}) {
  return (
    <div className="segmented-control" role="tablist" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          aria-selected={value === option.value}
          className={value === option.value ? 'is-active' : ''}
          key={option.value}
          onClick={() => onChange(option.value)}
          role="tab"
          type="button"
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  )
}
