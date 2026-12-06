/**
 * `.yml` value encoding must go through the CP1252 character mapping.
 *
 * The engine reads a localisation file as UTF-8 and then maps every character
 * through CP1252, so byte 0x9C has to be stored as U+0153 — not as the C1
 * control U+009C, which the loader rejects with `Couldn't find Latin1 character`.
 * Source: docs/localisation-HOWTO.md §3.3.
 */
import { encodeJuijYmlValue, encodeJuijBytes } from '../lib/juij.js'

let failed = 0
const check = (name, ok, detail = '') => {
  console.log((ok ? '  ok  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}

const CP1252_REVERSE = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85],
  [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a],
  [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92],
  [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c],
  [0x017e, 0x9e], [0x0178, 0x9f],
])

/** What the engine sees: UTF-8 text -> CP1252 bytes -> Juij private units. */
function engineDecode(ymlValue) {
  const bytes = []
  for (const ch of ymlValue) {
    const cp = ch.codePointAt(0)
    if (cp < 0x100) bytes.push(cp)
    else {
      const mapped = CP1252_REVERSE.get(cp)
      if (mapped === undefined) return null
      bytes.push(mapped)
    }
  }
  const OFFSET = { 0x10: 0, 0x11: -14, 0x12: 2304, 0x13: 2290 }
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    if (b >= 0x10 && b <= 0x13 && i + 2 < bytes.length) {
      out += String.fromCharCode((bytes[i + 1] | (bytes[i + 2] << 8)) + OFFSET[b])
      i += 2
      continue
    }
    out += String.fromCharCode(b)
  }
  return out
}

// 鲁 U+9C81 -> 10 81 9C: hi byte 0x9C must become U+0153, lo 0x81 stays C1.
check('0x9C maps to U+0153', encodeJuijYmlValue('鲁') === '\u0010\u0081\u0153', JSON.stringify(encodeJuijYmlValue('鲁')))
// 军 U+519B -> 10 9B 51: lo byte 0x9B must become U+203A, seen in the shipped ashes localisation.
check('0x9B maps to U+203A', encodeJuijYmlValue('军') === '\u0010\u203A\u0051', JSON.stringify(encodeJuijYmlValue('军')))

const samples = ['鲁米利亚', '十字军已败', '奴儿干', '孛儿只斤', '忽剌出', '林海壁垒', '黑死病', '1453 年君士坦丁堡']
let roundTrip = 0
for (const text of samples) {
  const decoded = engineDecode(encodeJuijYmlValue(text))
  if (decoded === text) roundTrip++
  else console.log('  round-trip mismatch:', text, '=>', decoded)
}
check('every sample survives engine decode', roundTrip === samples.length, roundTrip + '/' + samples.length)

// The raw byte form is unchanged, so `.txt` writers keep working.
check('.txt encoding stays byte-per-char', encodeJuijBytes('鲁').toString('latin1') === '\u0010\u0081\u009C')

if (failed) process.exit(1)
