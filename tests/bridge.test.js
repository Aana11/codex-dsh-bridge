import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { Bridge, choose, chooseMode, reduce } from '../src/bridge.js'
import { Host, Offline } from '../src/host.js'
import { spawnSync } from 'node:child_process'

const models = ['a', 'b', 'c'].map((model) => ({
  model,
  provider: 'p',
  id: 'p/' + model,
  efforts: ['low', 'high', 'max'],
  defaultEffort: 'low',
}))
const config = {
  parallel: 1,
  defaultModel: 'p/a',
  preferences: {
    'p/a': { enabled: true, effort: 'high' },
    'p/b': { enabled: true },
    'p/c': { enabled: true },
  },
}
const temp = () => mkdtempSync(join(tmpdir(), 'bridge-test-'))

test('independent user, Codex and panel precedence, no fallback', () => {
  const pick = (a) => choose(models, config, a)
  assert.equal(pick({}).effort, 'high')
  assert.equal(pick({ model: 'p/b' }).model, 'b')
  assert.deepEqual(pick({ model: 'p/b', userModel: 'p/c', effort: 'high', userEffort: 'max' }), {
    provider: 'p',
    model: 'c',
    effort: 'max',
  })
  assert.throws(() => pick({ userModel: 'x' }), /unavailable/)
  assert.throws(() => pick({ effort: 'bad' }), /Unsupported/)
  assert.throws(() => choose(models, { preferences: {} }, {}), /Choose/)
})
test('server refuses permission escalation before dispatch', async () => {
  const { api } = await import('../src/tools.js')
  const r = await api({}).call({
    name: 'dsh_dispatch',
    arguments: { requestKey: 'one', goal: 'x', cwd: temp(), permission: 'danger-full-access' },
  })
  assert.match(r.content[0].text, /Invalid permission/)
})
test('events scoped to request, no reasoning leaks, terminal failures stay failures', () => {
  const j = { cursor: 2, taskId: 'x' }
  const data = [
    ['turn/end', { reason: { kind: 'completed' } }],
    ['user/message', { source: { rpcId: 'x' } }],
    [
      'assistant/message',
      {
        message: {
          content: [
            { type: 'reasoning', text: 'secret' },
            { type: 'text', text: 'partial' },
          ],
        },
      },
    ],
    ['turn/end', { reason: { kind: 'error', error: { message: 'rejected' } } }],
  ]
  reduce(
    j,
    data.map(([type, data], i) => ({ type, data, seq: i + 3 })),
  )
  assert.equal(j.result, 'partial')
  assert.equal(j.state, 'failed')
  assert.match(j.error, /rejected/)
})
test('fail closed on sandbox or selection mismatch', async () => {
  let log = []
  const agent = { session: { snapshotEvents: () => log }, model: { select() {} } }
  const h = new Host({ get: () => ({ resolveAgent: async () => ({ agent }), resolveCallConfig() {} }) })
  const j = { permission: 'read-only', sessionId: 's', provider: 'p', model: 'a' }
  log = []
  await assert.rejects(h.prepare(j), /permission mismatch/)
  log = [
    { type: 'sandbox/mode', data: { mode: 'read-only' } },
    { type: 'approval/policy', data: { policy: 'never' } },
  ]
  h.rpc = async () => ({ selected: { provider: 'p', model: 'b' } })
  await assert.rejects(h.prepare(j), /changed requested/)
})
test('shared admission, deduplication, queue cancellation, disconnect and recovery', async () => {
  const home = temp()
  let calls = 0,
    drop = true
  const fake = {
    catalog: async () => ({ models }),
    stop() {},
    async prepare(j) {
      j.sessionId = 'session'
      return 0
    },
    async rpc(method, { requestId }) {
      assert.equal(method, 'session/prompt')
      this.id = requestId
      calls++
      return { accepted: true }
    },
    async events() {
      if (drop) throw new Offline('lost')
      return [
        { seq: 1, type: 'user/message', data: { source: { rpcId: this.id } } },
        { seq: 2, type: 'turn/end', data: { reason: { kind: 'completed' } } },
      ]
    },
  }
  const a = new Bridge(home, () => fake),
    b = new Bridge(home, () => fake)
  try {
    await a.configure(config)
    const args = { requestKey: 'one', goal: 'test', cwd: home }
    const [x, y] = await Promise.all([a.submit(args), b.submit(args)])
    assert.equal(x.taskId, y.taskId)
    await assert.rejects(a.submit({ ...args, goal: 'changed' }), /already used/)
    const z = await b.submit({ ...args, requestKey: 'two' })
    a.tick()
    b.tick()
    await sleep(750)
    assert.equal(b.lookup(x.taskId).state, 'disconnected')
    assert.equal(b.cancel(z.taskId).state, 'cancelled')
    drop = false
    assert.equal((await b.wait(x.taskId, 4)).state, 'completed')
    assert.equal(calls, 1)
    await b.configure({
      ...config,
      defaultModel: null,
      preferences: { ...config.preferences, 'p/a': { enabled: false } },
    })
    await assert.rejects(a.submit({ ...args, model: 'p/a', requestKey: 'three' }), /disabled/)
  } finally {
    a.close()
    b.close()
  }
})
test('MCP stdio lists seven tools and reports missing DSH', () => {
  const messages = [
    { method: 'initialize' },
    { method: 'tools/list' },
    {
      method: 'tools/call',
      params: {
        name: 'dsh_dispatch',
        arguments: {
          goal: 'test',
          cwd: process.cwd(),
          permission: 'danger-full-access',
          requestKey: 'x',
        },
      },
    },
  ]
  const r = spawnSync(process.execPath, ['src/main.js'], {
    env: { ...process.env, DSH_BRIDGE_HOME: temp() },
    encoding: 'utf8',
    input: messages.map((m, i) => JSON.stringify({ ...m, id: i, jsonrpc: '2.0' })).join('\n') + '\n',
  })
  assert.equal(r.status, 0, r.stderr)
  const replies = r.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .sort((a, b) => a.id - b.id)
  assert.match(replies[0].result.instructions, /Policy unknown/)
  assert.equal(replies[1].result.tools.length, 7)
  assert.equal(replies[2].result.isError, true)
})
test('local IPC authenticates, reconnects after restart and rejects a stale key', async () => {
  const { readFileSync, writeFileSync } = await import('node:fs')
  const dir = temp()
  const old = process.env.DSH_BRIDGE_HOME
  process.env.DSH_BRIDGE_HOME = dir
  const { serve, invoke } = await import('../src/ipc.js?isolated-test')
  if (old === undefined) delete process.env.DSH_BRIDGE_HOME
  else process.env.DSH_BRIDGE_HOME = old
  const file = join(dir, 'endpoint.json')
  const close = await serve(async ({ message }) => ({ message }))
  try {
    assert.deepEqual(await invoke({ message: '原生会话' }), { message: '原生会话' })
    const current = JSON.parse(readFileSync(file))
    writeFileSync(file, JSON.stringify({ ...current, protocol: 2 }))
    await assert.rejects(invoke({}), /Incompatible bridge protocol/)
    writeFileSync(file, JSON.stringify({ socketPath: current.socketPath, key: current.key }))
    assert.deepEqual(await invoke({ message: 'legacy' }), { message: 'legacy' })
    writeFileSync(file, JSON.stringify({ ...current, key: 'incorrect' }))
    await assert.rejects(invoke({}), /disconnected/)
    writeFileSync(file, JSON.stringify(current))
  } finally {
    close()
  }
  await assert.rejects(invoke({}), /disconnected/)
  const restart = await serve(async () => ({ ready: true }))
  try {
    assert.deepEqual(await invoke({}), { ready: true })
  } finally {
    restart()
  }
})

