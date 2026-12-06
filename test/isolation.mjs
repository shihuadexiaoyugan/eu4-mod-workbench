/**
 * Content isolation + safe vanilla override.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Workbench } from '../lib/engine.js'

let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eu4w-iso-'))
const eu4 = path.join(tmp, 'eu4')
const mod = path.join(tmp, 'mod')
fs.mkdirSync(path.join(eu4, 'events'), { recursive: true })
fs.mkdirSync(path.join(eu4, 'decisions'), { recursive: true })
fs.mkdirSync(path.join(eu4, 'missions'), { recursive: true })
fs.mkdirSync(path.join(eu4, 'common', 'ideas'), { recursive: true })
fs.mkdirSync(path.join(mod, 'events'), { recursive: true })
fs.mkdirSync(path.join(mod, 'decisions'), { recursive: true })
fs.mkdirSync(path.join(mod, 'missions'), { recursive: true })
fs.mkdirSync(path.join(mod, 'common', 'ideas'), { recursive: true })
fs.writeFileSync(path.join(mod, 'descriptor.mod'), 'name="x"\n', 'utf8')

fs.writeFileSync(path.join(eu4, 'events', 'vanilla.txt'), 'namespace = test\ncountry_event = { id = test.1 title = test.1.t }\n', 'utf8')
fs.writeFileSync(path.join(mod, 'events', 'mod.txt'), 'namespace = test\ncountry_event = { id = test.2 title = test.2.t }\n', 'utf8')
fs.writeFileSync(path.join(eu4, 'decisions', 'vanilla.txt'), 'country_decisions = { van_dec = { potential = { tag = BOH } } }\n', 'utf8')
fs.writeFileSync(path.join(mod, 'decisions', 'mod.txt'), 'country_decisions = { mod_dec = { potential = { tag = BOH } } }\n', 'utf8')
fs.writeFileSync(path.join(eu4, 'missions', 'BOH_missions.txt'), 'missions = { van_mission = { icon = x } }\n', 'utf8')
fs.writeFileSync(path.join(mod, 'missions', 'BOH_missions.txt'), 'missions = { mod_mission = { icon = x } }\n', 'utf8')
fs.writeFileSync(path.join(eu4, 'common', 'ideas', 'BOH_ideas.txt'), 'BOH_ideas = { start = { x = 1 } }\n', 'utf8')
fs.writeFileSync(path.join(mod, 'common', 'ideas', 'BOH_ideas.txt'), 'BOH_ideas = { start = { y = 1 } }\n', 'utf8')

const wb = new Workbench({ eu4Root: eu4, modDir: mod, eu4UserDir: '', statePath: path.join(tmp, 'state.json') })
wb.init()

const all = await wb.queryEvents({ namespace: 'test' })
const only = await wb.queryEvents({ namespace: 'test', onlyMod: true })
check('all events include vanilla + mod', (all.nodes || []).length === 2, JSON.stringify((all.nodes || []).map(n => n.source)))
check('onlyMod hides vanilla events', (only.nodes || []).length === 1 && only.nodes[0].id === 'test.2', JSON.stringify(only.nodes))

const decisionsAll = await wb.decisionsForTag('BOH')
const decisionsMod = await wb.decisionsForTag('BOH', false, true)
check('onlyMod hides vanilla decisions', decisionsAll.items.length === 2 && decisionsMod.items.length === 1 && decisionsMod.items[0].id === 'mod_dec', JSON.stringify(decisionsMod.items))

const missionAll = await wb.findMissionsForTag('BOH')
const missionMod = await wb.findMissionsForTag('BOH', true)
check('onlyMod missions resolve mod file', String(missionAll.path).endsWith('BOH_missions.txt') && missionAll.source === 'mod' && missionMod.source === 'mod', JSON.stringify({ all: missionAll.source, mod: missionMod.source }))

const ideasMod = await wb.nationalIdeasFile('BOH', true)
check('onlyMod ideas load mod file', ideasMod.exists === true && ideasMod.file.includes('BOH_ideas.txt'), JSON.stringify(ideasMod.file))

/* Safe override: copy vanilla event into Mod, never touch the original. */
const vanillaEvent = path.join(eu4, 'events', 'vanilla.txt')
const before = fs.readFileSync(vanillaEvent, 'utf8')
const overridden = await wb.overrideVanillaFile('events/vanilla.txt')
check('override creates mod copy', overridden.ok === true && overridden.created === true && fs.existsSync(path.join(mod, 'events', 'vanilla.txt')), JSON.stringify(overridden))
check('override leaves vanilla untouched', fs.readFileSync(vanillaEvent, 'utf8') === before, '')
const again = await wb.overrideVanillaFile('events/vanilla.txt')
check('override is idempotent', again.ok === true && again.created === false, '')
check('override path stays under mod', overridden.absolute.startsWith(mod), overridden.absolute)

fs.rmSync(tmp, { recursive: true, force: true })
if (failed) process.exit(1)
