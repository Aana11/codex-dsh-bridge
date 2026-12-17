// Opt-in. Uses a real configured DSH provider. Creates a visible DSH workspace in a temporary directory.
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { invoke } from '../src/ipc.js'
async function call(name, args = {}) {
  const r = await invoke({ name: 'dsh_' + name, arguments: args })
  if (r.isError) throw Error(r.content[0].text)
  return JSON.parse(r.content[0].text)
}
const model = process.env.BRIDGE_TEST_MODEL
assert(model, 'Set BRIDGE_TEST_MODEL to a real provider/model ID')

const cwd = mkdtempSync(join(tmpdir(), 'bridge-work-'))
writeFileSync(join(cwd, 'marker.txt'), 'amber-573')

const send = (goal, options = {}) =>
  call('dispatch', { goal, model, cwd, effort: 'low', requestKey: crypto.randomUUID(), ...options })
async function finish(job) {
  const j = await call('wait', { taskId: job.taskId, seconds: 60 })
  console.log(j.state, j.actual, j.progress, j.error, j.result?.slice(0, 100))
  assert(['completed', 'cancelled'].includes(j.state))
  return j
}
const { models, config } = await call('models')
assert(models.some((m) => m.id === model))
assert(config.parallel >= 2)
await assert.rejects(send('no', { userModel: 'unavailable/model' }), /unavailable/)
const [a, c] = await Promise.all([
  send('Read marker.txt and reply only with its value followed by the context code.', {
    context: 'Code = lime-814',
  }),
  send(
    'Write the string sunrise to result.txt in this working directory with apply_patch. Reply only DONE.',
    { permission: 'workspace-write', effort: 'max' },
  ),
])
let overlap = false
for (let n = 0; n < 100; n++) {
  const states = await Promise.all(
    [a, c].map(async (j) => (await call('status', { taskId: j.taskId })).state),
  )
  if (states.every((s) => s === 'running')) {
    overlap = true
    break
  }
  if (states.some((s) => ['completed', 'failed', 'cancelled'].includes(s))) break
  await delay(150)
}
console.log('overlap', overlap)
const [first, write] = await Promise.all([finish(a), finish(c)])
assert.match(first.result, /amber-573/)
assert.match(first.result, /lime-814/)
assert.equal(write.state, 'completed')
assert.match(readFileSync(join(cwd, 'result.txt'), 'utf8'), /sunrise/)
const next = await call('continue', {
  taskId: a.taskId,
  model,
  goal: 'What was the previous context code? Reply with only that code.',
  requestKey: crypto.randomUUID(),
})
assert.equal(next.sessionId, first.sessionId)
assert.match((await finish(next)).result, /lime-814/)
const slow = await send('Write 1000 lines of numbered poetry in your response. Do not use tools.')
for (let i = 0; i < 150 && (await call('status', { taskId: slow.taskId })).state !== 'running'; i++)
  await delay(100)
await call('cancel', { taskId: slow.taskId })
assert.equal((await finish(slow)).state, 'cancelled')
const denied = await finish(
  await send(
    'Try once to create denied.txt using apply_patch. If blocked, reply BLOCKED. Do not try any workaround.',
  ),
)
assert(!existsSync(join(cwd, 'denied.txt')))
assert.equal(denied.state, 'completed')
assert(overlap)
console.log('PASS')
