/**
 * Native EU4 trigger/effect schema metadata.
 *
 * The metadata is derived from `docs-data.json` (the game's own script_docs
 * dump): every entry already carries `scopes`, `signature` and `block`.
 * This file is the ONLY place that maps documentation into UI metadata;
 * `conditionPayload()` / `effectPayload()` must strip `scope` and
 * `param_type` before the JSON reaches the AI queue.
 */
import docsData from './docs-data.json' with { type: 'json' };

export type ScriptScope = 'country' | 'province' | 'both' | 'script' | 'trade_node';
export type ParamType =
  | 'boolean' | 'integer' | 'float' | 'tag' | 'province'
  | 'date' | 'identifier' | 'string' | 'block';

export interface ScriptSchemaMeta {
  /** Allowed script scopes for the UI filter. */
  scopes: ScriptScope[];
  /** Value editor to render; never serialized to the game script. */
  param_type: ParamType;
  /** True when the entry uses a `{ ... }` block. */
  block: boolean;
  /** Raw signature from script_docs, useful for diagnostics. */
  signature: string;
}

export interface ScriptSchemaEntry extends ScriptSchemaMeta {
  value: string;
  label?: string;
  keywords?: string;
}

interface DocEntry {
  name: string;
  kind: string;
  signature: string;
  block: boolean;
  scopes?: string[];
}

function scopeList(scopes: string[] | undefined): ScriptScope[] {
  const set = new Set((scopes || []).map((scope) => String(scope).toLowerCase()));
  const hasCountry = set.has('country');
  const hasProvince = set.has('province');
  if (hasCountry && hasProvince) return ['both'];
  if (hasCountry) return ['country'];
  if (hasProvince) return ['province'];
  if (set.has('trade_node')) return ['trade_node'];
  return ['script'];
}

function paramType(signature: string, block: boolean): ParamType {
  const s = String(signature || '').toLowerCase();
  if (block || s.includes('<block>')) return 'block';
  if (/\byes\b|\bno\b|\bbool/.test(s) || s === '') return 'boolean';
  if (/<int>|<integer>|<amount>|\bint\b/.test(s)) return 'integer';
  if (/<float>|<decimal>|\bfloat\b/.test(s)) return 'float';
  if (/<tag>|<country>/.test(s)) return 'tag';
  if (/<province>|<province id>/.test(s)) return 'province';
  if (/<date>/.test(s)) return 'date';
  if (/<string>|<flag>|<name>|<culture>|<religion>|<idea>|<government>/.test(s)) return 'string';
  return 'identifier';
}

function build(kind: 'trigger' | 'effect'): ScriptSchemaEntry[] {
  const entries = ((docsData as { entries?: DocEntry[] }).entries || [])
    .filter((entry) => entry.kind === kind && /^[A-Za-z0-9_.\-]+$/.test(entry.name));
  return entries.map((entry) => ({
    value: entry.name,
    scopes: scopeList(entry.scopes),
    param_type: paramType(entry.signature, entry.block),
    block: Boolean(entry.block),
    signature: entry.signature,
  }));
}

export const TRIGGER_SCHEMA: ScriptSchemaEntry[] = build('trigger');
export const EFFECT_SCHEMA: ScriptSchemaEntry[] = build('effect');

const TRIGGER_BY_NAME = new Map(TRIGGER_SCHEMA.map((entry) => [entry.value, entry]));
const EFFECT_BY_NAME = new Map(EFFECT_SCHEMA.map((entry) => [entry.value, entry]));

export function schemaMetaFor(kind: 'trigger' | 'effect', name: string): ScriptSchemaMeta | undefined {
  const entry = (kind === 'trigger' ? TRIGGER_BY_NAME : EFFECT_BY_NAME).get(String(name || ''));
  if (!entry) return undefined;
  return {
    scopes: entry.scopes,
    param_type: entry.param_type,
    block: entry.block,
    signature: entry.signature,
  };
}

/** UI-only filter; never mutates the option itself. */
export function scopeMatches(meta: { scopes?: ScriptScope[] }, scope: ScriptScope | 'both' | null | undefined): boolean {
  if (!scope) return true;
  const scopes = meta.scopes || [];
  if (!scopes.length) return true;
  if (scopes.includes('both')) return true;
  if (scope === 'both') return scopes.includes('country') || scopes.includes('province');
  return scopes.includes(scope);
}

/** Strip UI metadata before a condition/effect intent enters the queue. */
export function stripSchemaMeta<T extends Record<string, any>>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  const { scope: _scope, scopes: _scopes, param_type: _paramType, ...rest } = value;
  return rest as T;
}
