/**
 * Isolation is view-only: data APIs must not accept the filter, and the
 * queue/AI payload must be stripped of the UI-only source tag.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

const client = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
const server = fs.readFileSync(path.join(here, '..', 'lib', 'server.ts'), 'utf8')
check('client never sends only_mod to data APIs', !/api\('[^']*only_mod/.test(client), '')
check('server ignores only_mod on events graph', !server.includes("onlyMod: url.searchParams.get('only_mod')"), '')
check('server ignores only_mod on event catalog', !server.includes('catalog.items || []).filter'), '')
check('server ignores only_mod on decisions', !server.includes('decisionsForTag(url.searchParams.get(\'tag\') || \'\', url.searchParams.get(\'refresh\') === \'1\', url.searchParams.get(\'only_mod\')'), '')
check('server ignores only_mod on missions', !server.includes("findMissionsForTag(url.searchParams.get('tag') || '', url.searchParams.get('only_mod')"), '')
check('server ignores only_mod on ideas', !server.includes("nationalIdeasFile(url.searchParams.get('tag') || '', url.searchParams.get('only_mod')"), '')
check('view keeps unknown/mod source', client.includes("n.source !== 'vanilla'") || client.includes("item.source !== 'vanilla'"), '')
check('hideVanilla defined in store', client.includes("const hideVanilla = vanillaIsolation !== false"), '')
check('no-clear warning in UI', client.includes('只影响列表/画布显示'), '')
check('queue helper strips source', client.includes('function stripSourceTags') && client.includes('stripSourceTags(value)'), '')

const candidates = [path.join(process.env.DSH_PROFILE_DIR || '', 'package.json'), path.join(here, '..', 'package.json'), path.join(process.env.USERPROFILE || '', '.dsh', 'profiles', 'desktop', 'package.json')]
let React = null
for (const manifest of candidates) {
  if (!manifest || !fs.existsSync(manifest)) continue
  try { React = createRequire(manifest)('react'); break } catch { React = null }
}
if (React) {
  let factory = null
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  globalThis.window = { __ModuleLoader__: { load(definition) { factory = definition.factory } } }
  await import('../client.js')
  const internals = factory((name) => { if (name === 'react') return React; throw new Error(name) }).testInternals
  const clean = internals.stripSourceTags({ id: 'mission_1', source: 'mod', data: { source: 'mod', position: { x: 100, y: 200 } } })
  check('strip source recursively', clean.source === undefined && clean.data.source === undefined && clean.data.position.x === 100, JSON.stringify(clean))
  const node = internals.missionNodePayload({ id: 'mission_1', title: 'T', x: 105, y: 210, source: 'mod' })
  check('queue node has no source', node.source === undefined && node.position.x === 105, JSON.stringify(node))
  check('scope filter is available', typeof internals.filterOptionsByScope === 'function', '')
}

if (failed) process.exit(1)
