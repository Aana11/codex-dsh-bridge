import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const { version } = json('package.json')
const plugin = json('.codex-plugin/plugin.json')
assert.equal(plugin.version, version)
assert.equal(json('package.json').private, undefined)
assert.equal(json('locale/zh.json').meta.description, json('package.json').description)
assert(readFileSync('src/client.js', 'utf8').includes(`'v${version}'`))
assert(readFileSync('skills/dsh-bridge/SKILL.md', 'utf8').includes('dsh_doctor'))
assert.equal(json('.agents/plugins/marketplace.json').plugins[0].name, plugin.name)
for (const event of ['SessionStart', 'UserPromptSubmit'])
  assert(json('hooks/hooks.json').hooks[event][0].hooks[0].command.includes('src/hook.js'))
const mcp = json('.mcp.json').mcpServers.dsh_bridge
assert.equal(mcp.args[0], 'src/main.js')
for (const file of readdirSync('src').filter((f) => f.endsWith('.js')))
  execFileSync(process.execPath, ['--check', 'src/' + file])
mkdirSync('dist', { recursive: true })
const name = 'codex-dsh-bridge-' + version + '.zip'
const file = 'dist/' + name
// Git's ZIP writer ships tracked, reviewed files from the exact commit only.
execFileSync('git', [
  'archive',
  '--format=zip',
  '--prefix=codex-dsh-bridge/',
  '-o',
  file,
  'HEAD',
  '--',
  '.agents',
  '.codex-plugin',
  '.mcp.json',
  'cordis.patch.yml',
  'src',
  'package.json',
  'hooks',
  'skills',
  'locale',
  'docs',
  'scripts',
  'tests',
  'LICENSE',
  'README.md',
  'README.en.md',
  'SECURITY.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
])
const hash = createHash('sha256').update(readFileSync(file)).digest('hex')
writeFileSync(file + '.sha256', hash + '  ' + name + '\n')
console.log(name, hash)
