/**
 * Mission canvas coordinate contract: 100px grid snap + integer JSON.
 */
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import path from 'node:path'
import fs from 'node:fs'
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
  if (!manifest || !existsSync(manifest)) continue
  try { const req = createRequire(manifest); React = req('react'); ReactDOMServer = req('react-dom/server'); break } catch { React = null }
}
if (!React) { console.log('react unavailable'); process.exit(1) }

let factory = null
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
globalThis.window = { __ModuleLoader__: { load(definition) { factory = definition.factory } } }
await import('../client.js')
const plugin = factory((name) => { if (name === 'react') return React; throw new Error(name) })
const internals = plugin.testInternals

check('grid size is 100', internals.MISSION_GRID_SIZE === 100, String(internals.MISSION_GRID_SIZE))
check('105.3 snaps to 100', internals.snapMissionCoordinate(105.3) === 100, String(internals.snapMissionCoordinate(105.3)))
check('149.9 snaps to 100', internals.snapMissionCoordinate(149.9) === 100, String(internals.snapMissionCoordinate(149.9)))
check('150 snaps to 200', internals.snapMissionCoordinate(150) === 200, String(internals.snapMissionCoordinate(150)))
const pos = internals.missionPositionOf({ x: 105.3, y: 217.8 })
check('payload position is integer', Number.isInteger(pos.x) && Number.isInteger(pos.y) && pos.x === 105 && pos.y === 218, JSON.stringify(pos))
const nodeJson = internals.missionNodePayload({ id: 'mission_1', title: 'MISSION_TITLE', x: 105.3, y: 217.8 })
check('queue node data.title/position shape', nodeJson.id === 'mission_1' && nodeJson.data.title === 'MISSION_TITLE' && nodeJson.data.position.x === 105 && nodeJson.data.position.y === 218, JSON.stringify(nodeJson.data))

const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('X input rendered', source.includes("t('mission.posX')"), '')
check('Y input rendered', source.includes("t('mission.posY')"), '')
check('reset origin rendered', source.includes("t('mission.posReset')"), '')
check('grid snap button rendered', source.includes("t('mission.posSnap')"), '')
check('drag stop snaps to grid', source.includes('snapGrid(n.x)') && source.includes('snapGrid(n.y)'), '')
check('arrow-key nudge implemented', source.includes('ArrowLeft') && source.includes('e.shiftKey ? GRID : 10'), '')
const html = internals.renderTabForTest('MissionsTab', React, ReactDOMServer, { state: { currentStartDate: '1437.1.1' } })
check('mission tab renders', html.includes('eu4w'), '')

if (failed) process.exit(1)
