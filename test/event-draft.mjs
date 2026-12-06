/**
 * New-event draft must become a visible canvas node before the file exists.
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
const candidates = [path.join(process.env.DSH_PROFILE_DIR || '', 'package.json'), path.join(here, '..', 'package.json'), path.join(process.env.USERPROFILE || '', '.dsh', 'profiles', 'desktop', 'package.json')]
let React = null
let ReactDOMServer = null
for (const manifest of candidates) {
  if (!manifest || !fs.existsSync(manifest)) continue
  try { const req = createRequire(manifest); React = req('react'); ReactDOMServer = req('react-dom/server'); break } catch { React = null }
}
if (!React) { console.log('react unavailable'); process.exit(1) }

let factory = null
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
globalThis.window = { __ModuleLoader__: { load(definition) { factory = definition.factory } } }
await import('../client.js')
const internals = factory((name) => { if (name === 'react') return React; throw new Error(name) }).testInternals

internals.updateFormMemory('eventForm', {
  file: 'events/zz_eu4_workbench_events.txt',
  id: 'draft_event.1',
  kind: 'country_event',
  namespace: 'draft_event',
  title: 'Draft',
  desc: '',
  targetTag: 'TBO',
  conditions: [],
  options: [{ name: '', effects: [] }],
})
internals.updateFormMemory('eventForm.isNew', true)
const html = internals.renderTabForTest('EventsTab', React, ReactDOMServer, { state: { currentStartDate: '1437.1.1' }, hideVanilla: true })
check('draft event node visible on canvas', html.includes('draft_event.1'), html.slice(0, 80))
check('draft node survives vanilla-only view filter', html.includes('eu4w-node'), '')
check('source tag is mod', internals.stripSourceTags({ source: 'mod', id: 'x' }).source === undefined, '')
const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('event node drag handler present', source.includes('setEventPositions') && source.includes('eventForm.nodePositions') && source.includes('eventCanvasRef'), '')
check('draft click stays in new mode', source.includes('if (!n.isNew) setIsNew(false)'), '')

if (failed) process.exit(1)
