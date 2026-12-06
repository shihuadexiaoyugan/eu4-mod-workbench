/**
 * Bookmark schema + local writer + lucky nation prompt.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bookmarkScript, bookmarkLocalisation, validateBookmark } from '../lib/bookmark.js'
import { buildBatchPrompt } from '../lib/batch.js'
import { Workbench } from '../lib/engine.js'
import { buildSlicedPrompts, SLICED_SYSTEM_PROMPT } from '../lib/pipeline.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

const config = { id: 'hussite_war', display_name: '胡斯战争', description: '开局书签', date: '1437.1.1', countries: ['TBO', 'BOH'] }
const validation = validateBookmark(config, new Set(['TBO', 'BOH']))
check('bookmark validation', validation.ok === true && validation.nameKey === 'hussite_war_name', JSON.stringify(validation))
const script = bookmarkScript(config)
check('vanilla bookmark shape', script.includes('bookmark = {') && script.includes('name = "hussite_war_name"') && script.includes('date = 1437.1.1') && script.includes('country = TBO') && !script.includes('[TBO]'), script)
const loc = bookmarkLocalisation(config)
check('bookmark localisation keys', loc.includes('hussite_war_name:0 "胡斯战争"') && loc.includes('hussite_war_desc:0 "开局书签"'), loc)
const client = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('bookmark UI present', client.includes('剧本编辑器（Bookmarks）') && client.includes('/country/tags') && client.includes('/bookmark/apply'), '')
check('lucky checkbox present', client.includes('设为幸运国') && client.includes('lucky_nation'), '')
check('bad tag rejected', validateBookmark({ ...config, countries: ['NOPE'] }, new Set(['TBO'])).ok === false, '')

const lucky = buildBatchPrompt([{
  id: 'l1', targetType: 'country_history', action: 'modify', targetId: 'TBO',
  targetFile: 'history/countries/TBO - Tabor.txt',
  data: { target_tag: 'TBO', is_lucky: true, script_data: { name: 'Tabor' } },
}])
check('lucky batch permanent modifier', lucky.prompt.includes('lucky_nation') && lucky.prompt.includes('duration = -1'), '')
const sliced = buildSlicedPrompts([{
  id: 'l1', targetType: 'country_history', action: 'modify', targetId: 'TBO',
  targetFile: 'history/countries/TBO - Tabor.txt',
  data: { target_tag: 'TBO', is_lucky: true },
}], { modRoot: os.tmpdir(), eu4Root: '' })
check('lucky sliced prompt', sliced[0].prompt.includes('lucky_nation') && sliced[0].prompt.includes('duration = -1') && sliced[0].prompt.includes(SLICED_SYSTEM_PROMPT), sliced[0].prompt)
check('bookmark batch prompt shape', (() => {
  const b = buildBatchPrompt([{
    id: 'b1', targetType: 'bookmark', action: 'create', targetId: 'hussite_war',
    targetFile: 'common/bookmarks/zz_eu4_workbench_bookmarks.txt', data: { bookmark: config },
  }])
  return b.prompt.includes('country = TBO') && b.prompt.includes('hussite_war_name') && b.prompt.includes('不要写成 `[TAG] = { ... }`')
})(), '')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eu4w-bm-'))
const eu4 = path.join(tmp, 'eu4')
const mod = path.join(tmp, 'mod')
fs.mkdirSync(path.join(eu4, 'common', 'country_tags'), { recursive: true })
fs.mkdirSync(path.join(mod, 'common', 'country_tags'), { recursive: true })
fs.mkdirSync(path.join(mod, 'common', 'bookmarks'), { recursive: true })
fs.writeFileSync(path.join(mod, 'descriptor.mod'), 'name="x"\n')
fs.writeFileSync(path.join(eu4, 'common', 'country_tags', '00_countries.txt'), 'TBO = "countries/TBO.txt"\nBOH = "countries/BOH.txt"\nHUN = "countries/HUN.txt"\n', 'utf8')
const wb = new Workbench({ eu4Root: eu4, modDir: mod, eu4UserDir: '', statePath: path.join(tmp, 'state.json') })
wb.init()
wb.state.eu4Root = eu4
const result = await wb.applyBookmark(config)
check('bookmark local writer ok', result.ok === true, JSON.stringify(result))
check('first write is a create', result.updated === false, JSON.stringify(result))
const written = fs.readFileSync(path.join(mod, 'common', 'bookmarks', 'zz_eu4_workbench_bookmarks.txt'), 'utf8')
check('bookmark file exact', written.includes('bookmark = {') && written.includes('date = 1437.1.1') && written.includes('country = TBO'), written)
for (const rel of result.localisation || []) {
  const abs = path.join(mod, ...rel.split('/'))
  const bytes = fs.readFileSync(abs)
  const text = bytes.toString('utf8')
  check('bookmark yml BOM/keys ' + rel, bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF && text.includes('hussite_war_name:0 "胡斯战争"'), text)
}
// 写入游戏内容 gets clicked more than once in practice: the second click has to
// update the same block instead of failing with "already exists".
const again = await wb.applyBookmark({ ...config, description: '开局书签（已更新）' })
check('bookmark re-apply updates', again.ok === true && again.updated === true, JSON.stringify(again))
const afterRepeat = fs.readFileSync(path.join(mod, 'common', 'bookmarks', 'zz_eu4_workbench_bookmarks.txt'), 'utf8')
check('no duplicate bookmark block', (afterRepeat.match(/bookmark = \{/g) || []).length === 1, afterRepeat)
const locAfter = fs.readFileSync(path.join(mod, 'localisation', 'zz_eu4_workbench_bookmarks_l_simp_chinese.yml'), 'utf8')
check('re-apply rewrote the description key', locAfter.includes('hussite_war_desc:0 "开局书签（已更新）"'), locAfter)

fs.rmSync(tmp, { recursive: true, force: true })

const { buildAIPayload } = await import('../lib/ai.js')
const mp = buildAIPayload('mission', 'update', { file: 'missions/hussite_tbo_missions.txt', tag: 'TBO', nodes: [{ id: 'hussite_unify_bohemia', name: 'hussite_unify_bohemia', isNew: false }] })
check('mission localisation keys use _title', mp.prompt.includes('<mission_id>_title') && mp.prompt.includes('NOT `<id>.title`'), mp.prompt.slice(0, 200))

if (failed) process.exit(1)
