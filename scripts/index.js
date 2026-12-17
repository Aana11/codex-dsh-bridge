import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import pkg from '../package.json' with { type: 'json' }
import en from '../locale/en.json' with { type: 'json' }

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const { name, author, homepage, version } = pkg
const commit = git('rev-parse', 'HEAD')
const tag = process.env.GITHUB_REF_NAME
if (process.env.GITHUB_REF_TYPE === 'tag') {
  assert.equal(tag, 'v' + version)
  assert.equal(git('rev-parse', tag + '^{commit}'), commit)
}
const versions = []
const refs = git('tag', '--merged', 'HEAD', '--sort=-version:refname').split('\n')
for (const ref of ['HEAD', ...refs.filter(r => /^v\d+\.\d+\.\d+$/.test(r) && r !== 'v' + version)]) {
  const p = JSON.parse(git('show', ref + ':package.json'))
  if (p.private) continue
  assert.equal(p.name, name)
  assert(p.dsh.bundle.patch && p.engines.dsh)
  if (ref !== 'HEAD') assert.equal(ref, 'v' + p.version)
  versions.push({
    version: p.version,
    publishTimestamp: Number(git('log', '-1', '--format=%ct', ref)),
    engines: { dsh: p.engines.dsh },
    source: { type: 'git', url: homepage, commit: git('rev-parse', ref + '^{commit}') },
  })
}
assert.equal(versions[0].version, version)
const title = en.meta.title
const description = { zh: pkg.description, en: en.meta.description }
const plugins = [{ name, title, description, author, homepage, metadata: { keywords: pkg.keywords }, repository: { url: homepage }, versions }]
mkdirSync('site', { recursive: true })
writeFileSync('site/index.json', JSON.stringify({ format: 1, title, plugins }, null, 2) + '\n')
