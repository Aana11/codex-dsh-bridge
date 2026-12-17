// Run after installing this plugin in a dedicated CODEX_HOME.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
const cwd=process.cwd()
const child = spawn('codex', ['app-server'], { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] })
let id = 0
const pending = new Map()
createInterface({ input: child.stdout }).on('line', (line) => {
  const m = JSON.parse(line)
  if (m.id !== undefined && pending.has(m.id)) pending.get(m.id)(m)
})
function rpc(method, params) {
  child.stdin.write(JSON.stringify({ method, id: ++id, params }) + '\n')
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('timeout ' + method)), 95000)
    pending.set(id, (m) => {
      clearTimeout(timer)
      m.error ? reject(Error(m.error.message)) : resolve(m.result)
    })
  })
}
try {
  await rpc('initialize', {
    clientInfo: { name: 'bridge_test', version: '1' },
    capabilities: { experimentalApi: true },
  })
  child.stdin.write('{"method":"initialized"}\n')
  const { thread } = await rpc('thread/start', { cwd, ephemeral: true })
  const threadId = thread.id
  const { data } = await rpc('mcpServerStatus/list', { threadId })
  console.log(data.map((s) => [s.name, Object.keys(s.tools)]))
  const server = data.find((s) => s.tools.dsh_models)?.name
  assert(server)
  const call = async (tool, args = {}) => {
    const r = await rpc('mcpServer/tool/call', { threadId, server, tool, arguments: args })
    if (r.isError) throw Error(r.content[0].text)
    return JSON.parse(r.content[0].text)
  }
  const { default: pkg } = await import('../package.json', { with: { type: 'json' } })
  const info = await call('dsh_doctor')
  console.log(info.hostVersion, info.mcpVersion)
  assert.equal(info.hostVersion, pkg.version)
  assert.equal(info.mcpVersion, pkg.version)
  const { models, config } = await call('dsh_models')
  assert(['manual', 'smart', 'required'].includes(config.dispatchPolicy))
  console.log('Dispatch policy', config.dispatchPolicy)
  console.log(models.map((m) => m.id))
  const model = process.env.BRIDGE_TEST_MODEL
  if (model) {
    const { taskId } = await call('dsh_dispatch', {
      model,
      effort: 'low',
      cwd,
      goal: 'Read package.json in this working directory. Reply only with its name and version.',
      requestKey: crypto.randomUUID(),
    })
    console.log((await call('dsh_status', { taskId })).state)
    const done = await call('dsh_wait', { taskId, seconds: 60 })
    console.log(done.state, done.actual, done.result, done.error)
    assert.equal(done.state, 'completed')
    assert(done.result.includes(pkg.name) && done.result.includes(pkg.version))
  }
} finally {
  child.stdin.end()
  await delay(500)
  child.kill()
}
