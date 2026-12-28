import { modes } from './policy.js'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { mkdirSync, realpathSync, statSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { Offline } from './host.js'

export const terminal = (s) => ['completed', 'failed', 'cancelled'].includes(s)
export function choose(models, config, args) {
  const id = args.userModel ?? args.model ?? config.defaultModel
  if (!id) throw Error('Choose a model from dsh_models. Automatic selection belongs to Codex.')
  const m = models.find((m) => m.id === id)
  const pref = config.preferences[id]
  if (!m || pref?.enabled === false) throw Error('Model unavailable or disabled: ' + id)
  const effort = args.userEffort ?? args.effort ?? pref?.effort ?? m.defaultEffort
  if (effort !== undefined && !m.efforts.includes(effort))
    throw Error('Unsupported effort for ' + id + ': ' + effort)
  return { provider: m.provider, model: m.model, effort }
}
export function chooseMode(roster, config, args, parent) {
  const requested = args.userMode ?? args.mode
  if (parent?.mode && requested != null && requested !== parent.mode)
    throw Error('Session mode is locked to ' + parent.mode + '. Start a new task to change mode.')
  const id = requested ?? (parent ? parent.mode : config.defaultMode ?? roster?.find((p) => p.isDefault)?.id)
  if (id != null && !roster?.some((p) => p.id === id)) throw Error('DSH mode unavailable: ' + id)
  return id
}
export function reduce(job, events) {
  for (const { type, data: d, seq } of events) {
    if (seq <= job.cursor) continue
    job.cursor = seq
    if (type === 'agent/inbox/spliced' && d.inserted?.some((i) => i.source?.rpcId === job.taskId))
      job.received = true
    if (type === 'user/message' && d.source?.rpcId === job.taskId) {
      job.received = true
      job.started = true
    }
    if (!job.started) continue
    job.state = 'running'
    if (type === 'step/start') job.progress = 'Step ' + d.step
    if (type === 'tool/call') job.progress = 'Tool · ' + d.name
    if (type === 'tool/result') job.progress = 'Tool returned'
    if (type === 'request/header') {
      const { provider, model, reasoningEffort } = d.header.config
      job.actual = { provider, model, effort: reasoningEffort }
    }
    if (type === 'assistant/message') {
      const text = d.message.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('')
      if (text) job.result = text
      job.progress = 'Assistant · ' + d.step
    }
    if (type === 'turn/end') {
      const r = d.reason
      job.state =
        r.kind === 'completed'
          ? 'completed'
          : r.kind === 'aborted' && r.reason?.kind === 'user'
            ? 'cancelled'
            : 'failed'
      if (job.state === 'failed') job.error = JSON.stringify(r).slice(0, 1500)
      if (
        job.actual &&
        (job.actual.provider !== job.provider ||
          job.actual.model !== job.model ||
          (job.effort && job.actual.effort !== job.effort))
      ) {
        job.state = 'failed'
        job.error = 'Unexpected model or effort in DSH request header'
      }
      job.progress = r.kind
      break
    }
  }
}
const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}
const parse = (row) => ({ ...JSON.parse(row.body), cancelRequested: !!row.cancel })
const clean = (job) => {
  const { prompt, cursor, received, started, hostPid, previousCut, ...view } = job
  return view
}

