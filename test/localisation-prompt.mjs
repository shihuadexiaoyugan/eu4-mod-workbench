/**
 * The localisation HOWTO must be present in every editing prompt family.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOCALISATION_PROMPT } from '../lib/localisation-rules.js'
import { buildBatchPrompt } from '../lib/batch.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

check('mentions Juij private mode', LOCALISATION_PROMPT.includes('JUIJ PRIVATE MODE'))
check('mentions winmm/pattern detection', LOCALISATION_PROMPT.includes('winmm.dll') && LOCALISATION_PROMPT.includes('pattern_eu4_jps_2.log'))
check('mentions source simp_chinese file', LOCALISATION_PROMPT.includes('_l_simp_chinese.yml'))
check('mentions in-place l_english', LOCALISATION_PROMPT.includes('edited IN PLACE'))
check('forbids replace/', LOCALISATION_PROMPT.includes('localisation/replace/'))
check('mentions build tool', LOCALISATION_PROMPT.includes('tools\\build_zh_text.py'))
check('mentions forbidden bytes', LOCALISATION_PROMPT.includes('0x5C') && LOCALISATION_PROMPT.includes('Illegal break character'))
check('mentions restart', LOCALISATION_PROMPT.includes('restart EU4'))

const batch = buildBatchPrompt([{
  id: 'e1', targetType: 'event', action: 'create', targetId: 'x.1',
  targetFile: 'events/x.txt', data: { id: 'x.1' },
}])
check('batch prompt carries rules', batch.prompt.includes('JUIJ PRIVATE MODE') && batch.prompt.includes('tools\\build_zh_text.py'), '')

const client = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('country UI warns about native source', client.includes('中文') && client.includes('BOM'), '')

if (failed) process.exit(1)
