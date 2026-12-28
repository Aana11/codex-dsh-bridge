export class Offline extends Error {}
export class Host {
  constructor(ctx) {
    this.ctx = ctx
    this.pid = process.pid
  }
  stop() {
    this.stopped = true
  }
  get(name) {
    if (this.stopped) throw new Offline('DSH plugin unloaded')
    const service = this.ctx.get(name)
    if (!service) throw Error('Incompatible DSH Host: missing ' + name)
    return service
  }
  async rpc(method, r) {
    const controller = this.get('sessionController')
    const signal = AbortSignal.timeout(30000)
    switch (method) {
      case 'models/catalog':
        return this.get('modelController').catalog()
      case 'session/create': {
        const agentPreset = r.mode
        if (r.probe) return controller.create({ cwd: r.cwd, agentPreset })
        const registry = this.get('workspaceRegistry')
        const workspace = (await registry.resolveByPath(r.cwd)) ?? (await registry.create(r.cwd))
        return controller.create({ workspaceId: workspace.id, agentPreset })
      }
      case 'session/page':
        return typeof controller.events === 'function' ? controller.events(r, signal) : controller.page(r, signal)
      case 'session/prompt':
        return controller.prompt(r, signal)
      case 'session/cancel':
        return controller.cancel(r)
      default:
        throw Error('Unknown Host operation')
    }
  }
  async catalog() {
    const c = await this.rpc('models/catalog')
    if (!Array.isArray(c.groups)) throw Error('models/catalog: incompatible DSH protocol')
    const models = c.groups.flatMap((g) =>
      g.models.map((m) => ({
        id: g.id + '/' + m.id,
        provider: g.id,
        model: m.id,
        group: g.name,
        name: m.name,
        efforts: m.reasoning?.efforts.map((e) => e.id) ?? [],
        defaultEffort: m.reasoning?.defaultEffort,
        description: m.description,
        badge: m.badge?.text,
      })),
    )
    const registry = this.ctx.get('agentPresets')
    const modes = registry ? (await registry.list())
      .filter((p) => p.broken == null)
      .map(({ id, name, description }) => ({ id, name, description, isDefault: id === registry.defaultId })) : []
    return { models, modes, failures: c.failures?.map((f) => f.provider ?? f.id ?? 'provider unavailable') ?? [] }
  }
  async events(sessionId, after = -1) {
    const address = { kind: 'session', sessionId }
    let beforeSeq,
      events = []
    for (;;) {
      const page = await this.rpc('session/page', { address, beforeSeq, maxMessages: 20 })
      const batch = page.records.map((r) => r.event)
      events = batch.filter((e) => e.seq > after).concat(events)
      if (!page.hasMore || !batch.length || batch[0].seq <= after + 1) return events
      if (batch[0].seq >= beforeSeq) throw Error('session/page: invalid cursor')
      beforeSeq = batch[0].seq
    }
  }
  async prepare(job, save) {
    const fresh = !job.sessionId
    if (fresh) {
      const { sessionId } = await this.rpc('session/create', { cwd: job.cwd, probe: job.probe, mode: job.mode })
      if (!sessionId) throw Error('session/create: missing sessionId')
      job.sessionId = sessionId
      save()
    }
    const { agent, error } = await this.get('sessionController').resolveAgent(job.sessionId)
    if (error) throw error
    if (!agent?.model?.select) throw Error('Session-local model selection unavailable')
    if (fresh) {
      this.get('permissionPresets').set(agent.session, job.permission)
      this.get('approval').setPolicy(agent, 'never')
    }
    const history = agent.session.snapshotEvents()
    const last = (type) => history.findLast((e) => e.type === type)
    if ((last('turn/start')?.seq ?? -1) > (last('turn/end')?.seq ?? -1)) throw Error('Session busy in DSH')
    if (
      last('sandbox/mode')?.data.mode !== job.permission ||
      last('approval/policy')?.data.policy !== 'never'
    )
      throw Error('DSH permission mismatch. Prompt withheld.')
    const target = { provider: job.provider, model: job.model, reasoningEffort: job.effort }
    await this.get('llm').resolveCallConfig(target)
    await agent.model.select(target)
    const selected = agent.session.snapshotEvents().findLast((e) => e.type === 'model/selection')?.data
    if (Object.keys(target).some((k) => target[k] !== selected?.[k]))
      throw Error('DSH changed requested selection. Prompt withheld.')
    const actualMode = this.ctx.get('agentPresets')?.presetForSession?.(agent.session)
    if (job.mode != null && actualMode !== job.mode)
      throw Error('DSH mode mismatch. Prompt withheld. Start a new task to change mode.')
    job.mode = actualMode
    return history.at(-1)?.seq ?? -1
  }
}
