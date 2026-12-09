import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  AppSettingsView,
  CloudProfileView,
  HistoryEntry,
  HubTab,
  LogEntry,
  PetScale,
  PetSkinId,
  PromptView,
  ProviderProbe,
  ProviderStatus,
  SpriteManifest,
  SummaryStyle,
} from '../../shared/types'
import { MarkdownView } from './MarkdownView'

const STYLES: SummaryStyle[] = ['简洁', '详细', '要点', '一句话']

const NAV_ITEMS: Array<{ id: HubTab; label: string; desc: string }> = [
  { id: 'models', label: '模型与路由', desc: '多云端 · 视觉识图 · Ollama' },
  { id: 'prompts', label: '动作与工坊', desc: 'Prompt · 自定义动作' },
  { id: 'history', label: '历史与收藏', desc: '检索 · 收藏 · 导出 MD' },
  { id: 'preferences', label: '桌宠与偏好', desc: '皮肤 · 尺寸 · 自启 · 诊断' },
]

const SKIN_OPTIONS: Array<{ id: PetSkinId; title: string; subtitle: string }> = [
  { id: 'neko', title: '星灵猫', subtitle: '紫夜星芒 · 视线跟随与摸头互动' },
  { id: 'mochi', title: '糯米团', subtitle: '薄荷灵体 · 清新圆润光环造型' },
  { id: 'shiba', title: '豆眉柴柴', subtitle: '暖金柴犬 · 白豆眉与开心吐舌' },
  { id: 'sprite', title: '原创序列帧', subtitle: '读取 pets/original/ PNG 帧包' },
]

const SCALE_OPTIONS: Array<{ id: PetScale; label: string }> = [
  { id: 'sm', label: '小巧 (85%)' },
  { id: 'md', label: '标准 (100%)' },
  { id: 'lg', label: '大号 (112%)' },
]

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

function buildMarkdownExport(items: HistoryEntry[]): string {
  const lines: string[] = [`# 桌宠 AI 历史记录导出（共 ${items.length} 条）`, '']
  for (const item of items) {
    lines.push(`## ${item.starred ? '★ ' : ''}${item.actionName} · ${formatTime(item.createdAt)}`)
    lines.push(`- **模型**：${item.providerLabel}`)
    if (item.durationMs > 0) {
      lines.push(
        `- **耗时**：${item.firstTokenMs ? `首字 ${(item.firstTokenMs / 1000).toFixed(2)}s / ` : ''}总计 ${(item.durationMs / 1000).toFixed(1)}s`,
      )
    }
    lines.push('')
    lines.push('### 输入原文')
    lines.push('```text')
    lines.push(item.sourceText)
    lines.push('```')
    lines.push('')
    lines.push('### 输出结果')
    lines.push(item.resultText)
    lines.push('', '---', '')
  }
  return lines.join('\n')
}

