/**
 * Bilingual country name: English in .txt, Chinese only in .yml.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import { buildBatchPrompt } from '../lib/batch.js'
import { Workbench } from '../lib/engine.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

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
  const payload = internals.countryQueuePayload({
    tag: 'BOH', name: 'Bohemia', nameZh: '波希米亚',
    government: 'monarchy', capital: '266', monarchName: 'Jan',
    adm: 4, dip: 3, mil: 5,
  }, 'modify')
  check('target_tag split', payload.target_tag === 'BOH', JSON.stringify(payload))
  check('script name is English only', payload.script_data?.name === 'Bohemia' && !/[\u4e00-\u9fff]/.test(payload.script_data.name), JSON.stringify(payload.script_data))
  check('localization_data Chinese', payload.localization_data?.BOH === '波希米亚', JSON.stringify(payload.localization_data))
  check('script data has no Chinese', !/[\u4e00-\u9fff]/.test(JSON.stringify(payload.script_data)), '')
  const splitName = internals.countryQueuePayload({ tag: 'BOH', name: 'Bohemia', nameZh: '波希米亚', monarchGivenName: 'Jan', monarchSurname: 'z Podebrad' }, 'modify')
  const rank = internals.countryQueuePayload({ tag: 'TMP', name: 'Templars', government_rank: '3' }, 'modify')
  check('government rank payload', rank.script_data?.government_rank === 3, JSON.stringify(rank.script_data))
  check('monarch given/surname split', splitName.script_data?.add_monarch?.name === 'Jan' && splitName.script_data?.add_monarch?.dynasty === 'z Podebrad', JSON.stringify(splitName.script_data?.add_monarch))
} else {
  console.log('skipped client helper checks (react unavailable)')
}

const built = buildBatchPrompt([{
  id: 'c1', targetType: 'country_history', action: 'modify',
  targetId: 'BOH', targetFile: 'history/countries/BOH - Bohemia.txt',
  data: {
    target_tag: 'BOH',
    script_data: { name: 'Bohemia', government: 'monarchy' },
    localization_data: { BOH: '波希米亚' },
  },
}])
check('prompt writes English name', built.prompt.includes('name = "Bohemia"'), '')
check('prompt writes Chinese yml', built.prompt.includes('BOH:0 "波希米亚"'), '')
check('prompt enforces BOM', built.prompt.includes('BOM'), '')
check('prompt forbids Chinese in txt', built.prompt.includes('严禁把中文写进脚本 name 字段'), '')

const client = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('two country name inputs', client.includes('国家名称 (英文 Key)') && client.includes('国家名称 (中文本地化)'), '')
check('placeholders present', client.includes('如 Bohemia') && client.includes('如 波希米亚'), '')
check('auto fill from loaded name', client.includes('loadedNames') && client.includes('nameZh = loadedNames.zh'), '')
check('monarch split inputs present', client.includes('君主名（名）') && client.includes('君主姓（姓/王朝）'), '')
check('government rank UI present', client.includes('开局政府等级') && client.includes('公国 / Duchy') && client.includes('帝国 / Empire'), '')
check('monarch birth date split', client.includes('updateDatePart') && client.includes("dateInputs('birthDate')") && client.includes("dateInputs('deathDate')"), '')
check('tag synced before queue/apply', client.includes('setActiveTag(tag)') && client.includes('const { setActiveTag } = useTagContext()'), '')
check('country payload wrapped in try/catch', client.includes('构建国家载荷失败'), '')


/* Deterministic writer: English in .txt, Chinese in BOM .yml. */
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eu4w-country-'))
  const eu4 = path.join(tmp, 'eu4')
  const mod = path.join(tmp, 'mod')
  fs.mkdirSync(path.join(eu4, 'history', 'countries'), { recursive: true })
  fs.mkdirSync(path.join(eu4, 'localisation'), { recursive: true })
  fs.mkdirSync(path.join(mod, 'history', 'countries'), { recursive: true })
  fs.writeFileSync(path.join(mod, 'descriptor.mod'), 'name="x"\n', 'utf8')
  fs.writeFileSync(path.join(eu4, 'history', 'countries', 'BOH - Bohemia.txt'), 'government = monarchy\n', 'utf8')
  fs.writeFileSync(path.join(eu4, 'localisation', 'vanilla_l_english.yml'), '\uFEFFl_english:\n BOH:0 "Bohemia"\n', 'utf8')
  const wb = new Workbench({ eu4Root: eu4, modDir: mod, eu4UserDir: '', statePath: path.join(tmp, 'state.json') })
  wb.init()
  // The test tree has no Juij patch; force the writer to treat it as standard mode.
  wb.state.eu4Root = eu4
  const result = await wb.applyCountryName({ tag: 'BOH', name: 'Bohemia', nameZh: '波希米亚' })
  check('direct writer ok', result.ok === true, JSON.stringify(result))
  const history = fs.readFileSync(path.join(mod, 'history', 'countries', 'BOH - Bohemia.txt'), 'utf8')
  check('history has English name only', history.includes('name = "Bohemia"') && !/[\u4e00-\u9fff]/.test(history), history)
  const historyBytes = fs.readFileSync(path.join(mod, 'history', 'countries', 'BOH - Bohemia.txt'))
  check('history .txt has no BOM', !(historyBytes[0] === 0xEF && historyBytes[1] === 0xBB && historyBytes[2] === 0xBF), Buffer.from(historyBytes.slice(0, 3)).toString('hex'))
  for (const rel of result.localisation || []) {
    const abs = path.join(mod, ...rel.split('/'))
    const buf = fs.readFileSync(abs)
    const text = buf.toString('utf8')
    check('BOM + Chinese for ' + rel, buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF && text.includes('BOH:0 "波希米亚"'), text)
  }
  fs.rmSync(tmp, { recursive: true, force: true })
}

if (failed) process.exit(1)
