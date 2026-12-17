import { currentPolicy, guidance } from './policy.js'
import { createInterface } from 'node:readline'
import { api } from './tools.js'
import { invoke, version } from './ipc.js'
const { tools } = api()
async function call(params) {
  try {
    return await invoke(params)
  } catch (e) {
    const text = JSON.stringify({state:'disconnected',taskId:params.arguments?.taskId,error:e.message})
    return { isError: true, content: [{ type: 'text', text }] }
  }
}
const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
async function handle(line) {
  let req
  try {
    req = JSON.parse(line)
  } catch {
    return send({ id: null, error: { code: -32700, message: 'Invalid JSON' } })
  }
  const { method, id, params } = req ?? {}
  if (id === undefined) return
  const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
  switch (method) {
    case 'initialize':
      return send({
        id,
        result: {
          protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
          instructions: guidance(await currentPolicy()),
          capabilities: { tools: {} },
          serverInfo: { name: 'dsh-bridge', version },
        },
      })
    case 'ping':
      return send({ id, result: {} })
    case 'tools/list':
      return send({ id, result: { tools } })
    case 'tools/call':
      return send({ id, result: await call(params ?? {}) })
    default:
      return send({ id, error: { code: -32601, message: 'Method not found' } })
  }
}
if (process.argv[2] === 'doctor') {
  const r = await call({ name: 'dsh_doctor', arguments: { probe: true } })
  console.log(r.content[0].text)
  if (r.isError) process.exitCode = 1
} else {
  const rl = createInterface({ input: process.stdin })
  rl.on('line', handle)
}
