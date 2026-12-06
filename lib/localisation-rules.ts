/**
 * Localisation knowledge shared by every AI prompt.
 *
 * Source: `_eu4_build/staging/AshesOfThePestilence/docs/localisation-HOWTO.md`
 * (EU4 1.37 + Juij double-byte patch). Keep this concise: prompts have a
 * token budget and the Agent only needs the decision rules, not the full doc.
 */
export const LOCALISATION_PROMPT = [
  '[Localisation contract / 汉化规则]',
  '- First detect the machine mode. Patched Juij mode requires ALL of:',
  '  settings.txt has `language="l_english"`; game root has `winmm.dll` AND `pattern_eu4_jps_2.log`;',
  '  a Chinese font such as `gfx/fonts/zh-hans-12.fnt` exists. Do not guess: if any check fails, use standard mode.',
  '',
  '- JUIJ PRIVATE MODE (the normal mode on this machine):',
  '  1. Chinese SOURCE goes to `localisation/<module>_l_simp_chinese.yml` (UTF-8 with BOM,',
  '     first line `l_simp_chinese:`, exactly one leading space before each line).',
  '  2. The file the engine actually loads is `localisation/<module>_l_english.yml`, edited IN PLACE.',
  '     Its values MUST be the Juij private 3-byte encoding — NEVER raw Unicode CJK in that file.',
  '  3. Do NOT use `localisation/replace/` for encoded text: that loader rejects lead bytes 0x10..0x13',
  '     and drops the whole file. Do NOT copy another Chinese mod\'s files into this mod.',
  '  4. Generate the loaded file with the project tool `python tools\\build_zh_text.py` (option `--check`',
  '     only verifies, `--revert` restores English). Never hand-encode and never paste raw Chinese into',
  '     `_l_english.yml`. Keep the English originals in `docs/loc-en/`.',
  '  5. Preserve the existing key; do not duplicate a key across files (avoids Localization hash collision).',
  '  6. The private unit is `[0x10..0x13][lo][hi]`; lo/hi must avoid the forbidden bytes',
  '     0x00 0x0A 0x0D 0x20 0x22 0x23 0x24 0x2F 0x3A 0x3B 0x40 0x5B 0x5C 0x5D 0x5F 0x7B 0x7D 0x7E 0x80 0xA3 0xA4 0xA7 0xBD.',
  '     A violation produces `Illegal break character` and truncates the rest of the file. Let the tool pick a safe plane.',
  '  7. The loaded `.yml` must be UTF-8 with BOM; after writing, verify BOM (EF BB BF), first-line header,',
  '     and that every written character maps back to CP-1252 bytes. Fully restart EU4 — localisation is read only at startup.',
  '',
  '- STANDARD MODE (no Juij patch): the engine has no working Chinese locale on this install.',
  '  Write only the supported language file; if Chinese is required, first run the encoding probe',
  '  (`tools/build_encoding_probe.py`) and do not assume UTF-8 Chinese will render.',
  '',
  '- NEVER write Chinese into `.txt` script values or into `name`/`title`/`desc` keys;',
  '  `.txt` stays ASCII/CP-1252 without BOM. Chinese belongs only to localisation values.',
  '- Keep `KEY:0 "..."` format and the exact key; missing keys show as raw keys or `Missing Localisation!`.',
].join('\n');