export function Hub({ initialTab = 'models' }: { initialTab?: HubTab }) {
  const [tab, setTab] = useState<HubTab>(initialTab)
  const [settings, setSettings] = useState<AppSettingsView | null>(null)
  const [prompts, setPrompts] = useState<PromptView[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [status, setStatus] = useState<ProviderStatus | null>(null)
  const [spriteInfo, setSpriteInfo] = useState<SpriteManifest | null>(null)
  const [logs, setLogs] = useState<LogEntry[]>([])

  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')

  const [selectedPromptId, setSelectedPromptId] = useState<string>('translate')
  const [creatingCustom, setCreatingCustom] = useState(false)
  const [customForm, setCustomForm] = useState({
    name: '',
    icon: '⚡',
    systemPrompt: '你是桌面上的高效 AI 助手。请直接输出处理后的正文，不加多余寒暄。',
    template: '请处理以下文本：\n\n{{text}}',
  })

  const [query, setQuery] = useState('')
  const [onlyStarred, setOnlyStarred] = useState(false)

  const flashToast = useCallback((msg: string) => {
    setToast(msg)
  }, [])

  const probeForSettings = useCallback(
    (s: AppSettingsView, drafts: Record<string, string>, deep = true): ProviderProbe => {
      const activeProf = s.cloudProfiles.find((p) => p.id === s.activeCloudId) ?? s.cloudProfiles[0]
      const draftKey = activeProf ? drafts[activeProf.id]?.trim() : undefined
      return {
        ollamaBaseUrl: s.ollamaBaseUrl,
        ollamaModel: s.ollamaModel,
        cloudProfileId: activeProf?.id,
        cloudBaseUrl: activeProf?.baseUrl,
        cloudModel: activeProf?.model,
        cloudApiKey: draftKey || undefined,
        deep,
      }
    },
    [],
  )

  useEffect(() => {
    let alive = true
    void (async () => {
      const [initSettings, initPrompts, initHistory, initSprite, initLogs] = await Promise.all([
        window.pet.getSettings(),
        window.pet.getPrompts(),
        window.pet.getHistory(),
        window.pet.getSpriteManifest(),
        window.pet.getLogs(),
      ])
      if (!alive) return
      setSettings(initSettings)
      setPrompts(initPrompts)
      setHistory(initHistory)
      setSpriteInfo(initSprite)
      setLogs(initLogs)

      const nextStatus = await window.pet.checkProviders(probeForSettings(initSettings, {}, true))
      if (!alive) return
      setStatus(nextStatus)
    })()

    const offTab = window.pet.onHubTab((nextTab) => setTab(nextTab))
    const offHistory = window.pet.onHistoryChanged((items) => setHistory(items))
    const offSettings = window.pet.onSettingsChanged((next) => setSettings(next))

    return () => {
      alive = false
      offTab()
      offHistory()
      offSettings()
    }
  }, [probeForSettings])

  useEffect(() => {
    if (tab === 'preferences') {
      void window.pet.getLogs().then(setLogs)
      void window.pet.getSpriteManifest().then(setSpriteInfo)
    }
  }, [tab])

  const activeProfile: CloudProfileView | undefined = useMemo(() => {
    if (!settings) return undefined
    return settings.cloudProfiles.find((p) => p.id === settings.activeCloudId) ?? settings.cloudProfiles[0]
  }, [settings])

  function updateActiveProfileLocal(patch: Partial<CloudProfileView>) {
    if (!settings || !activeProfile) return
    setSettings({
      ...settings,
      cloudProfiles: settings.cloudProfiles.map((p) =>
        p.id === activeProfile.id ? { ...p, ...patch } : p,
      ),
    })
  }

  async function handleDetect() {
    if (!settings || busy) return
    setBusy(true)
    flashToast('正在检测模型连通性…')
    try {
      const res = await window.pet.checkProviders(probeForSettings(settings, keyDrafts, true))
      setStatus(res)
      flashToast('连通性检测完成')
    } catch (err) {
      flashToast(err instanceof Error ? err.message : '检测失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveModels() {
    if (!settings || !activeProfile || busy) return
    setBusy(true)
    try {
      const draftKey = keyDrafts[activeProfile.id]
      const saved = await window.pet.saveSettings({
        routeMode: settings.routeMode,
        enableFallback: settings.enableFallback,
        shortTextLimit: settings.shortTextLimit,
        ollamaBaseUrl: settings.ollamaBaseUrl,
        ollamaModel: settings.ollamaModel,
        activeCloudId: settings.activeCloudId,
        visionChannel: settings.visionChannel,
        visionModel: settings.visionModel,
        cloudProfile: {
          id: activeProfile.id,
          name: activeProfile.name,
          baseUrl: activeProfile.baseUrl,
          model: activeProfile.model,
          apiKey: draftKey && draftKey.trim().length > 0 ? draftKey.trim() : undefined,
        },
      })
      await window.pet.dismissSetup()
      setSettings(saved)
      setKeyDrafts((prev) => ({ ...prev, [activeProfile.id]: '' }))
      const nextStatus = await window.pet.checkProviders(probeForSettings(saved, {}, true))
      setStatus(nextStatus)
      flashToast('模型、路由与识图通道配置已保存')
    } catch (err) {
      flashToast(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleClearSavedKey() {
    if (!settings || !activeProfile || busy) return
    setBusy(true)
    try {
      const saved = await window.pet.saveSettings({
        cloudProfile: {
          id: activeProfile.id,
          apiKey: '',
        },
      })
      setSettings(saved)
      setKeyDrafts((prev) => ({ ...prev, [activeProfile.id]: '' }))
      setStatus(await window.pet.checkProviders(probeForSettings(saved, {}, false)))
      flashToast(`已清除 ${activeProfile.name} 的本地保存密钥`)
    } finally {
      setBusy(false)
    }
  }

  async function handleSelectPreset(profileId: string) {
    if (!settings) return
    const next = { ...settings, activeCloudId: profileId }
    setSettings(next)
    setStatus(await window.pet.checkProviders(probeForSettings(next, keyDrafts, false)))
  }

  const selectedPrompt = useMemo(
    () => prompts.find((p) => p.id === selectedPromptId) ?? prompts[0],
    [prompts, selectedPromptId],
  )

  function updatePromptLocal(id: string, patch: Partial<PromptView>) {
    setPrompts((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  async function handleSavePrompt() {
    if (!selectedPrompt) return
    try {
      let next: PromptView[]
      if (selectedPrompt.builtin) {
        next = await window.pet.savePrompt(
          selectedPrompt.id,
          selectedPrompt.template,
          selectedPrompt.systemPrompt,
        )
      } else {
        next = await window.pet.saveCustomAction({
          id: selectedPrompt.id,
          name: selectedPrompt.name,
          icon: selectedPrompt.icon,
          enabled: selectedPrompt.enabled,
          systemPrompt: selectedPrompt.systemPrompt,
          template: selectedPrompt.template,
        })
      }
      setPrompts(next)
      flashToast(`已保存「${selectedPrompt.name}」`)
    } catch (err) {
      flashToast(err instanceof Error ? err.message : '保存 Prompt 失败')
    }
  }

  async function handleResetPrompt() {
    if (!selectedPrompt?.builtin) return
    const next = await window.pet.resetPrompt(selectedPrompt.id)
    setPrompts(next)
    flashToast(`「${selectedPrompt.name}」已恢复默认模板`)
  }

  async function handleCreateCustomAction() {
    try {
      const next = await window.pet.saveCustomAction({
        name: customForm.name,
        icon: customForm.icon,
        systemPrompt: customForm.systemPrompt,
        template: customForm.template,
        enabled: true,
      })
      setPrompts(next)
      const newest = next[next.length - 1]
      if (newest) setSelectedPromptId(newest.id)
      setCreatingCustom(false)
      setCustomForm({
        name: '',
        icon: '⚡',
        systemPrompt: '你是桌面上的高效 AI 助手。请直接输出处理后的正文，不加多余寒暄。',
        template: '请处理以下文本：\n\n{{text}}',
      })
      flashToast('已创建自定义动作')
    } catch (err) {
      flashToast(err instanceof Error ? err.message : '创建失败')
    }
  }

  async function handleDeleteCustomAction(id: string) {
    const next = await window.pet.deleteCustomAction(id)
    setPrompts(next)
    setSelectedPromptId(next[0]?.id ?? 'translate')
    flashToast('已删除自定义动作')
  }

  async function handleSavePreferences() {
    if (!settings || busy) return
    setBusy(true)
    try {
      const saved = await window.pet.saveSettings({
        petSkin: settings.petSkin,
        petScale: settings.petScale,
        clipboardEnabled: settings.clipboardEnabled,
        imageClipboardEnabled: settings.imageClipboardEnabled,
        minClipboardChars: settings.minClipboardChars,
        menuAutoHideSec: settings.menuAutoHideSec,
        launchAtLogin: settings.launchAtLogin,
        targetLang: settings.targetLang,
        secondaryLang: settings.secondaryLang,
        summaryStyle: settings.summaryStyle,
      })
      setSettings(saved)
      flashToast('偏好设置已生效')
    } catch (err) {
      flashToast(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  const starredCount = useMemo(() => history.filter((i) => i.starred).length, [history])

  const filteredHistory = useMemo(() => {
    const q = query.trim().toLowerCase()
    return history.filter((item) => {
      if (onlyStarred && !item.starred) return false
      if (!q) return true
      return (
        item.actionName.toLowerCase().includes(q) ||
        item.sourceText.toLowerCase().includes(q) ||
        item.resultText.toLowerCase().includes(q) ||
        item.providerLabel.toLowerCase().includes(q)
      )
    })
  }, [history, query, onlyStarred])

  async function handleExportList() {
    if (filteredHistory.length === 0) return
    const md = buildMarkdownExport(filteredHistory)
    const ok = await window.pet.exportMarkdown(
      md,
      `桌宠AI记录-${new Date().toISOString().slice(0, 10)}.md`,
    )
    if (ok) flashToast('已导出为 Markdown 文档')
  }

  if (!settings) {
    return (
      <div className="hub-loading">
        <span>正在载入控制台…</span>
      </div>
    )
  }

  const ollamaModels = status?.ollamaModels ?? []
  const ollamaOptions = ollamaModels.includes(settings.ollamaModel)
    ? ollamaModels
    : [settings.ollamaModel, ...ollamaModels]
  const cloudModels = status?.cloudModels ?? []

  return (
    <div className="hub-shell">
      <aside className="hub-sidebar">
        <div className="hub-brand">
          <div className="hub-logo">✦</div>
          <div>
            <h1>桌宠 AI</h1>
            <p>智能桌面助手 v0.3</p>
          </div>
        </div>

        <nav className="hub-nav" aria-label="控制台分页">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`hub-nav-item${tab === item.id ? ' is-active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <strong>{item.label}</strong>
              <span>{item.desc}</span>
            </button>
          ))}
        </nav>

        <div className="hub-side-footer">
          <div className="mini-status">
            <i className={`dot ${status?.ollama || status?.cloudReachable ? 'is-ok' : 'is-warn'}`} />
            <span>
              {status?.ollama && status?.cloudReachable
                ? '本地 + 云端双通道就绪'
                : status?.cloudReachable
                  ? `云端就绪 (${status.activeCloudName})`
                  : status?.ollama
                    ? '本地 Ollama 就绪'
                    : '待配置模型'}
            </span>
          </div>
        </div>
      </aside>

      <main className="hub-main">
        {toast && (
          <div className="hub-toast" role="status">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast('')}>
              ✕
            </button>
          </div>
        )}

        {tab === 'models' && activeProfile && (
          <div className="hub-pane">
            <header className="pane-head">
              <div>
                <h2>模型与智能路由</h2>
                <p>支持多云端服务商独立加密存钥、本地/云端智能故障回退，以及多模态识图独立通道。</p>
              </div>
              <div className="pane-actions">
                <button type="button" disabled={busy} onClick={() => void handleDetect()}>
                  {busy ? '检测中…' : '深度连通检测'}
                </button>
                <button type="button" className="primary" disabled={busy} onClick={() => void handleSaveModels()}>
                  保存配置
                </button>
              </div>
            </header>

            <div className="status-grid">
              <div className={`status-card ${status ? (status.ollama ? 'is-ok' : 'is-bad') : ''}`}>
                <div className="status-card-top">
                  <strong>本地 Ollama</strong>
                  <span>{settings.ollamaModel}</span>
                </div>
                <p>{status?.ollamaMessage ?? '检测中…'}</p>
              </div>
              <div className={`status-card ${status ? (status.cloudReachable ? 'is-ok' : 'is-bad') : ''}`}>
                <div className="status-card-top">
                  <strong>云端 · {activeProfile.name}</strong>
                  <span>{activeProfile.model}</span>
                </div>
                <p>{status?.cloudMessage ?? '检测中…'}</p>
              </div>
            </div>

            <section className="hub-card">
              <h3>智能路由策略</h3>
              <div className="form-grid-3">
                <label>
                  路由模式
                  <select
                    value={settings.routeMode}
                    onChange={(e) =>
                      setSettings({ ...settings, routeMode: e.target.value as AppSettingsView['routeMode'] })
                    }
                  >
                    <option value="auto">自动分流（短文本本地 / 长文本云端）</option>
                    <option value="cloud">优先云端 API</option>
                    <option value="ollama">优先本地 Ollama</option>
                  </select>
                </label>

                <label>
                  本地优先字数上限（{settings.shortTextLimit} 字）
                  <input
                    type="range"
                    min={100}
                    max={3000}
                    step={100}
                    value={settings.shortTextLimit}
                    disabled={settings.routeMode !== 'auto'}
                    onChange={(e) => setSettings({ ...settings, shortTextLimit: Number(e.target.value) })}
                  />
                </label>

                <label className="switch-row">
                  <span>主通道失败时自动回退备用通道</span>
                  <input
                    type="checkbox"
                    checked={settings.enableFallback}
                    onChange={(e) => setSettings({ ...settings, enableFallback: e.target.checked })}
                  />
                </label>
              </div>
            </section>

            <section className="hub-card">
              <div className="card-head-row">
                <h3>云端服务商配置（多预设独立保存）</h3>
                <span className="key-badge">
                  {activeProfile.hasApiKey
                    ? activeProfile.fromEnv
                      ? activeProfile.apiKeyMasked
                      : `已加密存储 (${activeProfile.apiKeyMasked})`
                    : '未配置密钥'}
                </span>
              </div>

              <div className="preset-pills" role="tablist" aria-label="云端预设切换">
                {settings.cloudProfiles.map((prof) => (
                  <button
                    key={prof.id}
                    type="button"
                    className={`preset-pill${prof.id === activeProfile.id ? ' is-active' : ''}`}
                    onClick={() => void handleSelectPreset(prof.id)}
                  >
                    <span>{prof.name}</span>
                    {prof.hasApiKey && <i className="pill-dot" title="已配置密钥" />}
                  </button>
                ))}
              </div>

              <div className="form-grid-2">
                <label>
                  Base URL（OpenAI 兼容）
                  <input
                    value={activeProfile.baseUrl}
                    onChange={(e) => updateActiveProfileLocal({ baseUrl: e.target.value })}
                  />
                </label>

                <label>
                  模型名称
                  <input
                    list="cloud-model-datalist"
                    value={activeProfile.model}
                    onChange={(e) => updateActiveProfileLocal({ model: e.target.value })}
                  />
                  <datalist id="cloud-model-datalist">
                    {cloudModels.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </label>
              </div>

              <label>
                <span className="label-between">
                  <span>API Key（使用 Windows DPAPI 本机加密，不会上传仓库）</span>
                  {activeProfile.hasApiKey && !activeProfile.fromEnv && (
                    <button type="button" className="textish" onClick={() => void handleClearSavedKey()}>
                      清除已存密钥
                    </button>
                  )}
                </span>
                <input
                  type="password"
                  value={keyDrafts[activeProfile.id] ?? ''}
                  placeholder={
                    activeProfile.hasApiKey
                      ? `当前已生效：${activeProfile.apiKeyMasked}（留空保持不变，输入新值则覆盖）`
                      : '粘贴 sk-... 密钥后点右上角「保存配置」'
                  }
                  onChange={(e) =>
                    setKeyDrafts((prev) => ({ ...prev, [activeProfile.id]: e.target.value }))
                  }
                />
              </label>
            </section>

            <section className="hub-card">
              <h3>多模态截图识图专用通道（Ctrl+Alt+S / 剪贴板图片）</h3>
              <div className="form-grid-2">
                <label>
                  识图服务通道（当文本主模型如 DeepSeek 不支持图片时，可单独指定视觉通道）
                  <select
                    value={settings.visionChannel}
                    onChange={(e) => setSettings({ ...settings, visionChannel: e.target.value })}
                  >
                    <option value="follow">跟随当前主路由通道</option>
                    <option value="ollama">本地 Ollama 视觉模型</option>
                    {settings.cloudProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        云端 · {p.name} {p.hasApiKey ? '（已配密钥）' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  识图专用模型名（留空则使用所选通道的模型）
                  <input
                    value={settings.visionModel}
                    placeholder="例如 gpt-4o-mini / Qwen/Qwen2.5-VL-72B-Instruct / minicpm-v"
                    onChange={(e) => setSettings({ ...settings, visionModel: e.target.value })}
                  />
                </label>
              </div>
            </section>

            <section className="hub-card">
              <h3>本地 Ollama 配置</h3>
              <div className="form-grid-2">
                <label>
                  Ollama API 地址
                  <input
                    value={settings.ollamaBaseUrl}
                    onChange={(e) => setSettings({ ...settings, ollamaBaseUrl: e.target.value })}
                  />
                </label>
                <label>
                  本地模型
                  {ollamaModels.length > 0 ? (
                    <select
                      value={settings.ollamaModel}
                      onChange={(e) => setSettings({ ...settings, ollamaModel: e.target.value })}
                    >
                      {ollamaOptions.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={settings.ollamaModel}
                      placeholder="qwen2.5:7b"
                      onChange={(e) => setSettings({ ...settings, ollamaModel: e.target.value })}
                    />
                  )}
                </label>
              </div>
            </section>
          </div>
        )}

        {tab === 'prompts' && (
          <div className="hub-pane">
            <header className="pane-head">
              <div>
                <h2>动作与 Prompt 工坊</h2>
                <p>自由定制内置动作或新建专属快捷指令，保存后在剪贴板菜单中即时生效。</p>
              </div>
              <div className="pane-actions">
                <button type="button" className="primary" onClick={() => setCreatingCustom(true)}>
                  + 新建自定义动作
                </button>
              </div>
            </header>

            <div className="workshop-layout">
              <div className="workshop-list">
                {prompts.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`workshop-item${!creatingCustom && item.id === selectedPrompt?.id ? ' is-active' : ''}`}
                    onClick={() => {
                      setCreatingCustom(false)
                      setSelectedPromptId(item.id)
                    }}
                  >
                    <span className="workshop-icon">{item.icon}</span>
                    <div className="workshop-meta">
                      <strong>{item.name}</strong>
                      <span>
                        {item.builtin
                          ? item.customized
                            ? '内置 · 已定制'
                            : '内置默认'
                          : item.enabled
                            ? '自定义 · 已启用'
                            : '自定义 · 已停用'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="hub-card workshop-editor">
                {creatingCustom ? (
                  <>
                    <h3>新建自定义剪贴板动作</h3>
                    <div className="form-grid-2">
                      <label>
                        动作名称（显示在快捷菜单）
                        <input
                          value={customForm.name}
                          placeholder="例如：提取待办 / 转成表格 / 写单测"
                          onChange={(e) => setCustomForm({ ...customForm, name: e.target.value })}
                        />
                      </label>
                      <label>
                        图标单字或符号
                        <input
                          value={customForm.icon}
                          maxLength={4}
                          onChange={(e) => setCustomForm({ ...customForm, icon: e.target.value })}
                        />
                      </label>
                    </div>
                    <label>
                      System Prompt（角色设定）
                      <textarea
                        rows={2}
                        value={customForm.systemPrompt}
                        onChange={(e) => setCustomForm({ ...customForm, systemPrompt: e.target.value })}
                      />
                    </label>
                    <label>
                      User Prompt 模板（使用 {'{{text}}'} 代表复制的文本）
                      <textarea
                        rows={6}
                        value={customForm.template}
                        onChange={(e) => setCustomForm({ ...customForm, template: e.target.value })}
                      />
                    </label>
                    <div className="editor-bar">
                      <span className="var-hint">
                        支持变量：{'{{text}}'} {'{{target_lang}}'} {'{{style}}'}
                      </span>
                      <div className="pane-actions">
                        <button type="button" onClick={() => setCreatingCustom(false)}>
                          取消
                        </button>
                        <button type="button" className="primary" onClick={() => void handleCreateCustomAction()}>
                          创建动作
                        </button>
                      </div>
                    </div>
                  </>
                ) : selectedPrompt ? (
                  <>
                    <div className="card-head-row">
                      <h3>
                        {selectedPrompt.icon} {selectedPrompt.name}
                      </h3>
                      <div className="pane-actions">
                        {selectedPrompt.builtin && selectedPrompt.customized && (
                          <button type="button" onClick={() => void handleResetPrompt()}>
                            恢复默认
                          </button>
                        )}
                        {!selectedPrompt.builtin && (
                          <button
                            type="button"
                            className="btn-danger"
                            onClick={() => void handleDeleteCustomAction(selectedPrompt.id)}
                          >
                            删除动作
                          </button>
                        )}
                        <button type="button" className="primary" onClick={() => void handleSavePrompt()}>
                          保存修改
                        </button>
                      </div>
                    </div>

                    {!selectedPrompt.builtin && (
                      <div className="form-grid-3">
                        <label>
                          动作名称
                          <input
                            value={selectedPrompt.name}
                            onChange={(e) => updatePromptLocal(selectedPrompt.id, { name: e.target.value })}
                          />
                        </label>
                        <label>
                          图标
                          <input
                            value={selectedPrompt.icon}
                            maxLength={4}
                            onChange={(e) => updatePromptLocal(selectedPrompt.id, { icon: e.target.value })}
                          />
                        </label>
                        <label className="switch-row">
                          <span>在剪贴板菜单中显示</span>
                          <input
                            type="checkbox"
                            checked={selectedPrompt.enabled}
                            onChange={(e) => updatePromptLocal(selectedPrompt.id, { enabled: e.target.checked })}
                          />
                        </label>
                      </div>
                    )}

                    <label>
                      System Prompt
                      <textarea
                        rows={3}
                        value={selectedPrompt.systemPrompt}
                        onChange={(e) => updatePromptLocal(selectedPrompt.id, { systemPrompt: e.target.value })}
                      />
                    </label>

                    <label>
                      <span className="label-between">
                        <span>Prompt 模板</span>
                        <span className="var-chips">
                          {(['{{text}}', '{{target_lang}}', '{{style}}'] as const).map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              className="chip-btn"
                              onClick={() =>
                                updatePromptLocal(selectedPrompt.id, {
                                  template: `${selectedPrompt.template}${chip}`,
                                })
                              }
                            >
                              + {chip}
                            </button>
                          ))}
                        </span>
                      </span>
                      <textarea
                        rows={7}
                        value={selectedPrompt.template}
                        onChange={(e) => updatePromptLocal(selectedPrompt.id, { template: e.target.value })}
                      />
                    </label>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="hub-pane">
            <header className="pane-head">
              <div>
                <h2>历史记录与收藏（{history.length}）</h2>
                <p>支持星标收藏重要回复、导出为本地 Markdown 文档，或重新投送到桌宠气泡继续追问。</p>
              </div>
              <div className="pane-actions">
                <input
                  className="search-input"
                  value={query}
                  placeholder="搜索原文、结果或模型…"
                  onChange={(e) => setQuery(e.target.value)}
                />
                {filteredHistory.length > 0 && (
                  <button type="button" onClick={() => void handleExportList()}>
                    导出 Markdown
                  </button>
                )}
              </div>
            </header>

            <div className="filter-bar">
              <div className="preset-pills">
                <button
                  type="button"
                  className={`preset-pill${!onlyStarred ? ' is-active' : ''}`}
                  onClick={() => setOnlyStarred(false)}
                >
                  全部 ({history.length})
                </button>
                <button
                  type="button"
                  className={`preset-pill${onlyStarred ? ' is-active' : ''}`}
                  onClick={() => setOnlyStarred(true)}
                >
                  ★ 已收藏 ({starredCount})
                </button>
              </div>

              {history.length > 0 && (
                <div className="pane-actions">
                  {starredCount > 0 && history.length > starredCount && (
                    <button
                      type="button"
                      className="btn-sm"
                      onClick={() => void window.pet.clearHistory(true).then(setHistory)}
                    >
                      仅清理未收藏
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-sm btn-danger"
                    onClick={() => void window.pet.clearHistory(false).then(setHistory)}
                  >
                    清空全部
                  </button>
                </div>
              )}
            </div>

            {filteredHistory.length === 0 ? (
              <div className="hub-empty">
                <p>{query || onlyStarred ? '没有匹配的记录。' : '还没有生成记录，复制一段文字或按 Ctrl+Alt+S 截屏试试吧！'}</p>
              </div>
            ) : (
              <div className="history-list">
                {filteredHistory.map((item) => (
                  <article key={item.id} className="hub-card history-card">
                    <div className="history-head">
                      <div className="history-badges">
                        <button
                          type="button"
                          className={`btn-sm${item.starred ? ' is-active' : ' btn-ghost'}`}
                          title={item.starred ? '取消收藏' : '收藏'}
                          onClick={() => void window.pet.toggleStarHistory(item.id).then(setHistory)}
                        >
                          {item.starred ? '★ 已收藏' : '☆ 收藏'}
                        </button>
                        <span className="action-tag">{item.actionName}</span>
                        <span className="model-tag">{item.providerLabel}</span>
                        {item.durationMs > 0 && (
                          <span className="time-tag">
                            {item.firstTokenMs ? `首字 ${(item.firstTokenMs / 1000).toFixed(2)}s · ` : ''}
                            {(item.durationMs / 1000).toFixed(1)}s
                          </span>
                        )}
                        <span className="time-tag">{formatTime(item.createdAt)}</span>
                      </div>
                      <div className="pane-actions">
                        <button
                          type="button"
                          className="btn-sm"
                          onClick={() => void window.pet.showHistoryInBubble(item.id)}
                        >
                          在气泡中打开
                        </button>
                        <button
                          type="button"
                          className="btn-sm"
                          onClick={() => {
                            void window.pet.copyText(item.resultText)
                            flashToast('已复制结果到剪贴板')
                          }}
                        >
                          复制
                        </button>
                        <button
                          type="button"
                          className="btn-sm btn-ghost"
                          onClick={() => void window.pet.deleteHistory(item.id).then(setHistory)}
                        >
                          删除
                        </button>
                      </div>
                    </div>
                    <div className="history-source-row">
                      {item.imageThumbnail && (
                        <img src={item.imageThumbnail} alt="历史截图" className="history-thumb" />
                      )}
                      <div className="history-source">原文：{item.sourceText}</div>
                    </div>
                    <div className="history-result">
                      <MarkdownView text={item.resultText} />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'preferences' && (
          <div className="hub-pane">
            <header className="pane-head">
              <div>
                <h2>桌宠外观与系统偏好</h2>
                <p>切换桌宠形象与尺寸、配置图文剪贴板监听、双向翻译语种与开机自启。</p>
              </div>
              <div className="pane-actions">
                <button
                  type="button"
                  onClick={() => {
                    void window.pet.resetPetPosition()
                    flashToast('桌宠已重置回主显示器右下角')
                  }}
                >
                  重置桌宠位置
                </button>
                <button type="button" className="primary" disabled={busy} onClick={() => void handleSavePreferences()}>
                  保存偏好
                </button>
              </div>
            </header>

            <section className="hub-card">
              <div className="card-head-row">
                <h3>桌宠角色形象与尺寸</h3>
                <div className="preset-pills">
                  {SCALE_OPTIONS.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      className={`preset-pill${settings.petScale === sc.id ? ' is-active' : ''}`}
                      onClick={() => setSettings({ ...settings, petScale: sc.id })}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="skin-grid">
                {SKIN_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`skin-card${settings.petSkin === opt.id ? ' is-active' : ''}`}
                    onClick={() => setSettings({ ...settings, petSkin: opt.id })}
                  >
                    <strong>{opt.title}</strong>
                    <span>{opt.subtitle}</span>
                    {opt.id === 'sprite' && (
                      <small className={spriteInfo?.available ? 'ok-text' : 'muted-text'}>
                        {spriteInfo?.available
                          ? `已检测到素材 (${spriteInfo.frames.idle.length} 帧待机)`
                          : '未检测到 pets/original/，自动回退星灵猫'}
                      </small>
                    )}
                  </button>
                ))}
              </div>
            </section>

            <section className="hub-card">
              <h3>剪贴板监听、防打扰与系统启动</h3>
              <div className="form-grid-3">
                <label className="switch-row">
                  <span>自动监听文本剪贴板</span>
                  <input
                    type="checkbox"
                    checked={settings.clipboardEnabled}
                    onChange={(e) => setSettings({ ...settings, clipboardEnabled: e.target.checked })}
                  />
                </label>

                <label className="switch-row">
                  <span>自动响应截图剪贴板</span>
                  <input
                    type="checkbox"
                    checked={settings.imageClipboardEnabled}
                    onChange={(e) => setSettings({ ...settings, imageClipboardEnabled: e.target.checked })}
                  />
                </label>

                <label className="switch-row">
                  <span>登录 Windows 时自动启动</span>
                  <input
                    type="checkbox"
                    checked={settings.launchAtLogin}
                    onChange={(e) => setSettings({ ...settings, launchAtLogin: e.target.checked })}
                  />
                </label>
              </div>

              <div className="form-grid-2">
                <label>
                  自动触发最少字数
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={settings.minClipboardChars}
                    onChange={(e) => setSettings({ ...settings, minClipboardChars: Number(e.target.value) })}
                  />
                </label>

                <label>
                  菜单自动收起秒数（0 为常驻）
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={settings.menuAutoHideSec}
                    onChange={(e) => setSettings({ ...settings, menuAutoHideSec: Number(e.target.value) })}
                  />
                </label>
              </div>
            </section>

            <section className="hub-card">
              <h3>智能双向翻译与总结默认项</h3>
              <div className="form-grid-3">
                <label>
                  首选翻译目标语言
                  <input
                    value={settings.targetLang}
                    onChange={(e) => setSettings({ ...settings, targetLang: e.target.value })}
                  />
                </label>
                <label>
                  互译第二语言（复制首选语种时自动译为此语言）
                  <input
                    value={settings.secondaryLang}
                    onChange={(e) => setSettings({ ...settings, secondaryLang: e.target.value })}
                  />
                </label>
                <label>
                  默认总结风格
                  <select
                    value={settings.summaryStyle}
                    onChange={(e) =>
                      setSettings({ ...settings, summaryStyle: e.target.value as SummaryStyle })
                    }
                  >
                    {STYLES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            <section className="hub-card">
              <h3>全局快捷键与运行诊断日志</h3>
              <div className="hotkey-row">
                <span>
                  <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Space</kbd> 剪贴板动作菜单
                </span>
                <span>
                  <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>S</kbd> 框选屏幕识图
                </span>
                <span>
                  <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Space</kbd> 桌宠自由提问
                </span>
                <span>右键点击桌宠：番茄专注计时 / 一键换装 / 免打扰</span>
              </div>
              {logs.length > 0 && (
                <pre className="log-box">
                  {logs
                    .slice(-20)
                    .map((l) => `[${l.at.slice(11, 19)}] ${l.level.toUpperCase()} ${l.message}`)
                    .join('\n')}
                </pre>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  )
}