test('legacy configuration defaults to smart and survives policy changes and restarts', async () => {
  const home = temp()
  const factory = () => ({ catalog: async () => ({ models }), stop() {} })
  let bridge = new Bridge(home, factory)
  try {
    bridge.db.prepare('INSERT INTO settings VALUES(1,?)').run(JSON.stringify(config))
    const { call } = (await import('../src/tools.js')).api(bridge)
    for (const dispatchPolicy of ['smart', 'manual', 'required']) {
      if (dispatchPolicy !== 'smart') await bridge.configure({ ...config, dispatchPolicy })
      const result = await call({ name: 'dsh_models' })
      assert.deepEqual(JSON.parse(result.content[0].text).config, { ...config, defaultMode: null, dispatchPolicy })
    }
    await assert.rejects(bridge.configure({ ...config, dispatchPolicy: 'constructor' }), /Invalid dispatch/)
    await bridge.configure(config)
    bridge.close()
    bridge = new Bridge(home, factory)
    assert.deepEqual(bridge.config(), { ...config, defaultMode: null, dispatchPolicy: 'required' })
  } finally {
    bridge.close()
  }
})

test('plugin hooks discard prompt content and fail safely offline', async () => {
  const { readFileSync } = await import('node:fs')
  const { hooks } = JSON.parse(readFileSync('hooks/hooks.json'))
  for (const event of ['SessionStart', 'UserPromptSubmit']) {
    assert(hooks[event][0].hooks[0].command.endsWith(event))
    const r = spawnSync(process.execPath, ['src/hook.js', event], {
      env: { ...process.env, DSH_BRIDGE_HOME: temp() }, input: '{"prompt":"private_marker"}', encoding: 'utf8',
    })
    assert.equal(r.status, 0, r.stderr)
    const output = JSON.parse(r.stdout).hookSpecificOutput
    assert.equal(output.hookEventName, event)
    assert.match(output.additionalContext, /Policy unknown/)
    assert.doesNotMatch(r.stdout, /private_marker/)
  }
})

