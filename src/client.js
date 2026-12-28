window.__ModuleLoader__.load({
  id: 'codex-dsh-bridge',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    async function request(operation, args = {}) {
      const r = await fetch('api/codex-dsh-bridge', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dsh-bridge': '1' },
        body: JSON.stringify({ operation, args }),
      })
      if (!r.headers.get('content-type')?.includes('json')) throw Error('DSH Bridge · HTTP ' + r.status)
      const data = await r.json()
      if (!r.ok) throw Error(data.error)
      return data
    }
    const flex = { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }
    const row = {
      ...flex,
      justifyContent: 'space-between',
      padding: '8px 0',
      borderBottom: '1px solid color-mix(in srgb, currentColor 10%, transparent)',
    }
    const field = {
      font: 'inherit',
      color: 'inherit',
      background: 'transparent',
      border: '1px solid color-mix(in srgb,currentColor 18%,transparent)',
      padding: '6px 10px',
      borderRadius: 9,
      maxWidth: '100%',
    }
    const muted = { fontSize: 12, opacity: 0.62, overflowWrap: 'anywhere' }
    const option = (id, label) =>
      h('option', { key: id, value: id, style: { color: 'CanvasText', background: 'Canvas' } }, label)
    const button = (label, onClick, active = false, disabled = false) =>
      h(
        'button',
        {
          type: 'button',
          onClick,
          disabled,
          style: {
            ...field,
            cursor: 'pointer',
            background: active ? '#2b60df' : 'transparent',
            color: active ? 'white' : 'inherit',
            opacity: disabled ? 0.55 : 1,
          },
        },
        label,
      )
    function Settings() {
      const en = !(document.documentElement.lang || navigator.language).startsWith('zh')
      const t = (cn, eng) => (en ? eng : cn)
      const [data, setData] = React.useState(null),
        [tab, setTab] = React.useState(0),
        [msg, setMsg] = React.useState(''),
        [jobs, setJobs] = React.useState([]),
        [busy, setBusy] = React.useState(false)
      const run = async (fn) => {
        setMsg('')
        setBusy(true)
        try {
          await fn()
        } catch (e) {
          setMsg('⚠ ' + e.message)
        } finally {
          setBusy(false)
        }
      }
      function load() {
        return run(async () => {
          const d = await request('models')
          for (const m of d.models) d.config.preferences[m.id] ??= { enabled: true }
          setData(d)
          if (d.failures.length) setMsg('⚠ ' + d.failures.join(' · '))
        })
      }
      React.useEffect(() => {
        load()
      }, [])
      React.useEffect(() => {
        if (tab !== 1) return
        let mounted = true
        const refresh = () =>
          request('tasks')
            .then((v) => {
              if (mounted) setJobs(v)
            })
            .catch((e) => setMsg(e.message))
        refresh()
        const timer = setInterval(refresh, 1200)
        return () => {
          mounted = false
          clearInterval(timer)
        }
      }, [tab])
      const c = data?.config
      const update = (patch) => {
        setMsg('')
        setData({ ...data, config: { ...c, ...patch } })
      }
      const modeNames = new Map([
        ['standard', t('标准模式', 'Standard mode')],
        ['chat', t('聊天模式', 'Chat mode')],
        ['ptc', t('PTC 模式', 'PTC mode')],
        ['minimal', t('极简模式', 'Minimal mode')],
        ['cordis', t('创造模式', 'Creator mode')],
      ])
      const roster = data?.modes ?? []
      const modeLabel = (id) => roster.find((p) => p.id === id)?.name || modeNames.get(id) || id
      const content = []
      if (tab === 0 && data) {
        const enabled = data.models.filter((m) => c.preferences[m.id].enabled)
        const choices = enabled.map((m) => option(m.id, m.id))
        if (c.defaultModel && !enabled.some((m) => m.id === c.defaultModel))
          choices.push(option(c.defaultModel, '⚠ ' + c.defaultModel))
        const modeChoices = roster.map((p) => option(p.id, modeLabel(p.id)))
        if (c.defaultMode && !roster.some((p) => p.id === c.defaultMode))
          modeChoices.push(option(c.defaultMode, '⚠ ' + c.defaultMode + t('（不可用）', ' (unavailable)')))
        const strategies = [
          ['manual', t('手动派发', 'Manual'), t('仅在用户明确要求使用 DSH 时派发任务。', 'Dispatch only when you explicitly request DSH.')],
          ['smart', t('智能派发（推荐）', 'Smart (recommended)'), t('由 Codex 根据任务复杂度、可并行性及模型能力自主决定是否使用 DSH。', 'Codex considers complexity, parallel work and model capabilities.')],
          ['required', t('强制协作', 'Required collaboration'), t('开发时由 DSH 承担编码或简单任务，Codex 负责主审与最终验收。', 'DSH handles coding or simple tasks. Codex leads review and verification.')],
        ]
        content.push(
          h('fieldset', { style: { border: 0, borderBottom: row.borderBottom, padding: '4px 0 12px', margin: '14px 0 6px', minWidth: 0 } },
            h('legend', { style: { fontWeight: 700, padding: 0, fontSize: 16 } }, t('任务派发策略', 'Dispatch policy')),
            ...strategies.map(([id, label, help]) =>
              h('label', { key: id, style: { display: 'flex', gap: 10, padding: '7px 0', cursor: 'pointer', alignItems: 'flex-start' } },
                h('input', { type: 'radio', name: 'dispatchPolicy', value: id,
                  checked: (c.dispatchPolicy ?? 'smart') === id, onChange: () => update({ dispatchPolicy: id }),
                  style: { margin: '2px 0 0', width: 18, height: 18, flexShrink: 0, accentColor: 'currentColor', color: 'inherit' } }),
                h('span', null, h('strong', null, label),
                  h('span', { style: { ...muted, display: 'block', marginTop: 4, fontSize: 13 } }, help)),
              )),
          ),
          h(
            'div',
            { style: row },
            t('默认派发模型', 'Default model'),
            h(
              'select',
              {
                style: { ...field, maxWidth: '100%' },
                value: c.defaultModel || '',
                onChange: (e) => update({ defaultModel: e.target.value || null }),
              },
              option('', t('由 Codex 选择', 'Let Codex choose')),
              ...choices,
            ),
          ),
          h(
            'label',
            { style: row },
            t('默认派发模式', 'Default mode'),
            h(
              'select',
              {
                style: field,
                value: c.defaultMode ?? '',
                disabled: !roster.length && !c.defaultMode,
                onChange: (e) => update({ defaultMode: e.target.value || null }),
              },
              option('', t('由 Codex 选择', 'Let Codex choose')),
              ...modeChoices,
            ),
          ),
          h(
            'div',
            { style: row },
            t('最大并行任务数', 'Parallel limit'),
            h('input', {
              type: 'number',
              min: 1,
              max: 32,
              value: c.parallel || '',
              style: { ...field, width: 82 },
              onChange: (e) => update({ parallel: Number(e.target.value) }),
            }),
          ),
          h(
            'div',
            { style: { ...muted, marginTop: 10 } },
            t(
              '模型、模式和推理强度依次采用用户指定、Codex 选择、面板默认值。接续任务沿用原模式。',
              'Model, mode and effort prefer user choices, then Codex, then panel defaults. Continuations keep their mode.',
            ),
          ),
        )
        for (const provider of new Set(data.models.map((m) => m.provider))) {
          const group = data.models.filter((m) => m.provider === provider)
          content.push(h('div', { style: { fontWeight: 650, marginTop: 13 } }, group[0].group))
          for (const m of group) {
            const p = c.preferences[m.id]
            const set = (patch) => update({ preferences: { ...c.preferences, [m.id]: { ...p, ...patch } } })
            content.push(
              h(
                'div',
                { style: row },
                h(
                  'div',
                  { style: { flex: '1 1 160px', minWidth: 0 }, title: m.description || m.name },
                  h(
                    'div',
                    {},
                    m.name,
                    m.badge
                      ? h('span', { style: { color: '#5681ef', fontSize: 12, marginLeft: 8 } }, m.badge)
                      : null,
                  ),
                  h('div', { style: muted }, m.id),
                ),
                h(
                  'select',
                  {
                    'aria-label': m.id + ' effort',
                    style: field,
                    disabled: !p.enabled || !m.efforts.length,
                    value: p.effort || '',
                    onChange: (e) => set({ effort: e.target.value || undefined }),
                  },
                  option('', t('默认', 'Default') + (m.defaultEffort ? ' · ' + m.defaultEffort : '')),
                  ...m.efforts.map((v) => option(v, v)),
                  ...(p.effort && !m.efforts.includes(p.effort) ? [option(p.effort, '⚠ ' + p.effort)] : []),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    role: 'switch',
                    'aria-label': m.id,
                    'aria-checked': p.enabled,
                    onClick: () => set({ enabled: !p.enabled }),
                    style: {
                      width: 36,
                      height: 21,
                      borderRadius: 15,
                      background: p.enabled ? '#3372ec' : '#9aa3af',
                      border: 0,
                      padding: 3,
                      cursor: 'pointer',
                    },
                  },
                  h('span', {
                    style: {
                      display: 'block',
                      width: 15,
                      height: 15,
                      borderRadius: 20,
                      background: 'white',
                      marginLeft: p.enabled ? 15 : 0,
                    },
                  }),
                ),
              ),
            )
          }
        }
        if (!data.models.length)
          content.push(h('p', {}, t('请先在 DSH 中配置模型。', 'Configure models in DSH first.')))
      }
      if (tab === 1) {
        if (!jobs.length) content.push(h('p', { style: muted }, t('暂无任务', 'No tasks')))
        for (const j of jobs) {
          content.push(
            h(
              'details',
              { key: j.taskId, style: { padding: '14px 0', overflowWrap: 'anywhere' } },
              h(
                'summary',
                { style: { cursor: 'pointer' } },
                [j.provider + '/' + j.model, modeLabel(j.mode), j.effort, j.state, j.progress === j.state ? null : j.progress]
                  .filter(Boolean)
                  .join(' · '),
              ),
              h('div', { style: muted }, new Date(j.created).toLocaleString() + ' · ' + j.permission),
              h(
                'div',
                { style: { whiteSpace: 'pre-wrap' } },
                [j.cwd, j.taskId, j.sessionId, j.result, j.error].filter(Boolean).join('\n'),
              ),
              ['completed', 'failed', 'cancelled'].includes(j.state)
                ? null
                : button(
                    t('取消任务', 'Cancel'),
                    () => run(() => request('cancel', { taskId: j.taskId })),
                    false,
                    j.cancelRequested,
                  ),
            ),
          )
        }
      }
      if (tab === 2)
        content.push(
          h(
            'p',
            {},
            t(
              '检查模型和模式目录、只读权限及会话选择。诊断将创建空会话，不调用模型。',
              'Check the catalog, permissions and selection in a blank read-only session without inference.',
            ),
          ),
          button(
            t('开始诊断', 'Run diagnostic'),
            () =>
              run(async () => {
                const v = await request('doctor')
                setMsg(
                  t(
                    'Host 已连接 · ' + v.models + ' 个模型 · ' + (modeLabel(v.mode) || 'DSH 默认模式') + ' · 权限和选模通过',
                    'Host connected · ' + v.models + ' models · ' + (modeLabel(v.mode) || 'DSH default') + ' · permissions and selection verified',
                  ),
                )
              }),
            true,
            busy,
          ),
        )
      return h(
        'div',
        {
          style: {
            fontSize: 14,
            lineHeight: 1.5,
            padding: '4px 4px 28px',
            width: '100%',
          },
        },
        h(
          'div',
          { style: { ...flex, justifyContent: 'space-between', marginBottom: 10 } },
          h('strong', { style: { fontSize: 18 } }, 'DSH Bridge'),
          h('span', { style: muted }, 'v0.3.0'),
        ),
        h(
          'div',
          { style: { ...flex, justifyContent: 'space-between', marginBottom: 6 } },
          h(
            'div',
            { style: flex },
            ...[t('模型配置', 'Models'), t('任务记录', 'Tasks'), t('连接诊断', 'Connection')].map((s, i) =>
              button(
                s,
                () => {
                  setMsg('')
                  setTab(i)
                },
                i === tab,
              ),
            ),
          ),
          tab === 0
            ? h(
                'div',
                { style: { ...flex, justifyContent: 'flex-end' } },
                button(t('刷新模型和模式', 'Refresh'), load, false, busy),
                button(
                  t('保存配置', 'Save'),
                  () =>
                    run(async () => {
                      await request('save', c)
                      setMsg(t('已保存，新任务立即生效。', 'Saved for new tasks.'))
                    }),
                  true,
                  busy || !c,
                ),
              )
            : null,
        ),
        msg ? h('p', { role: 'status', style: { margin: '12px 0', overflowWrap: 'anywhere' } }, msg) : null,
        ...content,
      )
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'codex-dsh-bridge', order: 60, label: () => 'codex桥接设置' },
            Settings,
          ),
        )
      },
    }
  },
})
