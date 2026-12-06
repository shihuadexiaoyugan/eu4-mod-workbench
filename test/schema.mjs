/**
 * Full script_docs-derived schema metadata + scope filtering.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TRIGGER_SCHEMA, EFFECT_SCHEMA, schemaMetaFor, scopeMatches, stripSchemaMeta } from '../lib/script-schema.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

check('trigger schema from script_docs', TRIGGER_SCHEMA.length > 800, String(TRIGGER_SCHEMA.length))
check('effect schema from script_docs', EFFECT_SCHEMA.length > 600, String(EFFECT_SCHEMA.length))
const power = TRIGGER_SCHEMA.find((item) => item.value === 'adm_power')
const owner = TRIGGER_SCHEMA.find((item) => item.value === 'base_tax')
const prestige = EFFECT_SCHEMA.find((item) => item.value === 'add_prestige')
check('adm_power is country scope/integer', power && power.scopes.includes('country') && power.param_type === 'integer', JSON.stringify(power))
check('base_tax is province scope', owner && owner.scopes.includes('province'), JSON.stringify(owner))
check('add_prestige is country scope', prestige && prestige.scopes.includes('country') && prestige.param_type === 'integer', JSON.stringify(prestige))
check('scopeMatches country', scopeMatches(power, 'country') === true && scopeMatches(power, 'province') === false, '')
check('strip UI metadata', (() => { const clean = stripSchemaMeta({ condition: 'adm_power', value: '100', scopes: ['country'], param_type: 'integer' }); return !('scopes' in clean) && !('param_type' in clean) })())
check('schemaMetaFor known', schemaMetaFor('effect', 'add_prestige')?.param_type === 'integer', JSON.stringify(schemaMetaFor('effect', 'add_prestige')))

const candidates = [path.join(process.env.DSH_PROFILE_DIR || '', 'package.json'), path.join(here, '..', 'package.json'), path.join(process.env.USERPROFILE || '', '.dsh', 'profiles', 'desktop', 'package.json')]
let React = null
let ReactDOMServer = null
for (const manifest of candidates) {
  if (!manifest || !fs.existsSync(manifest)) continue
  try { const req = createRequire(manifest); React = req('react'); ReactDOMServer = req('react-dom/server'); break } catch { React = null }
}
if (React) {
  let factory = null
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  globalThis.window = { __ModuleLoader__: { load(definition) { factory = definition.factory } } }
  await import('../client.js')
  const internals = factory((name) => { if (name === 'react') return React; throw new Error(name) }).testInternals
  const options = [
    { value: 'adm_power', scopes: ['country'] },
    { value: 'owner', scopes: ['province'] },
    { value: 'any_province', scopes: ['both'] },
    { value: 'custom', scopes: [] },
  ]
  check('scope filter country', internals.filterOptionsByScope(options, 'country').map((x) => x.value).join(',') === 'adm_power,any_province,custom', '')
  check('scope filter province', internals.filterOptionsByScope(options, 'province').map((x) => x.value).join(',') === 'owner,any_province,custom', '')
}

if (failed) process.exit(1)