export class Bridge {
  constructor(home, factory) {
    mkdirSync(home, { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(join(home, 'bridge.sqlite'))
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, body TEXT);
      CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, key TEXT UNIQUE, digest TEXT, owner INTEGER, cancel INTEGER DEFAULT 0, active INTEGER, body TEXT);`)
    this.factory = factory
    this.hosts = new Map()
    this.home = home
    this.work = new Set()
    this.tick()
    this.timer = setInterval(() => this.tick(), 600)
    this.timer.unref()
  }
  close() {
    this.closed = true
    clearInterval(this.timer)
    this.db.prepare('UPDATE tasks SET owner=NULL WHERE active=1 AND owner=?').run(process.pid)
    for (const h of this.hosts.values()) h.stop()
    this.db.close()
  }
  host(mode = 'read-only') {
    if (!this.hosts.has(mode)) this.hosts.set(mode, this.factory(mode))
    return this.hosts.get(mode)
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  config() {
    const row = this.db.prepare('SELECT body FROM settings WHERE id=1').get()
    return { dispatchPolicy: 'smart', parallel: 2, defaultModel: null, defaultMode: null, preferences: {}, ...(row ? JSON.parse(row.body) : {}) }
  }
  async configure(c) {
    const { models, modes: roster } = await this.host().catalog()
    if (!Number.isInteger(c.parallel) || c.parallel < 1 || c.parallel > 32)
      throw Error('Parallel limit: 1–32')
    const current = this.config()
    const dispatchPolicy = c.dispatchPolicy === undefined ? current.dispatchPolicy : c.dispatchPolicy
    if (typeof dispatchPolicy !== 'string' || !Object.hasOwn(modes, dispatchPolicy)) throw Error('Invalid dispatch policy')
    const preferences = { ...current.preferences }
    for (const m of models) {
      const p = c.preferences?.[m.id]
      if (typeof p?.enabled !== 'boolean' || (p.effort !== undefined && !m.efforts.includes(p.effort)))
        throw Error('Invalid preference: ' + m.id)
      preferences[m.id] = { enabled: p.enabled, effort: p.effort }
    }
    const defaultMode = c.defaultMode === undefined ? current.defaultMode : c.defaultMode
    if (defaultMode !== null) chooseMode(roster, { defaultMode }, {})
    const config = { dispatchPolicy, defaultMode, parallel: c.parallel, defaultModel: c.defaultModel, preferences }
    if (c.defaultModel !== null) choose(models, config, {})
    this.db.prepare('INSERT OR REPLACE INTO settings VALUES(1,?)').run(JSON.stringify(config))
    this.tick()
    return config
  }
  async models() {
    return { ...(await this.host().catalog()), config: this.config() }
  }
  async doctor(probe = false) {
    const { models, modes: roster, failures } = await this.models()
    const report = {
      connection: 'ok',
      protocol: 'models/catalog',
      models: models.length,
      modes: roster?.length ?? 0,
      failures,
      dispatch: 'untested',
    }
    if (probe) {
      const c = this.config()
      const m = models.find((m) =>
        c.defaultModel ? m.id === c.defaultModel : c.preferences[m.id]?.enabled !== false,
      )
      if (!m) throw Error('No enabled model')
      const job = {
        ...choose(models, c, { model: m.id }),
        mode: chooseMode(roster, c, {}),
        permission: 'read-only',
        cwd: this.home,
        probe: true,
      }
      await this.host().prepare(job, () => {})
      report.mode = job.mode
      report.dispatch = 'Session created, permissions verified, model selected. No prompt sent.'
    }
    return report
  }
  lookup(id) {
    const row = this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id)
    if (!row) throw Error('Unknown taskId: ' + id)
    return parse(row)
  }
  history() {
    return this.db
      .prepare('SELECT * FROM tasks ORDER BY rowid DESC LIMIT 100')
      .all()
      .map((r) => clean(parse(r)))
  }
  async submit(a, follow = false) {
    const digest = createHash('sha256')
      .update(
        JSON.stringify([
          follow,
          Object.keys(a)
            .sort()
            .map((k) => [k, a[k]]),
        ]),
      )
      .digest('hex')
    const existing = () => {
      const row = this.db.prepare('SELECT * FROM tasks WHERE key=?').get(a.requestKey)
      if (row && digest !== row.digest) throw Error('requestKey already used with different arguments')
      return row && clean(parse(row))
    }
    const old = existing()
    if (old) return old
    const parent = follow ? this.lookup(a.taskId) : null
    if (parent && (!terminal(parent.state) || !parent.sessionId))
      throw Error('Cannot resume an active or uncreated session')
    const permission = parent?.permission ?? a.permission ?? 'read-only'
    if (!['read-only', 'workspace-write'].includes(permission)) throw Error('Unsupported permission')
    const path = parent?.cwd ?? a.cwd
    if (!isAbsolute(path) || !statSync(path).isDirectory()) throw Error('Expected absolute working directory')
    const cwd = realpathSync(path)
    if (cwd !== path && parent) throw Error('Working directory changed')
    const { models, modes: roster } = await this.host(permission).catalog()
    return this.transaction(() => {
      const replay = existing()
      if (replay) return replay
      if (parent) {
        const latest = this.db
          .prepare(
            "SELECT id FROM tasks WHERE json_extract(body,'$.sessionId')=? ORDER BY rowid DESC LIMIT 1",
          )
          .get(parent.sessionId)
        if (latest.id !== parent.taskId) throw Error('Use the latest taskId for this session')
      }
      const config = this.config()
      const target = choose(models, config, a)
      const j = {
        taskId: randomUUID(),
        sessionId: parent?.sessionId,
        previousCut: parent?.cursor,
        permission,
        cwd,
        ...target,
        mode: chooseMode(roster, config, a, parent),
        prompt: a.goal + (a.context ? '\n\nContext:\n' + a.context : ''),
        created: Date.now(),
        state: 'waiting',
        progress: 'Queued',
      }
      this.db
        .prepare('INSERT INTO tasks(id,key,digest,active,body) VALUES(?,?,?,1,?)')
        .run(j.taskId, a.requestKey, digest, JSON.stringify(j))
      return clean(j)
    })
  }
  cancel(id) {
    this.db.prepare('UPDATE tasks SET cancel=1 WHERE id=? AND active=1').run(id)
    this.tick()
    return clean(this.lookup(id))
  }
  async wait(id, seconds = 0) {
    const until = Date.now() + seconds * 1000
    do {
      const j = this.lookup(id)
      if (terminal(j.state) || Date.now() >= until) return clean(j)
      await sleep(250)
    } while (true)
  }
  save(j) {
    if (this.closed) return
    j.updated = Date.now()
    if (terminal(j.state)) delete j.prompt
    this.db
      .prepare('UPDATE tasks SET active=?,body=? WHERE id=?')
      .run(Number(!terminal(j.state)), JSON.stringify(j), j.taskId)
  }
  tick() {
    if (!this.db.prepare('SELECT 1 FROM tasks WHERE active=1 LIMIT 1').get()) return

    const jobs = this.transaction(() => {
      const rows = this.db.prepare('SELECT * FROM tasks WHERE active=1 ORDER BY rowid').all()
      let slots = this.config().parallel - rows.filter((r) => r.owner).length
      const jobs = []
      for (const row of rows) {
        if (row.owner && alive(row.owner)) continue
        const j = parse(row)
        if (!row.owner && !j.sent && row.cancel) {
          j.state = 'cancelled'
          j.progress = 'Cancelled before dispatch'
          this.save(j)
          continue
        }
        if (!row.owner && slots-- <= 0) continue
        this.db.prepare('UPDATE tasks SET owner=? WHERE id=?').run(process.pid, row.id)
        jobs.push(j)
      }
      return jobs
    })
    for (const j of jobs) {
      this.work.add(j.taskId)
      this.run(j)
        .catch((e) => {
          j.state = 'failed'
          j.error = e.message
          this.save(j)
        })
        .finally(() => this.work.delete(j.taskId))
    }
  }
  async run(j) {
    const host = this.host(j.permission)
    const save = () => this.save(j)
    const cancelled = () => this.lookup(j.taskId).cancelRequested
    if (!j.sent) {
      j.progress = 'Preparing session'
      save()
      const { models, modes: roster } = await host.catalog()
      if (j.mode != null) chooseMode(roster, {}, j)
      choose(models, this.config(), { model: j.provider + '/' + j.model, effort: j.effort })
      j.cursor = await host.prepare(j, save)
      if (this.closed) return
      if (cancelled()) {
        j.state = 'cancelled'
        j.progress = 'Cancelled before prompt'
        save()
        return
      }
      // Persist the uncertain delivery boundary BEFORE sending. Recovery is read-only.
      j.hostPid = host.pid
      j.sent = Date.now()
      j.progress = 'Submitting'
      save()
      try {
        const receipt = await host.rpc('session/prompt', {
          sessionId: j.sessionId,
          requestId: j.taskId,
          mode: 'queue',
          content: [{ type: 'text', text: j.prompt }],
        })
        if (!receipt.accepted) throw new Offline('Missing prompt receipt')
        j.progress = 'Accepted'
        save()
      } catch (e) {
        if (!(e instanceof Offline)) throw e
        j.state = 'disconnected'
        j.error = e.message
        save()
      }
    }
    let delay = 450
    while (!terminal(j.state)) {
      await sleep(delay)
      if (this.closed) return
      try {
        const events = await host.events(j.sessionId, j.cursor)
        if (j.state === 'disconnected') {
          delete j.error
          j.state = j.started ? 'running' : 'waiting'
        }
        reduce(j, events)
        if (!terminal(j.state) && j.hostPid && host.pid !== j.hostPid) {
          if (alive(j.hostPid))
            throw new Offline('Original Host may still be running. Checking persisted events only.')
          j.state = 'failed'
          j.progress = 'Interrupted'
          j.error = 'Original DSH Host exited without a terminal event. Check partial work before continuing.'
          save()
          return
        }
        if (!j.received && Date.now() - j.sent > 30000)
          throw new Offline('No matching request in DSH history. Delivery unknown, not resending.')
        if (cancelled() && j.started && !terminal(j.state) && !j.cancelSent) {
          const receipt = await host.rpc('session/cancel', { sessionId: j.sessionId })
          j.cancelSent = receipt.accepted
          j.progress = 'Cancellation requested'
        }
        delay = 650
      } catch (e) {
        j.state = 'disconnected'
        j.error = e.message
        delay = Math.min(delay * 2, 10000)
      }
      save()
    }
  }
}
