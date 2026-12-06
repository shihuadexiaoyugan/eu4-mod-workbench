/**
 * Juij double-byte patch value encoding (EU4 1.37 Chinese patch).
 * Source: docs/localisation-HOWTO.md in the Ashes of the Pestilence project.
 */
import fs from 'node:fs'
import path from 'node:path'

const FORBIDDEN = new Set([
  0x00, 0x0A, 0x0D, 0x20, 0x22, 0x23, 0x24, 0x2F, 0x3A, 0x3B, 0x40,
  0x5B, 0x5C, 0x5D, 0x5F, 0x7B, 0x7D, 0x7E, 0x80, 0xA3, 0xA4, 0xA7, 0xBD,
])

const CP1252: Record<number, number> = {
  0x80: 0x20AC, 0x82: 0x201A, 0x83: 0x0192, 0x84: 0x201E, 0x85: 0x2026,
  0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02C6, 0x89: 0x2030, 0x8A: 0x0160,
  0x8B: 0x2039, 0x8C: 0x0152, 0x8E: 0x017D, 0x91: 0x2018, 0x92: 0x2019,
  0x93: 0x201C, 0x94: 0x201D, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02DC, 0x99: 0x2122, 0x9A: 0x0161, 0x9B: 0x203A, 0x9C: 0x0153,
  0x9E: 0x017E, 0x9F: 0x0178,
}

const cp1252Char = (byte: number): string => {
  if (byte < 0x80 || byte >= 0xA0) return String.fromCharCode(byte)
  return String.fromCharCode(CP1252[byte] ?? byte)
}

export function isJuijPatched(eu4Root: string): boolean {
  const root = String(eu4Root || '').trim()
  if (!root) return false
  try {
    return fs.existsSync(path.join(root, 'winmm.dll'))
      && fs.existsSync(path.join(root, 'pattern_eu4_jps_2.log'))
  } catch {
    return false
  }
}

export function encodeJuijValue(value: string): string {
  return encodeJuijBytes(value).toString('latin1')
}

/**
 * Encode a `.yml` value the way the localisation loader expects it.
 *
 * `encodeJuijValue` yields a byte-per-char string, which is right for `.txt`
 * (the engine reads those as raw CP1252 bytes). A `.yml` file is read as
 * UTF-8 and each character is then mapped through CP1252, so byte `0x9C` has
 * to be written as the character `U+0153`, not as `U+009C`; otherwise the
 * loader reports `Couldn't find Latin1 character` and drops the line.
 * Source: docs/localisation-HOWTO.md §3.3.
 */
export function encodeJuijYmlValue(value: string): string {
  return [...encodeJuijBytes(value)].map(cp1252Char).join('')
}

/** Encode a value to the raw Juij byte sequence, without any text encoding. */
export function encodeJuijBytes(value: string): Buffer {
  const bytes: number[] = []
  for (const ch of String(value || '')) {
    const cp = ch.codePointAt(0) || 0
    if (cp < 0x100) { bytes.push(cp); continue }
    let encoded: number[] | null = null
    for (const [lead, offset] of [[0x10, 0], [0x11, -14], [0x12, 2304], [0x13, 2290]] as const) {
      const pair = cp - offset
      if (pair < 0 || pair > 0xFFFF) continue
      const lo = pair & 0xFF
      const hi = pair >> 8
      if (FORBIDDEN.has(lo) || FORBIDDEN.has(hi)) continue
      encoded = [lead, lo, hi]
      break
    }
    if (!encoded) throw new Error('no safe Juij plane for U+' + cp.toString(16).toUpperCase())
    bytes.push(...encoded)
  }
  return Buffer.from(bytes)
}

/** Encode quoted values in a script file; keys/comments/ASCII syntax stay untouched. */
export function encodeScriptQuotedValues(text: string): string {
  return String(text || '').replace(/"([^"]*)"/g, (whole, value) => {
    if (!/[\u0080-\uFFFF]/.test(value)) return whole
    return '"' + encodeJuijBytes(value).toString('latin1') + '"'
  })
}

