import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  Settings2,
  Sparkles,
  UsersRound,
} from 'lucide-react'
import type {
  Agent,
  AgentRouteOption,
  AgentTeam,
  MagpieModel,
} from '../types'
import { AgentAvatar } from './ui'

interface AgentModelPopoverProps {
  agents: Agent[]
  teams: AgentTeam[]
  agentRoutes: AgentRouteOption[]
  magpieModels: MagpieModel[]
  value: string // "agent:<id>" or "team:<id>"
  disabled?: boolean
  onChange: (nextValue: string) => void
  onSelectModel?: (agentId: string, model: string) => Promise<void>
  onSelectEffort?: (agentId: string, effort: string) => Promise<void>
  onOpenFullConfig?: (agentId: string) => void
}

export function AgentModelPopover({
  agents,
  teams,
  agentRoutes,
  magpieModels,
  value,
  disabled = false,
  onChange,
  onSelectModel,
  onSelectEffort,
  onOpenFullConfig,
}: AgentModelPopoverProps) {
  const [open, setOpen] = useState(false)
  const [busyModel, setBusyModel] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  const selectableAgentIds = useMemo(
    () => new Set(agentRoutes.map((r) => r.agentId)),
    [agentRoutes],
  )
  const selectableAgents = useMemo(
    () => agents.filter((a) => selectableAgentIds.has(a.id)),
    [agents, selectableAgentIds],
  )

  const isTeam = value.startsWith('team:')
  const ownerId = value.split(':')[1] || ''
  const selectedAgent = !isTeam
    ? selectableAgents.find((a) => a.id === ownerId) ?? selectableAgents[0]
    : undefined
  const selectedTeam = isTeam
    ? teams.find((t) => t.id === ownerId) ?? teams[0]
    : undefined

  useEffect(() => {
    if (!open) return
    const onDocClick = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const modelChoices = useMemo(() => {
    if (!selectedAgent) return []
    const seen = new Set<string>()
    const list: Array<{ id: string; label: string; group: string }> = []
    for (const m of magpieModels) {
      if (!m.id || seen.has(m.id)) continue
      seen.add(m.id)
      list.push({ id: m.id, label: m.label || m.id, group: m.provider || 'Magpie' })
    }
    for (const opt of selectedAgent.magpie?.models ?? []) {
      const id = opt.ref || opt.value
      if (!id || seen.has(id)) continue
      seen.add(id)
      list.push({ id, label: opt.label || id, group: opt.group || '' })
    }
    return list.slice(0, 14)
  }, [magpieModels, selectedAgent])

  const effortOptions = selectedAgent?.magpie?.effortOptions ?? []
  const currentModel = selectedAgent?.model || ''
  const triggerLabel = isTeam
    ? selectedTeam?.name || '选择团队'
    : selectedAgent
      ? `${selectedAgent.name}${selectedAgent.effort ? ` ${selectedAgent.effort}` : ''}`
      : '选择 Agent'

  async function pickModel(modelId: string) {
    if (!selectedAgent || !onSelectModel) return
    setBusyModel(modelId)
    try {
      await onSelectModel(selectedAgent.id, modelId)
    } finally {
      setBusyModel(null)
    }
  }

  return (
    <div className="kettu-picker-wrap" ref={wrapRef}>
      <button
        className={`kettu-picker-trigger ${open ? 'is-open' : ''}`}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation()
          setOpen((v) => !v)
        }}
        type="button"
      >
        {isTeam ? (
          <UsersRound size={14} />
        ) : selectedAgent ? (
          <AgentAvatar agent={selectedAgent} size="xs" />
        ) : (
          <Bot size={14} />
        )}
        <span className="kettu-picker-label">{triggerLabel}</span>
        {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>

      {open && (
        <div
          className="kettu-picker-popover"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="kettu-picker-rail">
            {selectableAgents.map((agent) => {
              const active = !isTeam && selectedAgent?.id === agent.id
              return (
                <button
                  className={`kettu-rail-item ${active ? 'is-active' : ''}`}
                  key={agent.id}
                  onClick={() => onChange(`agent:${agent.id}`)}
                  title={agent.name}
                  type="button"
                >
                  <AgentAvatar agent={agent} size="xs" />
                </button>
              )
            })}
            {teams.length > 0 && <span className="kettu-rail-sep" />}
            {teams.map((team) => {
              const active = isTeam && selectedTeam?.id === team.id
              return (
                <button
                  className={`kettu-rail-item ${active ? 'is-active' : ''}`}
                  key={team.id}
                  onClick={() => onChange(`team:${team.id}`)}
                  title={team.name}
                  type="button"
                >
                  <UsersRound size={15} />
                </button>
              )
            })}
            {selectedAgent && onOpenFullConfig && (
              <button
                className="kettu-rail-item kettu-rail-settings"
                onClick={() => {
                  setOpen(false)
                  onOpenFullConfig(selectedAgent.id)
                }}
                title="打开 Magpie 完整配置"
                type="button"
              >
                <Settings2 size={15} />
              </button>
            )}
          </div>

          <div className="kettu-picker-panel">
            {isTeam && selectedTeam ? (
              <>
                <header className="kettu-picker-head">
                  <strong>{selectedTeam.name}</strong>
                  <span>团队协作</span>
                </header>
                <div className="kettu-picker-list">
                  <p className="kettu-picker-team-desc">
                    {selectedTeam.description || '多 Agent 自动协作分工，无需单独选择模型。'}
                  </p>
                  {selectedTeam.agentIds.map((id) => {
                    const member = agents.find((a) => a.id === id)
                    if (!member) return null
                    return (
                      <div className="kettu-picker-option is-static" key={id}>
                        <AgentAvatar agent={member} size="xs" />
                        <span>{member.name}</span>
                        <small>{member.id === selectedTeam.leadAgentId ? '主理' : '成员'}</small>
                      </div>
                    )
                  })}
                </div>
              </>
            ) : selectedAgent ? (
              <>
                <header className="kettu-picker-head">
                  <strong>{selectedAgent.name}</strong>
                  <span>{selectedAgent.executionMode === 'cli' ? 'CLI' : 'Magpie'}</span>
                </header>
                <div className="kettu-picker-list">
                  {modelChoices.length === 0 ? (
                    <div className="kettu-picker-empty">未检测到可用模型</div>
                  ) : (
                    modelChoices.map((choice) => {
                      const active =
                        currentModel === choice.id ||
                        currentModel === `magpie/${choice.id}`
                      return (
                        <button
                          className={`kettu-picker-option ${active ? 'is-active' : ''}`}
                          disabled={busyModel === choice.id}
                          key={choice.id}
                          onClick={() => void pickModel(choice.id)}
                          type="button"
                        >
                          <Sparkles size={13} />
                          <span className="kettu-option-name">{choice.label}</span>
                          {busyModel === choice.id ? (
                            <LoaderCircle className="spin" size={13} />
                          ) : active ? (
                            <Check size={13} />
                          ) : (
                            <small>{choice.group}</small>
                          )}
                        </button>
                      )
                    })
                  )}
                </div>
                {effortOptions.length > 0 && onSelectEffort && (
                  <div className="kettu-picker-effort">
                    <span>思考强度</span>
                    <div className="kettu-effort-pills">
                      {effortOptions.slice(0, 4).map((eff) => (
                        <button
                          className={selectedAgent.effort === eff ? 'is-active' : ''}
                          key={eff}
                          onClick={() => void onSelectEffort(selectedAgent.id, eff)}
                          type="button"
                        >
                          {eff}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <footer className="kettu-picker-foot">
                  <code>{currentModel || '未绑定模型'}</code>
                </footer>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