test('a running Host supplies fresh policy to hooks and MCP without exposing the prompt', async () => {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const dir = temp()
  const old = process.env.DSH_BRIDGE_HOME
  process.env.DSH_BRIDGE_HOME = dir
  const { serve } = await import('../src/ipc.js?policy-test')
  if (old === undefined) delete process.env.DSH_BRIDGE_HOME
  else process.env.DSH_BRIDGE_HOME = old
  let dispatchPolicy = 'smart'
  const requests = []
  const close = await serve(async (params) => {
    requests.push(params)
    return { dispatchPolicy }
  })
  try {
    const run = async (args, input) => {
      const pending = promisify(execFile)(process.execPath, args, {
        env: { ...process.env, DSH_BRIDGE_HOME: dir }, timeout: 10000,
      })
      pending.child.stdin.end(input + '\n')
      return JSON.parse((await pending).stdout)
    }
    const mcp = await run(['src/main.js'], '{"method":"initialize","id":1}')
    assert.match(mcp.result.instructions, /smart:/)
    for (dispatchPolicy of ['manual', 'required']) {
      const hook = await run(['src/hook.js', 'UserPromptSubmit'], '{"prompt":"private_marker"}')
      const text = hook.hookSpecificOutput.additionalContext
      assert(text.includes(dispatchPolicy + ':'))
      assert.match(text, /Codex owns primary review/)
    }
    assert.deepEqual(requests, Array(3).fill({ name: 'bridge_policy' }))
  } finally {
    close()
  }
})

test('mode precedence, locked continuations and unavailable choices', () => {
  const roster = [{ id: 'standard', isDefault: true }, { id: 'chat' }, { id: 'custom' }]
  const pick = (args, parent) => chooseMode(roster, { defaultMode: 'custom' }, args, parent)
  assert.equal(chooseMode(roster, {}, {}), 'standard')
  assert.equal(pick({}), 'custom')
  assert.equal(pick({ mode: 'chat' }), 'chat')
  assert.equal(pick({ userMode: 'standard', mode: 'chat' }), 'standard')
  assert.equal(pick({}, { mode: 'chat' }), 'chat')
  assert.equal(pick({}, { sessionId: 'legacy' }), undefined)
  assert.throws(() => pick({ userMode: 'deleted', mode: 'chat' }), /unavailable/)
  assert.throws(() => pick({ mode: 'custom' }, { mode: 'chat' }), /locked/)
})

test('live presets exclude broken entries, preserve settings and reject removed defaults', async () => {
  let presets = [{ id: 'custom', name: 'My mode' }, { id: 'broken', broken: 'failed' }]
  const ctx = {
    modelController: { catalog: () => ({ groups: [] }) },
    agentPresets: { list: () => presets, defaultId: 'custom' },
    sessionController: {},
  }
  const home = temp()
  const open = () => new Bridge(home, () => new Host({ get: key => ctx[key] }))
  let b = open()
  try {
    assert.deepEqual((await b.models()).modes, [
      { id: 'custom', name: 'My mode', description: undefined, isDefault: true },
    ])
    const settings = { parallel: 1, preferences: {}, defaultModel: null }
    await b.configure({ ...settings, defaultMode: 'custom' })
    b.close()
    b = open()
    assert.equal((await b.configure(settings)).defaultMode, 'custom')
    presets = []
    assert.deepEqual((await b.models()).modes, [])
    await assert.rejects(b.configure(settings), /mode unavailable/)
    assert.equal((await b.configure({ ...settings, defaultMode: null })).defaultMode, null)
  } finally {
    b.close()
  }
})

test('forward mode to DSH and reject a different session preset before sending', async () => {
  const ctx = {
    agentPresets: { presetForSession: () => 'standard' },
    workspaceRegistry: { resolveByPath: () => ({ id: 'workspace' }) },
    permissionPresets: { set() {} },
    approval: { setPolicy() {} },
    llm: { resolveCallConfig() {} },
    sessionController: {
      create(args) {
        assert.deepEqual(args, { workspaceId: 'workspace', agentPreset: 'chat' })
        return { sessionId: 's' }
      },
      resolveAgent: () => ({ agent: {
        model: { select() {} },
        session: { snapshotEvents: () => [
          { type: 'sandbox/mode', data: { mode: 'read-only' } },
          { type: 'approval/policy', data: { policy: 'never' } },
          { type: 'model/selection', data: { provider: 'p', model: 'a' } },
        ] },
      } }),
    },
  }
  const host = new Host({ get: key => ctx[key] })
  const job = { mode: 'chat', permission: 'read-only', provider: 'p', model: 'a' }
  await assert.rejects(host.prepare(job, () => {}), /mode mismatch/)
})

test('read DSH 0.4 events and legacy page responses', async () => {
  for (const method of ['events', 'page']) {
    const controller = { [method]: () => ({ records: [{ event: { seq: 3 } }], hasMore: false }) }
    const host = new Host({ get: () => controller })
    assert.deepEqual(await host.events('s', 2), [{ seq: 3 }])
  }
})
