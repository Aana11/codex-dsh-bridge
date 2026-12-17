import { Bridge } from './bridge.js'
import { Host } from './host.js'
import { api } from './tools.js'
import { home, serve } from './ipc.js'
export const name = 'codex-dsh-bridge'
export const inject = [
  'connection',
  'sessionController',
  'workspaceRegistry',
  'permissionPresets',
  'approval',
  'llm',
  'modelController',
]
export async function apply(ctx) {
  const bridge = new Bridge(home, () => new Host(ctx))
  ctx.effect(() => () => bridge.close(), 'codex bridge storage')
  const { call } = api(bridge)
  const close = await serve((params) =>
    params?.name === 'bridge_policy' ? { dispatchPolicy: bridge.config().dispatchPolicy } : call(params),
  )
  ctx.effect(() => close, 'codex bridge pipe')
  const operations = new Map([
    ['models', () => bridge.models()],
    ['save', (a) => bridge.configure(a)],
    ['tasks', () => bridge.history()],
    ['cancel', (a) => bridge.cancel(a.taskId)],
    ['doctor', () => bridge.doctor(true)],
  ])
  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: '/api/codex-dsh-bridge',
        methods: ['POST'],
        requestBody: 'buffered',
        async fetch(req) {
          if (req.headers.get('x-dsh-bridge') !== '1' || req.headers.get('sec-fetch-site') === 'cross-site')
            return new Response(null, { status: 403 })
          try {
            const { operation, args } = await req.json()
            if (!operations.has(operation)) throw Error('Unknown operation')
            return Response.json(await operations.get(operation)(args), {
              headers: { 'Cache-Control': 'no-store' },
            })
          } catch (e) {
            return Response.json({ error: e.message }, { status: 400 })
          }
        },
      }),
    'codex bridge settings',
  )
}
