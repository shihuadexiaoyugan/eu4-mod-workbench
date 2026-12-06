/**
 * Native EU4 content classifications used by the editor.
 * These enums are UI metadata only; serialization still emits the native
 * top-level block (`country_event`, `country_decisions`, `missions`, ...).
 */

export type EventScope = 'country' | 'province' | 'global_major';
export type EventDispatch = 'mtth' | 'triggered_only' | 'on_action' | 'fire_only_once';
export type EventEffectBlock = 'immediate' | 'after' | 'hidden_effect' | 'effect';

export interface EventOptionSchema {
  name: string;
  /** ai_chance { base = N modifier = { ... } } */
  ai_chance?: { base?: number; modifiers?: Array<Record<string, unknown>> };
  /** Visible/hidden effects attached to the option. */
  effects?: Array<Record<string, unknown>>;
  hidden_effects?: Array<Record<string, unknown>>;
}

export interface EventSchema {
  /** Native id, e.g. `flavor_boh.1`. */
  id: string;
  scope: EventScope;
  dispatch: EventDispatch;
  title_key: string;
  desc_key: string;
  picture?: string;
  trigger?: Array<Record<string, unknown>>;
  /** Only for dispatch = mtth. */
  mean_time_to_happen?: { months?: number; modifiers?: Array<Record<string, unknown>> };
  /** Only for scope = global_major. */
  major?: boolean;
  major_trigger?: Array<Record<string, unknown>>;
  immediate?: Array<Record<string, unknown>>;
  options: EventOptionSchema[];
  fire_only_once?: boolean;
}

export type DecisionCategory =
  | 'formation' | 'civic' | 'cultural' | 'colonial' | 'government' | 'unique';

export interface DecisionSchema {
  id: string;
  category: DecisionCategory;
  title_key: string;
  desc_key: string;
  potential: Array<Record<string, unknown>>;
  allow: Array<Record<string, unknown>>;
  effect: Array<Record<string, unknown>>;
  ai_will_do?: number;
  /** `only_once = yes` */
  only_once?: boolean;
  /** `major = yes` */
  major?: boolean;
}

export type MissionOrigin = 'generic' | 'region' | 'country' | 'unique';

export interface MissionSchema {
  id: string;
  /** e.g. 00_Generic_missions.txt / AFR_Ethiopian_Missions.txt */
  source_file: string;
  origin: MissionOrigin;
  /** `generic = yes` */
  generic?: boolean;
  slot?: string;
  /**
   * Native EU4 coordinates. In vanilla mission files `x` is the row and `y`
   * is the column; this is the opposite of a screen x/y pair.
   */
  position: { x: number; y: number };
  required_missions: string[];
  trigger?: Array<Record<string, unknown>>;
  effect?: Array<Record<string, unknown>>;
  completion_reward?: Array<Record<string, unknown>>;
}
