/**
 * Crash-log triage + brace audit (local, read-only).
 *
 * Two jobs the 校验 tab exposes as buttons:
 *
 *   1. readLatestErrors() - read `error.log` and `setup_error.log` from the EU4
 *      user directory, classify every line by `[file.cpp:line]`, dedupe it and
 *      flag the lines that point at this mod (zz_ / ashes / hussite / TBO / HKT /
 *      GRY / SOR) or that belong to one of the error classes that can hard-crash
 *      the game or silently delete content.
 *
 *   2. auditBraces() - count `{` and `}` in every .txt under the script folders
 *      (comment lines stripped) and report the files where the two differ. An
 *      unbalanced file is parsed only up to the break, which is one of the few
 *      mod-side ways to make EU4 crash.
 *
 * Everything here is pure Node: no python, no child process, no writes.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type CrashSeverity = 'error' | 'info';

export interface CrashItem {
  severity: CrashSeverity;
  count: number;
  message: string;
  hint: string;
  mod: boolean;
}

export interface CrashLogReport {
  logDir: string;
  exists: boolean;
  files: Array<{ name: string; bytes: number; lines: number }>;
  items: CrashItem[];
  errors: number;
}

export interface BraceIssue {
  file: string;
  open: number;
  close: number;
}

export interface BraceReport {
  root: string;
  scanned: number;
  bad: BraceIssue[];
}

const MOD_MARKERS = /zz_|ashes|hussite|TBO|HKT|GRY|\bSOR\b|AshesOfThePestilence/i;

/** Error classes that are worth calling out with an explanation. */
const RULES: Array<{ rx: RegExp; hint: string }> = [
  { rx: /Parsing Error/i, hint: '脚本解析失败：该文件从此处起被整体丢弃（括号/非法键/非法字符）' },
  { rx: /Unknown effect type/i, hint: '未知 effect 或键名：检查是否把非效果键（如 name）写进了效果块' },
  { rx: /no government instance/i, hint: '国家没有政体实例：改革 potential 在历史加载时可能不成立' },
  { rx: /Illegal break character/i, hint: '本地化私有编码越界：整份 yml 被丢弃，需重新生成' },
  { rx: /Unknown countrytag/i, hint: '引用了未注册的 Tag：检查 country_tags 注册与四件套' },
  { rx: /Unknown unit-type/i, hint: '兵种未定义：common/units/ 缺文件或文件名/字段不匹配' },
  { rx: /Unknown modifier/i, hint: '修正键不存在：拼写错误或该键不属于当前作用域/版本' },
  { rx: /Unexpected token|Malformed token/i, hint: '语法错误：括号或字段位置不对' },
  { rx: /Failed conversion of utf8/i, hint: '私有编码串被 UTF-8 转换器撞到，属汉化补丁副作用，可忽略' },
];

const SCAN_DIRS = ['common', 'events', 'missions', 'history', 'decisions', 'localisation'];

export function defaultLogDir(): string {
  return path.join(os.homedir(), 'Documents', 'Paradox Interactive', 'Europa Universalis IV', 'logs');
}

function readLines(file: string): string[] {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').map((l) => l.replace(/\r$/, ''));
  } catch {
    return [];
  }
}

/** Strip a leading `[file.cpp:123]:` so identical messages dedupe. */
function messageKey(line: string): string {
  return line.replace(/^\[[a-z_0-9]+\.cpp:\d+\]:\s*/i, '').slice(0, 200);
}

export function readLatestErrors(options: { logDir?: string; tail?: number } = {}): CrashLogReport {
  const logDir = options.logDir && options.logDir.trim() ? options.logDir.trim() : defaultLogDir();
  const tail = Number.isFinite(options.tail) && Number(options.tail) > 0 ? Number(options.tail) : 0;
  const report: CrashLogReport = { logDir, exists: fs.existsSync(logDir), files: [], items: [], errors: 0 };
  if (!report.exists) return report;

  for (const name of ['error.log', 'setup_error.log']) {
    const file = path.join(logDir, name);
    if (!fs.existsSync(file)) continue;
    let lines = readLines(file).filter((l) => l.trim());
    if (tail > 0) lines = lines.slice(-tail);
    report.files.push({ name, bytes: fs.statSync(file).size, lines: lines.length });

    const seen = new Map<string, CrashItem>();
    for (const raw of lines) {
      const line = raw.trim();
      const rule = RULES.find((r) => r.rx.test(line));
      const isMod = MOD_MARKERS.test(line);
      if (!rule && !isMod) continue;
      const key = messageKey(line);
      const hit = seen.get(key);
      if (hit) {
        hit.count += 1;
        continue;
      }
      seen.set(key, {
        severity: rule ? 'error' : 'info',
        count: 1,
        message: line.slice(0, 240),
        hint: rule ? rule.hint : '',
        mod: isMod,
      });
    }
    const items = [...seen.values()].sort((a, b) => {
      const ea = a.severity === 'error' ? 1 : 0;
      const eb = b.severity === 'error' ? 1 : 0;
      return eb - ea || b.count - a.count;
    });
    report.errors += items.filter((i) => i.severity === 'error').length;
    report.items.push(...items);
  }
  return report;
}

function isCommentLine(line: string): boolean {
  return line.trimStart().startsWith('#');
}

export function auditBraces(options: { root?: string } = {}): BraceReport {
  const root = options.root && options.root.trim() ? options.root.trim() : process.cwd();
  const report: BraceReport = { root, scanned: 0, bad: [] };
  if (!root || !fs.existsSync(root)) return report;

  const walk = (dir: string): void => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.name.endsWith('.txt')) continue;
      report.scanned += 1;
      let open = 0;
      let close = 0;
      for (const line of readLines(full)) {
        if (!line || isCommentLine(line)) continue;
        for (const ch of line) {
          if (ch === '{') open += 1;
          else if (ch === '}') close += 1;
        }
      }
      if (open !== close) report.bad.push({ file: path.relative(root, full), open, close });
    }
  };

  for (const sub of SCAN_DIRS) {
    const dir = path.join(root, sub);
    if (fs.existsSync(dir)) walk(dir);
  }
  return report;
}
