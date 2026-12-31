import { useEffect, useMemo, useState } from 'react'
import {
  Blocks,
  Check,
  Download,
  LoaderCircle,
  PackageOpen,
  Search,
  Trash2,
} from 'lucide-react'
import type { MagpiePlugin, PluginPackage, ToastMessage } from '../types'

interface PluginsViewProps {
  onNotify: (
    title: string,
    detail?: string,
    tone?: ToastMessage['tone'],
  ) => void
}

const categoryLabels: Record<PluginPackage['category'], string> = {
  mcp: 'MCP',
  skill: 'Skill',
  workflow: 'Workflow',
  channel: 'Channel',
  provider: 'Provider',
}

export function PluginsView({ onNotify }: PluginsViewProps) {
  const [plugins, setPlugins] = useState<PluginPackage[]>([])
  const [magpiePlugins, setMagpiePlugins] = useState<MagpiePlugin[]>([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'all' | PluginPackage['category']>('all')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [stateFile, setStateFile] = useState('')
  const [error, setError] = useState('')

  async function loadPlugins() {
    try {
      const response = await fetch('/api/plugins')
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = (await response.json()) as {
        plugins: PluginPackage[]
        magpiePlugins?: MagpiePlugin[]
        stateFile?: string
      }
      setPlugins(data.plugins ?? [])
      setMagpiePlugins(data.magpiePlugins ?? [])
      setStateFile(data.stateFile ?? '')
      setError('')
    } catch {
      setError('无法连接本地网关，插件目录暂不可用。请确认 npm run gateway 正在运行。')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadPlugins()
  }, [])

  const visiblePlugins = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return plugins.filter((plugin) => {
      if (category !== 'all' && plugin.category !== category) return false
      if (!keyword) return true
      return `${plugin.name} ${plugin.description} ${plugin.capabilities.join(' ')}`
        .toLowerCase()
        .includes(keyword)
    })
  }, [category, plugins, query])

  async function togglePlugin(plugin: PluginPackage) {
    setBusyId(plugin.id)
    try {
      const response = await fetch(`/api/plugins/${plugin.id}/install`, {
        method: plugin.installed ? 'DELETE' : 'POST',
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const updated = (await response.json()) as PluginPackage
      setPlugins((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      )
      onNotify(
        updated.installed ? '插件已安装' : '插件已卸载',
        `${updated.name} · ${updated.version}`,
      )
    } catch {
      onNotify('插件操作失败', '无法写入本地插件配置', 'warning')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="plugins-view">
      <div className="plugins-toolbar">
        <div className="plugin-market-summary">
          <span className="plugin-market-icon">
            <Blocks size={17} />
          </span>
          <div>
            <strong>{plugins.filter((plugin) => plugin.installed).length} 个插件已安装</strong>
            <small>{stateFile || '本地插件配置由 Mulsa 管理'}</small>
          </div>
        </div>
        <label className="plugin-search">
          <Search size={14} />
          <input
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索插件或能力"
            value={query}
          />
        </label>
      </div>

      <div className="plugin-filters">
        <button
          className={category === 'all' ? 'is-active' : ''}
          onClick={() => setCategory('all')}
          type="button"
        >
          全部
        </button>
        {(Object.keys(categoryLabels) as PluginPackage['category'][]).map(
          (item) => (
            <button
              className={category === item ? 'is-active' : ''}
              key={item}
              onClick={() => setCategory(item)}
              type="button"
            >
              {categoryLabels[item]}
            </button>
          ),
        )}
      </div>

      {error && (
        <div className="plugin-empty-state">
          <PackageOpen size={24} />
          <h3>插件目录未连接</h3>
          <p>{error}</p>
        </div>
      )}

      {!error && loading && (
        <div className="plugin-empty-state">
          <LoaderCircle className="spin" size={24} />
          <p>正在读取本地插件目录…</p>
        </div>
      )}

      {!error && !loading && visiblePlugins.length === 0 && (
        <div className="plugin-empty-state">
          <PackageOpen size={24} />
          <h3>没有匹配的插件</h3>
          <p>默认不预装插件。清空筛选后可从目录中显式安装所需能力。</p>
        </div>
      )}

      {!error && !loading && magpiePlugins.length > 0 && (
        <section style={{ marginBottom: 20 }}>
          <div style={{ marginBottom: 10 }}>
            <span className="eyebrow">MAGPIE INSTALLED PLUGINS</span>
            <h3 style={{ margin: '2px 0' }}>本机 Magpie 已安装插件 · {magpiePlugins.length}</h3>
          </div>
          <div className="plugin-grid">
            {magpiePlugins.map((mp) => (
              <article className="plugin-card is-installed" key={mp.spec}>
                <header>
                  <span className="plugin-glyph">
                    <Check size={16} />
                  </span>
                  <div>
                    <strong>{mp.spec}</strong>
                    <small>来自 ~/.config/magpie/plugins.json</small>
                  </div>
                  <em>Magpie</em>
                </header>
                <footer>
                  <span>{mp.addedAt ? new Date(mp.addedAt).toLocaleDateString() : '已启用'}</span>
                  <span>由 Magpie 管理</span>
                </footer>
              </article>
            ))}
          </div>
        </section>
      )}

      {!loading && visiblePlugins.length > 0 && (
        <div className="plugin-grid">
          {visiblePlugins.map((plugin) => (
            <article
              className={`plugin-card ${plugin.installed ? 'is-installed' : ''}`}
              key={plugin.id}
            >
              <header>
                <span className="plugin-glyph">
                  {plugin.installed ? <Check size={16} /> : <Blocks size={16} />}
                </span>
                <div>
                  <strong>{plugin.name}</strong>
                  <small>
                    {categoryLabels[plugin.category]} · v{plugin.version} · {plugin.publisher}
                  </small>
                </div>
                {plugin.installed && <em>已安装</em>}
              </header>
              <p>{plugin.description}</p>
              <div className="plugin-capabilities">
                {plugin.capabilities.slice(0, 3).map((capability) => (
                  <span key={capability}>{capability}</span>
                ))}
              </div>
              <footer>
                <span>{plugin.installedAt ? '写入本地配置' : '按需安装'}</span>
                <button
                  className={plugin.installed ? 'button button-ghost' : 'button button-dark'}
                  disabled={busyId === plugin.id}
                  onClick={() => togglePlugin(plugin)}
                  type="button"
                >
                  {busyId === plugin.id ? (
                    <LoaderCircle className="spin" size={13} />
                  ) : plugin.installed ? (
                    <Trash2 size={13} />
                  ) : (
                    <Download size={13} />
                  )}
                  {plugin.installed ? '卸载' : '安装'}
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
