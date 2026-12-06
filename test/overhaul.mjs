/**
 * Overhaul skeleton mode: mark vanilla only, protect mod IDs, prompt sections.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripVanillaSkeleton, buildBatchPrompt } from '../lib/batch.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

const items = [
  { id: 'v1', targetType: 'event', action: 'modify', targetId: 'flavor_boh.1', targetFile: 'events/flavorBOH.txt', data: { id: 'flavor_boh.1', source: 'vanilla' } },
  { id: 'm1', targetType: 'event', action: 'create', targetId: 'my_mod.1', targetFile: 'events/my_mod.txt', data: { id: 'my_mod.1', source: 'mod' } },
  { id: 'm2', targetType: 'decision', action: 'create', targetId: 'my_mod.dec', targetFile: 'decisions/my_mod.txt', data: { id: 'my_mod.dec', source: 'vanilla' } },
  { id: 'v2', targetType: 'mission', action: 'modify', targetId: 'old_mission', targetFile: 'missions/00_Generic_missions.txt', data: { id: 'old_mission', source: 'vanilla' } },
]
const marked = stripVanillaSkeleton(items)
check('vanilla event marked', marked[0].data.to_be_stripped === true && marked[0].data.strip_action === 'strip_vanilla_skeleton', '')
check('mod source not marked', marked[1].data.to_be_stripped === undefined, '')
check('protected prefix not marked even if source vanilla', marked[2].data.to_be_stripped === undefined, JSON.stringify(marked[2].data))
check('vanilla mission marked', marked[3].data.to_be_stripped === true, '')
check('original array not mutated', items[0].data.to_be_stripped === undefined, '')

const built = buildBatchPrompt(items, { isOverhaulMode: true, protectedIdPrefixes: ['my_mod.'] })
check('payload overhaul marker', built.payload.overhaul && built.payload.overhaul.action === 'strip_vanilla_skeleton', JSON.stringify(built.payload.overhaul))
check('payload protected prefixes', (built.payload.overhaul.protected_id_prefixes || []).includes('my_mod.'), '')
check('prompt has skeleton section', built.prompt.includes('[Overhaul skeleton / 原版骨架清洗]') && built.prompt.includes('always = no'), '')
check('prompt protects mod ids', built.prompt.includes('严禁给 Mod 自定义 ID'), '')
check('prompt preserves localisation keys', built.prompt.includes('title/desc/option name 占位键'), '')
const normal = buildBatchPrompt(items, {})
check('overhaul off has no marker', normal.payload.overhaul === undefined && !normal.prompt.includes('[Overhaul skeleton'), '')

const client = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('store isOverhaulMode defined', client.includes("useFormState('ui.isOverhaulMode', false)"), '')
check('UI warning text present', client.includes('【完全覆盖】') && client.includes('空壳化') && client.includes('小修小改的模组请务必关闭'), '')
check('batch sends isOverhaulMode', client.includes("isOverhaulMode") && client.includes("'/queue/build'"), '')

if (failed) process.exit(1)
