/**
 * Persistence + keep-alive + mission canvas contract.
 * localStorage is stubbed so the pure client helpers can be exercised in Node.
 */
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

const store = new Map()
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
}

const candidates = [path.join(process.env.DSH_PROFILE_DIR || '', 'package.json'), path.join(here, '..', 'package.json'), path.join(process.env.USERPROFILE || '', '.dsh', 'profiles', 'desktop', 'package.json')]
let React = null
let ReactDOMServer = null
for (const manifest of candidates) {
  if (!manifest || !existsSync(manifest)) continue
  try { const req = createRequire(manifest); React = req('react'); ReactDOMServer = req('react-dom/server'); break } catch { React = null }
}
if (!React) { console.log('react unavailable'); process.exit(1) }

let factory = null
globalThis.window = { __ModuleLoader__: { load(definition) { factory = definition.factory } } }
await import('../client.js')
const plugin = factory((name) => { if (name === 'react') return React; throw new Error(name) })
const internals = plugin.testInternals

const snapshot = {
  version: 1,
  savedAt: 123,
  dirty: true,
  tab: 'missions',
  activeTag: 'TBO',
  forms: {
    eventForm: { id: 'hus_event.1', title: '布拉格之战', conditions: [{ type: 'controls', value: '2664' }] },
    missionForm: { nodes: [{ id: 'n1', x: 120, y: 80, rewards: [{ effect: 'add_prestige', value: '10' }] }] },
    'missionForm.canvas': { x: -40, y: 20, zoom: 1.2 },
    'ui.vanillaIsolation': true,
  },
  queue: [{ targetType: 'event', action: 'modify', targetId: 'hus_event.1', data: { id: 'hus_event.1' } }],
  vanillaIsolation: true,
}
check('workspace write', internals.writeWorkspace(snapshot) === true, '')
const loaded = internals.readWorkspace()
check('workspace round-trip', loaded && loaded.tab === 'missions' && loaded.activeTag === 'TBO' && loaded.queue.length === 1, JSON.stringify(loaded))
check('canvas x/y/zoom persisted', loaded.forms['missionForm.canvas'].x === -40 && loaded.forms['missionForm.canvas'].zoom === 1.2, '')
check('English condition key', loaded.forms.eventForm.conditions[0].type === 'controls' && loaded.forms.eventForm.conditions[0].value === '2664', '')
check('BOM helper', internals.withUtf8Bom('l_simp_chinese:\n x:0 "中文"').charCodeAt(0) === 0xFEFF, '')
check('emergency key separate', (() => { internals.writeWorkspace(snapshot, true); return Boolean(internals.readWorkspace(internals.EMERGENCY_KEY)) })())
internals.clearWorkspace()
check('clear workspace', internals.readWorkspace() === null && internals.readWorkspace(internals.EMERGENCY_KEY) === null, '')

const missionHtml = internals.renderTabForTest('MissionsTab', React, ReactDOMServer, { state: { currentStartDate: '1437.1.1' } })
check('mission canvas keeps transform', missionHtml.includes('translate(') && missionHtml.includes('scale('), '')
check('mission zoom control rendered', missionHtml.includes('画布缩放') || missionHtml.includes('mission.canvasView'), '')
check('mission form keys include canvas', internals.TAB_FORM_KEYS.missions.includes('missionForm.canvas'), '')
const panelHtml = ReactDOMServer.renderToStaticMarkup(React.createElement(internals.Panel))
check('panel renders after persistence changes', panelHtml.includes('eu4w-root') && panelHtml.includes('eu4w-tabpane'), '')

if (failed) process.exit(1)
