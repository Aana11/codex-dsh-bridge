import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createServer, request } from 'node:http'
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'

import manifest from '../package.json' with { type: 'json' }

export const version = manifest.version
const protocol = 1
export const home = resolve(process.env.DSH_BRIDGE_HOME || join(homedir(), '.codex-dsh-bridge'))
const path = join(home, 'endpoint.json')
const read = () => JSON.parse(readFileSync(path, 'utf8'))
const unavailable = 'DSH Bridge disconnected. Start DSH and enable codex桥接设置. Check DSH_BRIDGE_HOME.'
export function invoke(params, timeout = 90000) {
  return new Promise((resolve, reject) => {
    let endpoint
    try {
      endpoint = read()
    } catch {
      return reject(Error(unavailable))
    }
    // v0.1.0 has no handshake fields and speaks protocol 1.
    if ((endpoint.protocol ?? 1) !== protocol)
      return reject(Error('Incompatible bridge protocol. Update DSH Bridge in DSH and Codex, then restart.'))
    if ((params.arguments?.mode != null || params.arguments?.userMode != null) && !endpoint.agentModes)
      return reject(Error('Update the DSH Bridge Host before specifying a mode.'))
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
            const reply = JSON.parse(data)
            if (params.name === 'dsh_doctor' && !reply.isError) {
              const info = JSON.parse(reply.content[0].text)
              info.mcpVersion = version
              info.hostVersion = endpoint.version ?? 'legacy'
              if (info.hostVersion !== version) info.warning = 'Update both plugins and restart.'
              reply.content[0].text = JSON.stringify(info)
            }
            resolve(reply)
          } catch {
            reject(Error(unavailable))
          }
        })
      },
    )
    req.setTimeout(timeout, () => req.destroy())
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
    writeFileSync(tmp, JSON.stringify({ socketPath, key, pid: process.pid, version, protocol, agentModes: true }), { mode: 0o600 })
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
