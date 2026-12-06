/**
 * Recursive condition/effect builder: pure tree JSON, natural-language preview,
 * IF effects and code generation.
 */
import { createRequire } from 'node:module'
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

const code = buildRawPreview({
  event: {
    id: 'logic.1', kind: 'country_event', title: '', desc: '',
    conditions: [{
      type: 'AND', children: [
        { type: 'has_global_flag', value: 'my_flag' },
        { type: 'NOT', children: [{ type: 'is_emperor', value: '' }] },
      ],
    }],
    options: [{
      name: 'logic.1.a',
      effects: [
        { effect: 'if', params: { limit: [{ type: 'tag', op: '=', value: 'TBO' }], then: [{ effect: 'add_prestige', value: '10' }] } },
      ],
    }],
  },
})
check('nested condition emits AND/NOT', code.includes('AND = {') && code.includes('NOT = {') && code.includes('has_global_flag = my_flag'), '')
check('IF effect emits limit + then', code.includes('if = {') && code.includes('limit = {') && code.includes('add_prestige = 10'), code.split('\n').filter((line) => /if =|limit|add_prestige/.test(line)).join(' | '))
check('IF does not flatten', !/^\s*add_prestige = 10\s*$/m.test(code.split('if = {')[0] || ''), '')

const candidates = [path.join(process.env.DSH_PROFILE_DIR || '', 'package.json'), path.join(here, '..', 'package.json'), path.join(process.env.USERPROFILE || '', '.dsh', 'profiles', 'desktop', 'package.json')]
let React = null
let ReactDOMServer = null
for (const manifest of candidates) {
  if (!manifest || !fs.existsSync(manifest)) continue
  try { const req = createRequire(manifest); React = req('react'); ReactDOMServer = req('react-dom/server'); break } catch { React = null }
}
if (!React) { console.log('react unavailable'); process.exit(1) }
let factory = null
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
globalThis.window = { __ModuleLoader__: { load(definition) { factory = definition.factory } } }
await import('../client.js')
const plugin = factory((name) => { if (name === 'react') return React; throw new Error(name) })
const internals = plugin.testInternals

const tree = internals.conditionTree([{
  type: 'AND',
  children: [
    { type: 'has_global_flag', value: 'test' },
    { type: 'NOT', children: [{ type: 'is_emperor', value: '' }] },
  ],
}])
check('pure tree JSON', JSON.stringify(tree) === JSON.stringify({
  AND: [{ has_global_flag: 'test' }, { NOT: { is_emperor: true } }],
}), JSON.stringify(tree))

const t = (key) => ({
  'trigger.has_global_flag': '拥有全局变量',
  'trigger.is_emperor': '是神圣罗马帝国皇帝',
  'trigger.tag': '国家 TAG',
  'effect.add_prestige': '增加威望',
}[key] || key)
const text = internals.conditionText({
  type: 'AND',
  children: [
    { type: 'has_global_flag', value: 'my_flag' },
    { type: 'NOT', children: [{ type: 'is_emperor', value: '' }] },
  ],
}, t)
check('Chinese logic explanation', text.includes('拥有全局变量') && text.includes('不是') && text.includes('my_flag'), text)
const ifText = internals.effectText({
  effect: 'if',
  params: { limit: [{ type: 'tag', value: 'TBO' }], then: [{ effect: 'add_prestige', value: '10' }] },
}, t)
check('IF Chinese explanation', ifText.includes('如果') && ifText.includes('增加威望'), ifText)

internals.updateFormMemory('eventForm', {
  file: 'events/logic.txt', id: 'logic.1', kind: 'country_event', namespace: 'logic',
  title: 'T', desc: 'D', triggerMode: 'normal',
  conditions: [{ type: 'AND', children: [{ type: 'has_global_flag', value: 'my_flag' }] }],
  options: [{ name: 'logic.1.a', effects: [{ effect: 'if', params: { limit: [{ type: 'tag', value: 'TBO' }], then: [] } }] }],
  isNew: true,
})
internals.updateFormMemory('eventForm.isNew', true)
const html = internals.renderTabForTest('EventsTab', React, ReactDOMServer, { state: { currentStartDate: '1437.1.1' } })
check('logic preview rendered', html.includes('条件：') && html.includes('效果：'), '')
check('IF panel rendered', html.includes('IF 条件块') || html.includes('effect.ifTitle'), '')

if (failed) process.exit(1)
