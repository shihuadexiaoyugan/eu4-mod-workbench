/**
 * Local safety pipeline: one block → one AI call → Node writes → read-back.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runChangePipeline, extractTargetBlock } from '../lib/pipeline.js'
import { Workbench } from '../lib/engine.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

const text = 'namespace = x\n\ncountry_event = {\n\tid = hus_event.1\n\ttitle = "hus_event.1.t"\n}\n\ncountry_event = {\n\tid = hus_event.2\n}\n'
const found = extractTargetBlock(text, 'hus_event.1')
check('extract event block', found && found.block.includes('hus_event.1') && !found.block.includes('hus_event.2'), found?.block)

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eu4w-pipe-'))
const mod = path.join(tmp, 'mod')
fs.mkdirSync(path.join(mod, 'events'), { recursive: true })
fs.writeFileSync(path.join(mod, 'descriptor.mod'), 'name="x"\n')
const eventFile = path.join(mod, 'events', 'x.txt')
fs.writeFileSync(eventFile, text, 'utf8')
const prompts = []
const ai = {
  async generate(prompt) {
    prompts.push(prompt)
    return 'country_event = {\n\tid = hus_event.1\n\ttitle = "hus_event.1.t"\n\tadd_prestige = 10\n}'
  },
}
const items = [{
  id: 'c1', targetType: 'event', action: 'modify', targetId: 'hus_event.1',
  targetFile: 'events/x.txt', data: { id: 'hus_event.1', options: [] },
}]
const results = await runChangePipeline(items, { modRoot: mod, eu4Root: '', ai })
check('modify pipeline ok', results[0]?.ok === true, JSON.stringify(results))
const written = fs.readFileSync(eventFile, 'utf8')
check('target block replaced', written.includes('add_prestige = 10') && written.includes('hus_event.2'), written)
check('no BOM in .txt', !(fs.readFileSync(eventFile)[0] === 0xEF && fs.readFileSync(eventFile)[1] === 0xBB), '')
check('one call per item', prompts.length === 1, String(prompts.length))
check('prompt is sliced', prompts[0].includes('这是原代码') && prompts[0].includes('hus_event.1') && !prompts[0].includes('路径契约') && !prompts[0].includes('hus_event.2'), prompts[0].slice(0, 180))

const createAi = { async generate() { return 'country_event = {\n\tid = new.1\n}' } }
const createResult = await runChangePipeline([{
  id: 'c2', targetType: 'event', action: 'create', targetId: 'new.1',
  targetFile: 'events/new.txt', data: { id: 'new.1' },
}], { modRoot: mod, eu4Root: '', ai: createAi })
check('create pipeline ok', createResult[0]?.ok === true && fs.existsSync(path.join(mod, 'events', 'new.txt')), JSON.stringify(createResult))

const deleteResult = await runChangePipeline([{
  id: 'c3', targetType: 'event', action: 'delete', targetId: 'hus_event.1',
  targetFile: 'events/x.txt', data: { deleteNodeId: 'hus_event.1' },
}], { modRoot: mod, eu4Root: '', ai: { async generate() { return '' } } })
check('delete pipeline ok', deleteResult[0]?.ok === true && !fs.readFileSync(eventFile, 'utf8').includes('hus_event.1'), JSON.stringify(deleteResult))

const missionFile = path.join(mod, 'missions', 'tree.txt')
fs.mkdirSync(path.dirname(missionFile), { recursive: true })
fs.writeFileSync(missionFile, '# 中文注释\nold_mission = {\n\ttrigger = { always = yes }\n}\n\nnew_mission = {\n\ttrigger = { always = yes }\n}\n', 'utf8')
const missionAi = { async generate(prompt) { return 'new_mission = {\n\ttrigger = { tag = TBO }\n}' } }
const missionResult = await runChangePipeline([{
  id: 'm1', targetType: 'mission', action: 'modify',
  targetId: 'missions/tree.txt', targetFile: 'missions/tree.txt',
  data: { file: 'missions/tree.txt', removedNodeIds: ['old_mission'], nodes: [{ id: 'new_mission' }] },
}], { modRoot: mod, eu4Root: '', ai: missionAi })
const missionText = fs.readFileSync(missionFile, 'utf8')
check('mission file-level target resolves node ids', missionResult[0]?.ok === true && !missionText.includes('old_mission') && missionText.includes('tag = TBO'), JSON.stringify(missionResult))
check('CJK comments preserved', missionText.includes('# 中文注释'), missionText.slice(0, 80))

const countryFile = path.join(mod, 'history', 'countries', 'YUA - Yuan.txt')
fs.mkdirSync(path.dirname(countryFile), { recursive: true })
fs.writeFileSync(countryFile, 'government = monarchy\n\n1260.5.5 = {\n\tmonarch = {\n\t\tname = "Kublai"\n\t\tdynasty = "Borjigin"\n\t}\n}\n', 'latin1')
const countryAi = { async generate(prompt) {
  if (!prompt.includes('这是原文件')) throw new Error('country history must use whole-file prompt')
  return 'government = monarchy\n\n1437.1.1 = {\n\tmonarch = {\n\t\tname = "Jan"\n\t\tdynasty = "z Podebrad"\n\t\tadm = 4\n\t}\n}\n'
} }
const countryResult = await runChangePipeline([{
  id: 'c5', targetType: 'country_history', action: 'modify', targetId: 'YUA',
  targetFile: 'history/countries/YUA - Yuan.txt',
  data: { target_tag: 'YUA', script_data: { add_monarch: { name: 'Jan', dynasty: 'z Podebrad' } } },
}], { modRoot: mod, eu4Root: '', ai: countryAi })
check('country history whole-file pipeline ok', countryResult[0]?.ok === true && fs.readFileSync(countryFile, 'latin1').includes('z Podebrad'), JSON.stringify(countryResult))

// A wrapped history file is silently ignored by the game (no government, no
// ruler), so the pipeline must refuse it instead of writing it.
const wrappedResult = await runChangePipeline([{
  id: 'c5b', targetType: 'country_history', action: 'modify', targetId: 'YUA',
  targetFile: 'history/countries/YUA - Yuan.txt',
  data: { target_tag: 'YUA' },
}], { modRoot: mod, eu4Root: '', ai: { async generate() {
  return 'name = "Nurgan"\nYUA = {\n\tgovernment = tribal\n\tmonarch = {\n\t\tname = "Jan"\n\t}\n}\n'
} } })
check('wrapped country history rejected', wrappedResult[0]?.ok === false && /没有 `name` 字段/.test(wrappedResult[0].error || ''), JSON.stringify(wrappedResult[0]))
check('wrapped history not written', !fs.readFileSync(countryFile, 'latin1').includes('YUA = {'), '')

const wrapperOnlyResult = await runChangePipeline([{
  id: 'c5c', targetType: 'country_history', action: 'modify', targetId: 'YUA',
  targetFile: 'history/countries/YUA - Yuan.txt',
  data: { target_tag: 'YUA' },
}], { modRoot: mod, eu4Root: '', ai: { async generate() {
  return 'YUA = {\n\tgovernment = tribal\n}\n'
} } })
check('tag wrapper rejected', wrapperOnlyResult[0]?.ok === false && /包裹/.test(wrapperOnlyResult[0].error || ''), JSON.stringify(wrapperOnlyResult[0]))

const tagResult = await runChangePipeline([{
  id: 't1', targetType: 'new_tag', action: 'create', targetId: 'NTR',
  targetFile: 'history/countries/NTR - NewTag.txt',
  data: { tag: 'NTR', name: 'New Tag', nameZh: '新标签' },
}], { modRoot: mod, eu4Root: '', activeLanguage: 'l_english', ai: { async generate() { return 'government = monarchy\n' } } })
check('new tag creates registration', tagResult[0]?.ok === true && fs.readFileSync(path.join(mod, 'common', 'country_tags', 'zz_eu4_workbench_countries.txt'), 'utf8').includes('NTR = "countries/NTR.txt"'), JSON.stringify(tagResult))
check('new tag creates definition', fs.existsSync(path.join(mod, 'common', 'countries', 'NTR.txt')), '')
check('new tag creates localisation', fs.readFileSync(path.join(mod, 'localisation', 'zz_eu4_workbench_newtags_l_english.yml'), 'utf8').includes('NTR:0 "新标签"'), '')

const ideasResult = await runChangePipeline([{
  id: 'i1', targetType: 'national_ideas', action: 'create', targetId: 'NID',
  targetFile: 'common/ideas/NID_ideas.txt',
  data: { tag: 'NID', traditions: [], ambition: {}, ideas: [] },
}], { modRoot: mod, eu4Root: '', ai: { async generate() { return 'NID_ideas = {\n\tstart = {\n\t\tdiscipline = 0.05\n\t}\n}\n' } } })
check('national ideas create/readback', ideasResult[0]?.ok === true && fs.existsSync(path.join(mod, 'common', 'ideas', 'NID_ideas.txt')), JSON.stringify(ideasResult))

// Juij mode: the loadable `_l_english.yml` must carry the private encoding,
// while the simp_chinese file stays the human-readable Chinese source.
const fakeEu4 = path.join(tmp, 'eu4')
fs.mkdirSync(fakeEu4, { recursive: true })
fs.writeFileSync(path.join(fakeEu4, 'winmm.dll'), '')
fs.writeFileSync(path.join(fakeEu4, 'pattern_eu4_jps_2.log'), '')
const juijTagResult = await runChangePipeline([{
  id: 't2', targetType: 'new_tag', action: 'create', targetId: 'JUI',
  targetFile: 'history/countries/JUI - Juij.txt',
  data: { tag: 'JUI', name: 'Juij Tag', nameZh: '奴儿干' },
}], { modRoot: mod, eu4Root: fakeEu4, activeLanguage: 'l_english', ai: { async generate() { return 'government = monarchy\n' } } })
const juijEnglish = fs.readFileSync(path.join(mod, 'localisation', 'zz_eu4_workbench_newtags_l_english.yml'))
const juijChinese = fs.readFileSync(path.join(mod, 'localisation', 'zz_eu4_workbench_newtags_l_simp_chinese.yml'), 'utf8')
check('juij mode encodes loadable localisation', juijTagResult[0]?.ok === true && [...juijEnglish].some((b) => b >= 0x10 && b <= 0x13) && !juijEnglish.toString('utf8').includes('奴儿干'), [...juijEnglish].map((b) => b.toString(16)).join(','))
check('juij mode keeps readable Chinese source', juijChinese.includes('JUI:0 "奴儿干"'), juijChinese.trim())

const escape = await runChangePipeline([{
  id: 'c4', targetType: 'event', action: 'create', targetId: 'x', targetFile: '../outside.txt', data: {},
}], { modRoot: mod, eu4Root: '', ai: createAi })
check('path escape rejected', escape[0]?.ok === false && /escape|invalid/i.test(escape[0].error || ''), JSON.stringify(escape[0]))

fs.rmSync(tmp, { recursive: true, force: true })

if (failed) process.exit(1)
