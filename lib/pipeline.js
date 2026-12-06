/**
 * Safety-first batch pipeline.
 *
 * The Agent is only a code translator: Node.js extracts one target block,
 * asks for one replacement block, then performs every write and read-back
 * itself. No model-facing file-writing tool is used.
 */
import fs from 'node:fs'
import path from 'node:path'
                                            
import { encodeScriptQuotedValues, encodeJuijYmlValue, isJuijPatched } from './juij.js'

                            
                                                                                                             
 

                                  
                 
                  
                         
                
 

                                 
                  
                    
                
             
                
                
 

function isInside(root        , abs        )          {
  const rel = path.relative(path.resolve(root), path.resolve(abs))
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

function resolveModTarget(root        , rel        )         {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '')
  if (!clean || clean.includes('..')) throw new Error('invalid target path: ' + rel)
  const abs = path.resolve(root, ...clean.split('/'))
  if (!isInside(root, abs)) throw new Error('target escapes Mod root: ' + rel)
  return abs
}

/** Strip model chatter / markdown fences; reject prose. */
function cleanCode(raw        )         {
  let text = String(raw || '').trim()
  const fence = text.match(/```(?:eu4|txt|clausewitz)?\s*([\s\S]*?)```/i)
  if (fence) text = fence[1].trim()
  if (!text) throw new Error('model returned empty code')
  if (/^(here|sure|当然|以下是|说明[:：])/i.test(text)) {
    throw new Error('model returned prose instead of code')
  }
  return text
}

/** Balanced `{ ... }` block that starts at the first `{` at/after `from`. */
function balancedBlock(text        , from        )                                        {
  let depth = 0
  let quote = false
  let comment = false
  let start = -1
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i]
    if (comment) { if (ch === '\n') comment = false; continue }
    if (ch === '#') { comment = true; continue }
    if (ch === '"') { quote = !quote; continue }
    if (quote) continue
    if (ch === '{') {
      if (start < 0) start = i
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0 && start >= 0) return { start, end: i + 1 }
    }
  }
  return null
}

/**
 * Locate the native block for an ID:
 * - event: the `country_event`/`province_event`/`news_event` block containing `id = X`;
 * - mission/decision: a top-level `<id> = { ... }` block.
 */
export function targetIdsForItem(item            )           {
  const data = (item.data || {})       
  const out           = []
  const push = (id         ) => {
    const text = String(id || '').trim()
    if (text && !out.includes(text)) out.push(text)
  }
  if (item.targetType === 'mission') {
    for (const id of Array.isArray(data.removedNodeIds) ? data.removedNodeIds : []) push(id)
    for (const node of Array.isArray(data.nodes) ? data.nodes : []) {
      if (node && typeof node === 'object') push(node.id)
    }
    return out
  }
  if (item.targetType === 'national_ideas') {
    // The native block is `<TAG>_ideas`, while queue targetId is only `<TAG>`.
    const tag = String(data.tag || item.targetId || '').trim().toUpperCase()
    if (tag) push(tag + '_ideas')
    return out
  }
  push(data.id || item.targetId)
  return out
}

export function ensureDir(file        )       {
  fs.mkdirSync(path.dirname(file), { recursive: true })
}

/**
 * A new tag is not one file: EU4 only sees it after it is registered in
 * common/country_tags and has a country definition. The AI prompt used to
 * mention these files, but the pipeline only wrote the history target, so the
 * tag silently never appeared in the game. Do the registration locally.
 */
