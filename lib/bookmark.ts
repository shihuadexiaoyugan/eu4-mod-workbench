/**
 * Native EU4 bookmark (scenario) schema + deterministic serializer.
 *
 * Vanilla shape (common/bookmarks/*.txt):
 *   bookmark = {
 *       name = "USA_NAME"     # localisation key
 *       desc = "USA_DESC"     # localisation key
 *       date = 1776.7.4
 *       country = USA
 *   }
 */
export interface BookmarkConfig {
  /** English identifier, used to derive localisation keys. */
  id: string
  /** Chinese display name, written only to .yml. */
  display_name: string
  /** Chinese description, written only to .yml. */
  description: string
  /** EU4 date, exactly Y.M.D (e.g. 1437.1.1). */
  date: string
  /** Recommended playable tags. */
  countries: string[]
  /** Optional lucky/easy nation (vanilla easy_country = TAG). */
  easyCountry?: string
}

export interface BookmarkValidation {
  ok: boolean
  errors: string[]
  nameKey?: string
  descKey?: string
}

export function validateBookmark(config: BookmarkConfig, knownTags?: Set<string>): BookmarkValidation {
  const errors: string[] = []
  const id = String(config?.id || '').trim()
  const date = String(config?.date || '').trim()
  const countries = Array.isArray(config?.countries) ? config.countries.map((t) => String(t).toUpperCase()) : []

  if (!/^[a-z][a-z0-9_]*$/i.test(id)) errors.push('剧本 ID 必须是英文字母开头的英文/数字/下划线')
  if (!/^\d{1,4}\.\d{1,2}\.\d{1,2}$/.test(date)) errors.push('日期必须是 Y.M.D，如 1437.1.1')
  if (!countries.length) errors.push('至少选择一个推荐国家')
  if (knownTags) {
    for (const tag of countries) {
      if (!knownTags.has(tag)) errors.push('不存在的国家 Tag: ' + tag)
    }
  }
  const easy = String(config?.easyCountry || '').trim().toUpperCase()
  if (easy && !countries.includes(easy)) errors.push('幸运国必须是已选推荐国家之一: ' + easy)
  if (easy && knownTags && !knownTags.has(easy)) errors.push('不存在的国家 Tag: ' + easy)
  return {
    ok: errors.length === 0,
    errors,
    nameKey: id ? id + '_name' : undefined,
    descKey: id ? id + '_desc' : undefined,
  }
}

export function bookmarkScript(config: BookmarkConfig): string {
  const id = String(config.id || '').trim()
  const countries = [...new Set((config.countries || []).map((t) => String(t).toUpperCase()).filter(Boolean))]
  return [
    'bookmark = {',
    '\tname = "' + id + '_name"',
    '\tdesc = "' + id + '_desc"',
    '\tdate = ' + String(config.date || '').trim(),
    ...countries.map((tag) => '\tcountry = ' + tag),
    ...(String(config.easyCountry || '').trim() ? ['\teasy_country = ' + String(config.easyCountry).trim().toUpperCase()] : []),
    '}',
  ].join('\n')
}

export function bookmarkLocalisation(config: BookmarkConfig, language = 'l_simp_chinese'): string {
  const id = String(config.id || '').trim()
  return [
    language + ':',
    ' ' + id + '_name:0 "' + String(config.display_name || '').replace(/"/g, '\\"') + '"',
    ' ' + id + '_desc:0 "' + String(config.description || '').replace(/"/g, '\\"') + '"',
  ].join('\n')
}
