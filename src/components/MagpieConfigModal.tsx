import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  FileCode2,
  LoaderCircle,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Unlink,
  UsersRound,
  X,
} from 'lucide-react'
import type {
  Agent,
  GatewayAgent,
  MagpieInfo,
} from '../types'
import { AgentAvatar } from './ui'

interface MagpieConfigModalProps {
  agent: GatewayAgent
  magpie: MagpieInfo | null
  onClose: () => void
  onUpdated: (payload: {
    agents: GatewayAgent[]
    magpie: MagpieInfo
    output?: string
  }) => void
  onNotify: (
    title: string,
    detail?: string,
    tone?: 'default' | 'success' | 'warning',
  ) => void
}

export function MagpieConfigModal({
  agent,
  magpie,
  onClose,
  onUpdated,
  onNotify,
}: MagpieConfigModalProps) {
  const magpieCfg = agent.magpie
  const [model, setModel] = useState(magpieCfg?.model ?? '')
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {}
    for (const field of magpieCfg?.fields ?? []) {
      if (field.key === 'model') continue
      initial[field.key] = field.value || ''
    }
    return initial
  })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const modelOptions = useMemo(() => {
    const seen = new Set<string>()
    const items: Array<{ value: string; label: string; group: string }> = []
    for (const opt of magpieCfg?.models ?? []) {
      const val = opt.ref || opt.value
      if (!val || seen.has(val)) continue
      seen.add(val)
      items.push({
        value: val,
        label: opt.label || val,
        group: opt.group || 'Magpie',
      })
    }
    for (const m of magpie?.models ?? []) {
      if (!m.id || seen.has(m.id)) continue
      seen.add(m.id)
      items.push({
        value: m.id,
        label: m.label || m.id,
        group: m.provider || '网关模型',
      })
    }
    return items
  }, [magpie?.models, magpieCfg?.models])

  const extraFields = useMemo(
    () =>
      (magpieCfg?.fields ?? []).filter(
        (field) =>
          field.key !== 'model' &&
          !field.key.startsWith('aux:') &&
          field.key !== 'login' &&
          field.key !== 'statusline',
      ),
    [magpieCfg?.fields],
  )

  async function submitPatch(body: Record<string, unknown>, successTitle: string) {
    setBusy(true)
    try {
      const targetId = magpieCfg?.agentId || agent.id
      const response = await fetch(
        `/api/magpie/agents/${encodeURIComponent(targetId)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
      )
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.ok) {
        throw new Error(data?.message || `HTTP ${response.status}`)
      }
      onUpdated({
        agents: data.agents,
        magpie: data.magpie,
        output: data.output,
      })
      onNotify(successTitle, data.output || `${agent.name} 的 Magpie 配置已更新`)
      onClose()
    } catch (error) {
      onNotify(
        'Magpie 配置写入失败',
        error instanceof Error ? error.message : String(error),
        'warning',
      )
    } finally {
      setBusy(false)
    }
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault()
    const changedFields: Record<string, string> = {}
    for (const field of extraFields) {
      const nextVal = (fieldValues[field.key] ?? '').trim()
      if (nextVal !== (field.value || '').trim()) {
        changedFields[field.key] = nextVal
      }
    }
    const payload: Record<string, unknown> = {}
    if (model.trim() !== (magpieCfg?.model || '').trim()) {
      payload.model = model.trim()
    }
    if (Object.keys(changedFields).length > 0) {
      payload.fields = changedFields
    }
    if (Object.keys(payload).length === 0) {
      onClose()
      return
    }
    await submitPatch(payload, '已写入 Magpie 配置')
  }

  return (
    <div className="modal-layer">
      <button aria-label="关闭" className="modal-scrim" onClick={onClose} type="button" />
      <form className="modal-card new-task-modal" onSubmit={handleSave}>
        <header className="modal-header">
          <div>
            <span className="eyebrow">MAGPIE AGENT CONFIG</span>
            <h2>配置 {agent.name}</h2>
            <p>
              直接调用本机 Magpie 改写该 Agent 的原生配置文件，网关地址保持{' '}
              <code>{magpie?.address || '127.0.0.1:3425'}</code>。
            </p>
          </div>
          <button aria-label="关闭" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </header>

        <div className="modal-body">
          {magpieCfg?.configPath && (
            <div className="session-route-summary">
              <FileCode2 size={14} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <small>原生配置文件</small>
                <strong>{magpieCfg.configPath}</strong>
              </span>
            </div>
          )}

          <label className="field-label">
            <span>主模型</span>
            <select
              onChange={(event) => setModel(event.target.value)}
              value={model}
            >
              <option value="">保持默认 / 未指定</option>
              {model && !modelOptions.some((opt) => opt.value === model) && (
                <option value={model}>{model}</option>
              )}
              {modelOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                  {opt.group ? ` · ${opt.group}` : ''}
                </option>
              ))}
            </select>
          </label>

          {extraFields.length > 0 && (
            <div className="field-grid">
              {extraFields.map((field) => (
                <label className="field-label" key={field.key}>
                  <span>{field.label}</span>
                  {field.options.length > 0 ? (
                    <select
                      onChange={(event) =>
                        setFieldValues((current) => ({
                          ...current,
                          [field.key]: event.target.value,
                        }))
                      }
                      value={fieldValues[field.key] ?? ''}
                    >
                      <option value="">默认</option>
                      {fieldValues[field.key] &&
                        !field.options.some(
                          (opt) =>
                            (opt.ref || opt.value) === fieldValues[field.key],
                        ) && (
                          <option value={fieldValues[field.key]}>
                            {fieldValues[field.key]}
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
                      onChange={(event) =>
                        setFieldValues((current) => ({
                          ...current,
                          [field.key]: event.target.value,
                        }))
                      }
                      placeholder="留空则使用默认"
                      value={fieldValues[field.key] ?? ''}
                    />
                  )}
                </label>
              ))}
            </div>
          )}
        </div>

        <footer className="modal-footer">
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="button button-ghost button-small"
              disabled={busy}
              onClick={() => submitPatch({ action: 'default' }, '已恢复默认配置')}
              type="button"
            >
              <RotateCcw size={13} />
              恢复默认
            </button>
            <button
              className="button button-ghost button-small"
              disabled={busy}
              onClick={() =>
                submitPatch({ action: 'disconnect' }, '已断开 Magpie 接管')
              }
              type="button"
            >
              <Unlink size={13} />
              断开 Magpie
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="button button-ghost" onClick={onClose} type="button">
              取消
            </button>
            <button className="button button-dark" disabled={busy} type="submit">
              {busy ? (
                <LoaderCircle className="spin" size={14} />
              ) : (
                <Save size={14} />
              )}
              应用到 Magpie
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}

interface NewTeamModalProps {
  agents: Agent[]
  onClose: () => void
  onCreate: (input: {
    name: string
    description: string
    leadAgentId: string
    agentIds: string[]
  }) => Promise<void>
}

export function NewTeamModal({ agents, onClose, onCreate }: NewTeamModalProps) {
  const runnableAgents = agents.filter((agent) => agent.runnable)
  const pool = runnableAgents.length > 0 ? runnableAgents : agents
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>(
    pool.slice(0, Math.min(2, pool.length)).map((agent) => agent.id),
  )
  const [leadAgentId, setLeadAgentId] = useState(pool[0]?.id ?? '')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  function toggleAgent(id: string) {
    setSelectedIds((current) => {
      const next = current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
      if (!next.includes(leadAgentId) && next[0]) {
        setLeadAgentId(next[0])
      }
      return next
    })
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim() || selectedIds.length === 0) return
    setBusy(true)
    try {
      await onCreate({
        name: name.trim(),
        description: description.trim() || '多智能体协作小队',
        leadAgentId: selectedIds.includes(leadAgentId)
          ? leadAgentId
          : selectedIds[0],
        agentIds: selectedIds,
      })
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-layer">
      <button aria-label="关闭" className="modal-scrim" onClick={onClose} type="button" />
      <form className="modal-card new-task-modal" onSubmit={handleSubmit}>
        <header className="modal-header">
          <div>
            <span className="eyebrow">MULTICA SQUAD</span>
            <h2>创建智能体团队</h2>
            <p>组合多个本机 / Magpie Agent 协同执行；在会话中选择团队时无需再单独选模型。</p>
          </div>
          <button aria-label="关闭" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </header>

        <div className="modal-body">
          <label className="field-label">
            <span>团队名称</span>
            <input
              autoFocus
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：架构与实现小队"
              value={name}
            />
          </label>
          <label className="field-label">
            <span>分工说明</span>
            <input
              onChange={(event) => setDescription(event.target.value)}
              placeholder="例如：先由成员分析方案与风险，再由主理 Agent 汇总输出"
              value={description}
            />
          </label>
          <div className="field-label">
            <span>选择团队成员 · {selectedIds.length}</span>
            <div className="session-agent-picker">
              {pool.map((agent) => {
                const picked = selectedIds.includes(agent.id)
                return (
                  <button
                    className={picked ? 'is-active' : ''}
                    key={agent.id}
                    onClick={() => toggleAgent(agent.id)}
                    type="button"
                  >
                    <AgentAvatar agent={agent} size="sm" showStatus />
                    <span>
                      <strong>{agent.name}</strong>
                      <small>{agent.model || agent.runtime}</small>
                    </span>
                    {picked && <Check size={14} />}
                  </button>
                )
              })}
            </div>
          </div>
          {selectedIds.length > 0 && (
            <label className="field-label">
              <span>主理 Agent</span>
              <select
                onChange={(event) => setLeadAgentId(event.target.value)}
                value={leadAgentId}
              >
                {selectedIds.map((id) => {
                  const agent = pool.find((item) => item.id === id)
                  return (
                    <option key={id} value={id}>
                      {agent?.name ?? id}
                    </option>
                  )
                })}
              </select>
            </label>
          )}
        </div>

        <footer className="modal-footer">
          <span>
            <SlidersHorizontal size={12} /> 成员各自沿用 Magpie 中的模型配置
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="button button-ghost" onClick={onClose} type="button">
              取消
            </button>
            <button
              className="button button-dark"
              disabled={busy || !name.trim() || selectedIds.length === 0}
              type="submit"
            >
              {busy ? (
                <LoaderCircle className="spin" size={14} />
              ) : (
                <UsersRound size={14} />
              )}
              创建团队
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}