function ensureNewTagFiles(modRoot        , tag        , nameZh        , activeLanguage = 'l_english', eu4Root = '')           {
  const upper = String(tag || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{3}$/.test(upper)) throw new Error('invalid country tag: ' + tag)
  const written           = []

  const tagsDir = path.join(modRoot, 'common', 'country_tags')
  const countriesDir = path.join(modRoot, 'common', 'countries')
  fs.mkdirSync(tagsDir, { recursive: true })
  fs.mkdirSync(countriesDir, { recursive: true })

  // Reuse any existing registration (vanilla or another Mod file).
  let registered = false
  for (const file of fs.existsSync(tagsDir) ? fs.readdirSync(tagsDir) : []) {
    if (!/\.txt$/i.test(file)) continue
    const text = fs.readFileSync(path.join(tagsDir, file), 'utf8')
    if (new RegExp('(^|\\n)\\s*' + upper + '\\s*=', 'i').test(text)) { registered = true; break }
  }
  if (!registered) {
    const file = path.join(tagsDir, 'zz_eu4_workbench_countries.txt')
    let text = ''
    try { text = fs.readFileSync(file, 'utf8') } catch { text = '' }
    text = text.replace(/\s*$/, '') + (text.trim() ? '\n\n' : '') + upper + ' = "countries/' + upper + '.txt"\n'
    fs.writeFileSync(file, text, 'utf8')
    written.push(path.relative(modRoot, file).split(path.sep).join('/'))
  }

  const definition = path.join(countriesDir, upper + '.txt')
  if (!fs.existsSync(definition)) {
    fs.writeFileSync(definition, [
      'graphical_culture = westerngfx',
      'graphical_culture_2d = westerngfx',
      'color = { 100 100 100 }',
      '',
    ].join('\n'), 'utf8')
    written.push(path.relative(modRoot, definition).split(path.sep).join('/'))
  }

  if (nameZh) {
    const locDir = path.join(modRoot, 'localisation')
    fs.mkdirSync(locDir, { recursive: true })
    const files = [
      ['l_simp_chinese', 'zz_eu4_workbench_newtags_l_simp_chinese.yml'],
      [activeLanguage, 'zz_eu4_workbench_newtags_' + activeLanguage + '.yml'],
    ]
    for (const [language, file] of files) {
      if (language === 'l_simp_chinese' && files.findIndex(([lang]) => lang === language) > 0) continue
      const abs = path.join(locDir, file)
      let raw = ''
      try { raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '') } catch { raw = '' }
      if (!raw.trim()) raw = language + ':\n'
      const lines = raw.split(/\r?\n/)
      if (!lines[0].trim()) lines[0] = language + ':'
      // The engine has no Chinese locale: only the loadable `_l_english.yml`
      // needs the Juij private encoding, the simp_chinese file stays human
      // readable as the Chinese source. Writing raw CJK into a loadable file
      // renders as `?` and spams `Couldn't find Latin1 character`.
      const encoded = language !== 'l_simp_chinese' && isJuijPatched(eu4Root)
        ? encodeJuijYmlValue(String(nameZh))
        : String(nameZh)
      const line = ' ' + upper + ':0 "' + encoded.replace(/"/g, '\\"') + '"'
      const index = lines.findIndex((row) => new RegExp('^\\s*' + upper + ':').test(row))
      if (index >= 0) lines[index] = line
      else lines.push(line)
      fs.writeFileSync(abs, '\uFEFF' + lines.join('\n'), 'utf8')
      written.push(path.relative(modRoot, abs).split(path.sep).join('/'))
    }
  }
  return written
}

function ensureIdeaLocalisation(modRoot        , tag        , data     , activeLanguage = 'l_english', eu4Root = '')           {
  const upper = String(tag || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{3}$/.test(upper)) return []
  const ideas = Array.isArray(data?.ideas) ? data.ideas : []
  const entries                          = [
    [upper + '_ideas', upper + ' 理念'],
    [upper + '_ideas_start', upper + ' 传统'],
    [upper + '_ideas_bonus', upper + ' 野心'],
  ]
  ideas.forEach((idea     , index        ) => {
    const id = String(idea?.id || (upper + '_idea_' + (index + 1))).trim()
    entries.push([id, String(idea?.name || id)])
    entries.push([id + '_desc', String(idea?.desc || '')])
  })
  const locDir = path.join(modRoot, 'localisation')
  fs.mkdirSync(locDir, { recursive: true })
  const write = (file        , language        )         => {
    const abs = path.join(locDir, file)
    let raw = ''
    try { raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '') } catch { raw = '' }
    if (!raw.trim()) raw = language + ':\n'
    const lines = raw.split(/\r?\n/)
    if (!lines[0].trim()) lines[0] = language + ':'
    for (const [key, value] of entries) {
      if (!value) continue
      const encoded = language !== 'l_simp_chinese' && isJuijPatched(eu4Root)
        ? encodeJuijYmlValue(value)
        : value
      const line = ' ' + key + ':0 "' + encoded.replace(/"/g, '\\"') + '"'
      const index = lines.findIndex((row) => new RegExp('^\\s*' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':').test(row))
      if (index >= 0) lines[index] = line
      else lines.push(line)
    }
    fs.writeFileSync(abs, '\uFEFF' + lines.join('\n'), 'utf8')
    return path.relative(modRoot, abs).split(path.sep).join('/')
  }
  const out = [write('zz_eu4_workbench_ideas_l_simp_chinese.yml', 'l_simp_chinese')]
  if (activeLanguage !== 'l_simp_chinese') out.push(write('zz_eu4_workbench_ideas_' + activeLanguage + '.yml', activeLanguage))
  return out
}

