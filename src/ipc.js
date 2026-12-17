import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createServer, request } from 'node:http'
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'

export const home = resolve(process.env.DSH_BRIDGE_HOME || join(homedir(), '.codex-dsh-bridge'))
const path = join(home, 'endpoint.json')
const read = () => JSON.parse(readFileSync(path, 'utf8'))
const unavailable = 'DSH Bridge disconnected. Start DSH and enable codex桥接设置. Check DSH_BRIDGE_HOME.'
export function invoke(params) {
  return new Promise((resolve, reject) => {
    let endpoint
    try {
      endpoint = read()
    } catch {
      return reject(Error(unavailable))
    }
    const req = request(
      {
        socketPath: endpoint.socketPath,
        path: '/call',
        method: 'POST',
        agent: false,
        headers: { authorization: 'Bearer ' + endpoint.key },
      },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('error', () => reject(Error(unavailable)))
        res.on('data', (s) => (data += s))
        res.on('end', () => {
          try {
            if (res.statusCode !== 200) throw Error()
            resolve(JSON.parse(data))
          } catch {
            reject(Error(unavailable))
          }
        })
      },
    )
    req.setTimeout(90000, () => req.destroy())
    req.on('error', () => reject(Error(unavailable)))
    req.end(JSON.stringify(params))
  })
}
export async function serve(call) {
  const id = 'dsh-' + randomBytes(16).toString('hex')
  const socketPath = process.platform === 'win32' ? '\\\\.\\pipe\\' + id : join(tmpdir(), id)
  const key = randomBytes(32).toString('hex')
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/call' || req.headers.authorization !== 'Bearer ' + key)
      return res.writeHead(403).end()
    try {
      let input = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        input += chunk
        if (input.length > 1048576) throw Error()
      }
      const result = await call(JSON.parse(input))
      res.end(JSON.stringify(result))
    } catch {
      res.writeHead(400).end()
    }
  })
  await new Promise((ok, fail) => server.once('error', fail).listen(socketPath, ok))
  try {
    const tmp = path + '.' + id
    writeFileSync(tmp, JSON.stringify({ socketPath, key, pid: process.pid }), { mode: 0o600 })
    renameSync(tmp, path)
  } catch (e) {
    server.close()
    throw e
  }
  return () => {
    server.close()
    try {
      if (read().key === key) rmSync(path)
    } catch {}
  }
}
