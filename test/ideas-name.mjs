/**
 * National ideas: unique per-tag IDs + complete localisation keys.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildBatchPrompt } from '../lib/batch.js'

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
  check('generic idea_1 becomes TMP_idea_1', internals.normalizeIdeaId('TMP', 'idea_1', 0) === 'TMP_idea_1', '')
  check('existing TMP_idea_3 kept', internals.normalizeIdeaId('TMP', 'TMP_idea_3', 2) === 'TMP_idea_3', '')
  check('foreign boh_idea_1 replaced', internals.normalizeIdeaId('TMP', 'boh_idea_1', 0) === 'TMP_idea_1', '')
}

const built = buildBatchPrompt([{
  id: 'i1', targetType: 'national_ideas', action: 'modify', targetId: 'TMP',
  targetFile: 'common/ideas/TMP_ideas.txt',
  data: {
    tag: 'TMP',
    traditions: [{ modifier: 'discipline', value: 0.05 }, { modifier: 'land_morale', value: 0.1 }],
    ambition: { modifier: 'global_manpower', value: 25 },
    ideas: Array.from({ length: 7 }, (_, i) => ({ id: 'TMP_idea_' + (i + 1), name: 'Idea ' + (i + 1), desc: 'Desc ' + (i + 1), modifier: 'land_morale', value: 0.01 })),
  },
}])
check('prompt requires TMP_idea_N', built.prompt.includes('<TAG>_idea_1') && built.prompt.includes('禁止直接写 `idea_1`'), '')
check('prompt requires group keys', built.prompt.includes('<TAG>_ideas:0') && built.prompt.includes('<TAG>_ideas_start:0') && built.prompt.includes('<TAG>_ideas_bonus:0'), '')
check('prompt requires per-idea title/desc', built.prompt.includes('<idea_id>:0') && built.prompt.includes('<idea_id>_desc:0'), '')
check('prompt keeps Chinese out of txt', built.prompt.includes('不写中文'), '')

if (failed) process.exit(1)