export function extractTargetBlock(text        , id        )                                                       {
  const target = String(id || '').trim()
  if (!target) return null
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  const eventId = new RegExp(`\\bid\\s*=\\s*"?${escaped}"?`, 'i').exec(text)
  if (eventId) {
    const before = text.slice(0, eventId.index)
    const wrap = /(country_event|province_event|news_event)\s*=\s*\{/ig
    let last                         = null
    for (let m = wrap.exec(before); m; m = wrap.exec(before)) last = m
    if (last) {
      const brace = text.indexOf('{', last.index + last[0].length - 1)
      const range = balancedBlock(text, brace)
      if (range) return { ...range, block: text.slice(range.start, range.end) }
    }
  }

  const named = new RegExp(`(^|\\n)\\s*${escaped}\\s*=\\s*\\{`, 'i').exec(text)
  if (named) {
    const brace = named.index + named[0].lastIndexOf('{')
    const range = balancedBlock(text, brace)
    if (range) {
      // Include the `<id> = ` prefix, not just the braces, so replacing the
      // block does not leave a stray key behind.
      const keyStart = named.index + named[0].indexOf(target)
      return { start: keyStart, end: range.end, block: text.slice(keyStart, range.end) }
    }
  }
  return null
}

export const SLICED_SYSTEM_PROMPT = '你是一个 EU4 脚本生成器。必须将 JSON 转为原生代码，注意大括号闭合。'

function isWholeFileTarget(item            )          {
  return item.targetType === 'country_history'
    || item.targetType === 'province_history'
    || item.targetType === 'new_tag'
}

function slicePrompt(item            , original        , wholeFile = false)         {
  if (item.action === 'create') {
    return [
      SLICED_SYSTEM_PROMPT,
      '根据下面的 JSON 生成完整的新文件内容。',
      '```json',
      JSON.stringify(item.data || {}, null, 2),
      '```',
      '只输出新代码，不要解释，不要写文件。',
    ].join('\n')
  }
  if (item.action === 'delete') {
    return '只输出空字符串。Node.js 会删除目标块。'
  }
  if (wholeFile) {
    const lucky = item.targetType === 'country_history'
      && ((item.data       )?.is_lucky === true || (item.data       )?.script_data?.is_lucky === true)
    return [
      SLICED_SYSTEM_PROMPT,
      '这是原文件：',
      '```eu4',
      original,
      '```',
      '这是修改要求：',
      '```json',
      JSON.stringify(item.data || {}, null, 2),
      '```',
      '- 国家历史必须用 `monarch = { name = "..." dynasty = "..." ... }`，不要写成 `add_monarch`；',
      '- 只改 JSON 指定的字段，保留其他日期块、注释和缩进；',
      ...(lucky
        ? ['- 幸运国必须写 `add_country_modifier = { name = "lucky_nation" duration = -1 }`（永久）。']
        : []),
      '只输出修改后的完整文件，不要解释，不要写文件。',
    ].join('\n')
  }
  const lucky = item.targetType === 'country_history'
    && ((item.data       )?.is_lucky === true || (item.data       )?.script_data?.is_lucky === true)
  return [
    SLICED_SYSTEM_PROMPT,
    ...(lucky
      ? ['幸运国要求：必须写入 `add_country_modifier = { name = "lucky_nation" duration = -1 }`（永久）。']
      : []),
    '这是原代码：',
    '```eu4',
    original,
    '```',
    '这是修改要求：',
    '```json',
    JSON.stringify(item.data || {}, null, 2),
    '```',
    '只输出修改后的这段代码，不要解释，不要写文件。',
  ].join('\n')
}

/** One small prompt per ChangeItem; no path contract, no whole queue. */
export function buildSlicedPrompts(items              , options                 )                                                                {
  return (Array.isArray(items) ? items : []).map((item) => {
    const targetFile = String(item.targetFile || (item.data       )?.file || '').replace(/\\/g, '/')
    let original = ''
    try {
      const abs = resolveModTarget(options.modRoot, targetFile)
      if (fs.existsSync(abs)) original = fs.readFileSync(abs, 'utf8')
      else if (options.eu4Root && targetFile) {
        const vanilla = path.resolve(options.eu4Root, ...targetFile.split('/'))
        if (isInside(options.eu4Root, vanilla) && fs.existsSync(vanilla)) original = fs.readFileSync(vanilla, 'utf8')
      }
    } catch { original = '' }
    const id = String(item.targetId || (item.data       )?.id || '')
    const block = item.action === 'modify' || item.action === 'delete'
      ? extractTargetBlock(original, id)?.block || ''
      : ''
    return { item, original: block, prompt: slicePrompt(item, block) }
  })
}

function validateReplacement(code        , id        )       {
  let depth = 0
  let quote = false
  let comment = false
  for (const ch of code) {
    if (comment) { if (ch === '\n') comment = false; continue }
    if (ch === '#') { comment = true; continue }
    if (ch === '"') { quote = !quote; continue }
    if (quote) continue
    if (ch === '{') depth += 1
    if (ch === '}') depth -= 1
    if (depth < 0) throw new Error('unbalanced closing brace in model output')
  }
  if (depth !== 0) throw new Error('unbalanced braces in model output')
  if (!new RegExp(String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(code)) {
    throw new Error('model output lost target id: ' + id)
  }
}

function validateWholeFile(code        )       {
  if (!String(code || '').trim()) throw new Error('model returned an empty file')
  let depth = 0
  let quote = false
  let comment = false
  for (const ch of code) {
    if (comment) { if (ch === '\n') comment = false; continue }
    if (ch === '#') { comment = true; continue }
    if (ch === '"') { quote = !quote; continue }
    if (quote) continue
    if (ch === '{') depth += 1
    if (ch === '}') depth -= 1
    if (depth < 0) throw new Error('unbalanced closing brace in model output')
  }
  if (depth !== 0) throw new Error('unbalanced braces in model output')
}

/**
 * Country history files are flat: the tag comes from the file name, so a
 * `TAG = { ... }` wrapper silently turns the whole file into an unknown key and
 * the country starts with no government and no ruler (`nogovermmentname` /
 * `No Ruler` in the UI). `name`/`adjective`/`country_type` are not history
 * fields either — the name comes from localisation.
 */
function validateCountryHistory(code        )       {
  const text = String(code || '').replace(/^\uFEFF/, '')
  let depth = 0
  let quote = false
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '')
    if (depth === 0) {
      const wrapper = /^\s*([A-Z0-9]{3})\s*=\s*\{/.exec(line)
      if (wrapper) {
        throw new Error('国家历史必须是扁平文件：不要写 ' + wrapper[1] + ' = { ... } 包裹（Tag 由文件名决定）')
      }
      const stray = /^\s*(name|adjective|country_type)\s*=/.exec(line)
      if (stray) {
        throw new Error('国家历史没有 `' + stray[1] + '` 字段；国家名/形容词走本地化，不要写进 history')
      }
    }
    for (const ch of line) {
      if (ch === '"') quote = !quote
      else if (!quote && ch === '{') depth += 1
      else if (!quote && ch === '}') depth -= 1
    }
  }
}

export async function runChangePipeline(items              , options                 )                            {
  if (!options.ai) throw new Error('AI adapter is not configured; set EU4W_AI_ENDPOINT or inject an adapter')
  const modRoot = String(options.modRoot || '').trim()
  if (!modRoot) throw new Error('Mod root is not configured')
  const results                   = []

  for (const item of Array.isArray(items) ? items : []) {
    const targetFile = String(item.targetFile || (item.data       )?.file || '').replace(/\\/g, '/')
    try {
      if (!targetFile) throw new Error('targetFile is required')
      const abs = resolveModTarget(modRoot, targetFile)
      const wholeFile = isWholeFileTarget(item)
      const scriptEncoding = wholeFile ? 'latin1' : 'utf8'
      let original = ''
      if (fs.existsSync(abs)) original = fs.readFileSync(abs, scriptEncoding)
      else {
        // First write for an existing vanilla file: copy the complete original.
        const vanilla = options.eu4Root ? path.resolve(options.eu4Root, ...targetFile.split('/')) : ''
        if (vanilla && isInside(options.eu4Root || '', vanilla) && fs.existsSync(vanilla)) {
          fs.mkdirSync(path.dirname(abs), { recursive: true })
          fs.copyFileSync(vanilla, abs)
          original = fs.readFileSync(abs, scriptEncoding)
        }
      }

      let next        
      const ids = targetIdsForItem(item)
      if (!ids.length) throw new Error('cannot resolve target id from item')

      if (item.action === 'create') {
        next = cleanCode(await options.ai.generate(slicePrompt(item, ''), { item, mode: 'create' }))
        if (item.targetType === 'country_history') validateCountryHistory(next)
        if (item.targetType === 'new_tag') {
          const data = (item.data || {})       
          ensureNewTagFiles(
            modRoot,
            String(data.tag || item.targetId || ''),
            String(data.nameZh || ''),
            options.activeLanguage || 'l_english',
            options.eu4Root || '',
          )
        }
      } else if (wholeFile) {
        // Country/province history is one file, not a named `ID = { }` block.
        const replacement = cleanCode(await options.ai.generate(
          slicePrompt({ ...item, targetId: '' }, original, true),
          { item: { ...item, targetId: '' }, mode: 'modify' },
        ))
        validateWholeFile(replacement)
        if (item.targetType === 'country_history') validateCountryHistory(replacement)
        next = replacement
      } else {
        next = original
        const removed = new Set(
          (Array.isArray((item.data       )?.removedNodeIds) ? (item.data       ).removedNodeIds : [])
            .map((id         ) => String(id)),
        )
        for (const id of ids) {
          const found = extractTargetBlock(next, id)
          if (!found) throw new Error('target block not found: ' + id)
          if (item.action === 'delete' || removed.has(id)) {
            next = next.slice(0, found.start) + next.slice(found.end)
            continue
          }
          const replacement = cleanCode(await options.ai.generate(
            slicePrompt({ ...item, targetId: id, action: 'modify' }, found.block),
            { item: { ...item, targetId: id, action: 'modify' }, mode: 'modify' },
          ))
          validateReplacement(replacement, id)
          next = next.slice(0, found.start) + replacement + next.slice(found.end)
        }
      }

      fs.mkdirSync(path.dirname(abs), { recursive: true })
      if (item.targetType === 'national_ideas') {
        ensureIdeaLocalisation(modRoot, String((item.data       )?.tag || item.targetId || ''), item.data, options.activeLanguage || 'l_english', options.eu4Root || '')
        const tag = String((item.data       )?.tag || item.targetId || '').trim().toUpperCase()
        if (tag) {
          next = next.replace(
            new RegExp('(^|\\n)\\s*' + tag + '_ideas\\s*=', 'i'),
            '$1' + tag + '_ideas =',
          )
        }
      }
      // .txt scripts carry no UTF-8 BOM. Use CP-1252 bytes when the whole
      // document is ASCII/Latin-1; if it contains CJK comments, keep UTF-8
      // bytes so existing comments are not corrupted.
      const body = next.replace(/^\uFEFF/, '')
      if (wholeFile && /[\u3400-\u9fff]/.test(body) && !isJuijPatched(options.eu4Root || '')) {
        throw new Error('国家历史 .txt 不能写中文：本机未检测到 Juij 双字节补丁，请改用英文名或安装补丁')
      }
      const historyWithJuij = wholeFile
        && item.targetType === 'country_history'
        && isJuijPatched(options.eu4Root || '')
        && /[^\u0000-\u007f]/.test(body)
      const safeBody = historyWithJuij ? encodeScriptQuotedValues(body) : body
      const hasWideChars = /[^\u0000-\u00ff]/.test(safeBody)
      fs.writeFileSync(abs, Buffer.from(safeBody, hasWideChars || !wholeFile ? 'utf8' : 'latin1'))
      const readback = fs.readFileSync(abs, 'utf8')
      const removedIds = new Set(
        (Array.isArray((item.data       )?.removedNodeIds) ? (item.data       ).removedNodeIds : [])
          .map((id         ) => String(id)),
      )
      for (const id of ids) {
        if (wholeFile) continue
        const stillThere = Boolean(extractTargetBlock(readback, id))
        if (item.action === 'delete' || removedIds.has(id)) {
          if (stillThere) throw new Error('delete read-back still finds target: ' + id)
        } else if (!stillThere) {
          throw new Error('read-back lost target id: ' + id)
        }
      }
      results.push({ targetId: item.targetId, targetFile, action: item.action, ok: true, bytes: fs.statSync(abs).size })
    } catch (e     ) {
      results.push({ targetId: item.targetId, targetFile, action: item.action, ok: false, error: String(e?.message || e) })
    }
  }
  return results
}

/** Optional OpenAI-compatible adapter; configure with EU4W_AI_ENDPOINT. */
export function openAIAdapterFromEnv(env                    = process.env)                   {
  const endpoint = String(env.EU4W_AI_ENDPOINT || '').trim()
  if (!endpoint) return null
  const key = String(env.EU4W_AI_KEY || '').trim()
  const model = String(env.EU4W_AI_MODEL || 'deepseek-chat').trim()
  return {
    async generate(prompt        )                  {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0 }),
      })
      if (!res.ok) throw new Error('AI HTTP ' + res.status)
      const body      = await res.json()
      return String(body?.choices?.[0]?.message?.content || '')
    },
  }
}
