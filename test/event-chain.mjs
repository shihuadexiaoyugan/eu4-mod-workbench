/**
 * Event chain + MTTH contract.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRawPreview } from '../lib/nl2code.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

const event = {
  kind: 'country_event',
  id: 'chain.1',
  title: 'T',
  desc: 'D',
  conditions: [{ type: 'tag', op: '=', value: 'TBO' }],
  options: [
    { name: 'chain.1.a', effects: [{ effect: 'add_prestige', value: '10' }] },
    { name: 'chain.1.b', effects: [] },
  ],
  mtthMonths: 60,
  trigger_events: [
    { target_id: 'chain.2', days: 30, trigger_context: 'immediate', option_index: null },
    { target_id: 'chain.3', days: 5, trigger_context: 'option', option_index: 1 },
  ],
}
const code = buildRawPreview({ event })
check('MTTH block emitted', code.includes('mean_time_to_happen = {') && code.includes('months = 60'), '')
check('immediate chain emitted', code.includes('immediate = {') && /country_event = \{\s*id = chain\.2\s*days = 30/.test(code), '')
check('option chain emitted into option 2', /name = chain\.1\.b[\s\S]*id = chain\.3[\s\S]*days = 5/.test(code), '')
check('no trigger_events metadata in script', !code.includes('trigger_events') && !code.includes('trigger_context'), '')

const triggered = buildRawPreview({
  event: {
    kind: 'country_event', id: 'chain.4', title: 'T', desc: 'D',
    isTriggeredOnly: true, mtthMonths: 60,
    options: [{ name: 'chain.4.a', effects: [] }],
  },
})
check('triggered-only wins over MTTH', triggered.includes('is_triggered_only = yes') && !triggered.includes('mean_time_to_happen'), '')

const src = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('event chain UI present', src.includes('后续触发事件（事件链）') && src.includes('trigger_events') && src.includes('trigger_context'), '')
check('MTTH UI present', src.includes('MTTH 概率触发') && src.includes('is_triggered_only = yes') && src.includes('两者互斥'), '')

if (failed) process.exit(1)
