import { dataApi, onDataWrite, type DataRow } from '../lib/dataApi';
import { tokenStore } from '../lib/api';
import { exchangeRatesApi } from '../lib/exchangeRatesApi';
import { sessionValue } from '../lib/sessionApi';
import type { Meta, MetaParam } from '../lib/metaApi';
import type { Values } from './formValues';
import { SUBLINES, type Line } from './DetailLines';
import { lookupFields, lookupRowKey, pickedRow } from './definitions';
import type { DrillTarget } from './drilldown';
import { t } from '@/i18n';

/**
 * A form's scripts, written in JavaScript on its meta and run in the browser:
 * - load: once the form has its values (a new record or one being edited);
 * - event: after any field changes, including a field of a line (detail and line say which);
 * - before_save: before saving; error('…') or returning false stops the save;
 * - after_save: after saving, with the saved record as row;
 * - var_fnc: variables and functions every other script can use.
 * Each script sees the helpers in ScriptApi as plain names, e.g. set('total_amount', 0).
 */
export type ScriptKind = 'load' | 'event' | 'before_save' | 'after_save';

export const SCRIPT_COLUMNS = {
  load: 'load_expression_string',
  event: 'event_expression_string',
  before_save: 'before_save_expression_string',
  after_save: 'after_save_expression_string',
  var_fnc: 'var_fnc_expression_string',
} as const;

export type FormScripts = Partial<Record<keyof typeof SCRIPT_COLUMNS, string>>;

/** The scripts a meta has, without blank ones. */
export function scriptsOf(meta: Meta | undefined): FormScripts {
  if (!meta) return {};
  return Object.fromEntries(
    Object.entries(SCRIPT_COLUMNS)
      .map(([kind, column]) => [kind, (meta[column] ?? '').trim()])
      .filter(([, code]) => code !== ''),
  );
}

/** What a script works on: the form's values and its lines, plus which fields it hid or locked. */
export interface ScriptState {
  values: Values;
  lines: Record<string, Line[]>;
  hidden: Set<string>;
  readonly: Set<string>;
  /** required(f, on): fields a script made required (true) or not (false), over their settings. */
  required?: Record<string, boolean>;
  /** setLookupCriteria(path, criteria): exact values a lookup's records must have, by path ('supplier_id', 'lines.item_id'). */
  lookupCriteria?: Record<string, Record<string, string>>;
}

/** What a script was run for. */
export interface ScriptEvent {
  /** The field that changed; empty when a line was added or removed. */
  field?: string;
  value?: string | boolean;
  /**
   * The detail (e.g. "lines", or "lines.deliveries" for lines of lines) a changed line belongs
   * to, and the line's index in it.
   */
  detail?: string;
  line?: number;
  /** For lines of lines: the index at each level, from the form's lines down (line is the last). */
  at?: number[];
  /** after_save: the record as saved. */
  row?: DataRow;
  /** How many trigger(…) calls this run is inside, so one that keeps triggering itself stops. */
  depth?: number;
  /** Whether the form adds a record or edits one. */
  mode: 'new' | 'edit';
  /** What happened to the field: it changed (the default), or it was clicked or double-clicked. */
  kind?: 'change' | 'click' | 'dblclick';
}

/** A script that reacts to clicks (click(…) or dblclick(…)): only then do clicks on fields run it. */
export const usesClicks = (code: string | null | undefined, kind: 'click' | 'dblclick') => !!code && new RegExp(`\\b${kind}\\s*\\(`).test(code);

/** What the form knows about itself, for helpers that need its fields or must build lines. */
export interface ScriptContext {
  /** The form's own fields. */
  params: MetaParam[];
  /** Each detail (by field, e.g. "lines"): its line fields, and lines made from rows (with the line form's defaults). */
  details: Record<string, { params: MetaParam[]; build: (rows: DataRow[]) => Line[] }>;
  /** The record being edited: its key field (e.g. "id", hidden on the form) and id; null id while adding. */
  record?: { key: string; id: string | null };
  /** Opens another meta as a drilldown does (call()); missing where nothing hosts drilldowns. */
  open?: (target: DrillTarget) => void;
}

export interface ScriptResult {
  state: ScriptState;
  messages: string[];
  /** error('…') was called, or before_save returned false. */
  stopped?: string;
}

/** Thrown by error(): stops the script, and a save when before_save throws it. */
class ScriptStop extends Error {}

/** A script that could not run, with the kind it was, for the message. */
export class ScriptFailure extends Error {
  constructor(kind: string, cause: unknown) {
    super(t("The form's {script} script failed: {cause}", { script: t(kind.replace('_', ' ')), cause: cause instanceof Error ? cause.message : String(cause) }));
  }
}

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => (...args: unknown[]) => Promise<unknown>;
const compiled = new Map<string, (...args: unknown[]) => Promise<unknown>>();

/** The helper names, in the order the compiled function takes them. */
const NAMES = [
  'values', 'get', 'set', 'lines', 'line', 'sum', 'setLine', 'removeLine', 'header',
  'num', 'round', 'today', 'hide', 'show', 'readonly', 'message', 'error', 'fill', 'session', 'run',
  'exec', 'getConfig', 'required', 'setLookupCriteria', 'datediff', 'modifydate', 'getLookupValue', 'change', 'click', 'dblclick', 'trigger', 'call', 'rate',
  'field', 'value', 'detail', 'index', 'row', 'mode',
] as const;

/** Every name a script can use, for the editor's suggestions. */
export const SCRIPT_NAMES: readonly string[] = NAMES;

/**
 * Settings from the config tables for getConfig(code): read once per signed-in person, again
 * after any save (a setting may have changed), and only for scripts that call getConfig.
 */
let configs: { token: string | null; values: Promise<Record<string, string | null>> } | null = null;
onDataWrite(() => {
  configs = null;
});
function loadConfigs() {
  const token = tokenStore.get();
  if (!configs || configs.token !== token) {
    configs = { token, values: dataApi.configs().catch(() => ({})) };
  }
  return configs.values;
}

function compile(shared: string, body: string) {
  const source = `${shared}\n;\n${body}`;
  let fn = compiled.get(source);
  if (!fn) {
    fn = new AsyncFunction(...NAMES, `"use strict";\n${source}`);
    compiled.set(source, fn);
  }
  return fn;
}

/**
 * run(code, params, field): runs the get, form or stage query with that code and gives what it
 * answered: a get its first row, a form the record it saved, a stage query {affected, ...}.
 * With field, just that value (a dot path for nested ones; null when it is not there):
 *   const total = await run('cm_act_from_contract_get', { contract_no: 'CON-001' }, 'total_amount');
 * Refusals (no such meta, no permission, a failed check) throw, so the script stops with the reason.
 */
async function runMeta(code: string, params: Record<string, unknown> = {}, field?: string): Promise<unknown> {
  let result: unknown;
  try {
    result = await dataApi.run(code, params);
  } catch (err) {
    throw new ScriptStop(err instanceof Error ? err.message : String(err));
  }
  if (field === undefined || field === null || field === '') return result;
  const value = field.split('.').reduce<unknown>((v, key) => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>)[key] : undefined), result);
  return value === undefined ? null : value;
}

/** A value as an input holds it: text, or true/false for a toggle. */
/** How deep trigger(…) may go inside trigger(…) before it is taken as calling itself. */
const MAX_TRIGGER_DEPTH = 5;

const asInput = (v: unknown): string | boolean => (typeof v === 'boolean' ? v : v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const round = (v: unknown, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(num(v) * f) / f;
};
const today = () => new Date().toLocaleDateString('sv-SE');

type DateUnit = 'year' | 'month' | 'week' | 'day' | 'hour' | 'minute' | 'second';
const DATE_UNITS: DateUnit[] = ['year', 'month', 'week', 'day', 'hour', 'minute', 'second'];
const UNIT_MS: Record<'week' | 'day' | 'hour' | 'minute' | 'second', number> = { week: 604_800_000, day: 86_400_000, hour: 3_600_000, minute: 60_000, second: 1000 };

/** 'day', 'days' or 'DAY' → day; anything else stops the script. */
function dateUnit(type: unknown, fn: string): DateUnit {
  const unit = String(type ?? '').trim().toLowerCase().replace(/s$/, '') as DateUnit;
  if (!DATE_UNITS.includes(unit)) throw new ScriptStop(t('{fn}(): "{type}" is not one of {units}.', { fn, type: String(type), units: DATE_UNITS.join(', ') }));
  return unit;
}

/** A form's date ('2026-12-13'), date and time ('2026-12-13 09:30[:15]' or with T) or a Date, as local time; null when empty or not a date. */
function parseDate(v: unknown): { date: Date; timed: boolean } | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : { date: new Date(v), timed: true };
  const m = String(v ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const date = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  return Number.isNaN(date.getTime()) ? null : { date, timed: m[4] !== undefined };
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateText = (d: Date, timed: boolean) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` + (timed ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : '');

/**
 * datediff(type, from, to): whole years, months, weeks, days, hours, minutes or seconds from
 * from to to (negative when to is earlier). A month or year counts once its day comes round,
 * as modifydate moves it: Jan 15 → Feb 14 is 0 months, Jan 31 → Feb 28 is 1. null when either is empty or not a date.
 */
function datediff(type: unknown, from: unknown, to: unknown): number | null {
  const unit = dateUnit(type, 'datediff');
  const a = parseDate(from);
  const b = parseDate(to);
  if (!a || !b) return null;
  if (unit === 'year' || unit === 'month') {
    const [x, y, sign] = a.date <= b.date ? [a.date, b.date, 1] : [b.date, a.date, -1];
    let months = (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth();
    // Not a whole month yet when the later date's day (and time) is before the earlier one's.
    const shifted = new Date(x);
    shifted.setMonth(x.getMonth() + months);
    if (shifted.getMonth() !== (x.getMonth() + months + 1200) % 12) shifted.setDate(0);
    if (shifted > y) months--;
    const whole = unit === 'year' ? Math.trunc(months / 12) : months;
    return sign * whole || 0;
  }
  // Days and weeks by the calendar (a summer-time change doesn't make a day 23 hours short).
  const ms = unit === 'day' || unit === 'week'
    ? Date.UTC(b.date.getFullYear(), b.date.getMonth(), b.date.getDate(), b.date.getHours(), b.date.getMinutes(), b.date.getSeconds()) -
      Date.UTC(a.date.getFullYear(), a.date.getMonth(), a.date.getDate(), a.date.getHours(), a.date.getMinutes(), a.date.getSeconds())
    : b.date.getTime() - a.date.getTime();
  return Math.trunc(ms / UNIT_MS[unit]) || 0;
}

/**
 * modifydate(date, type, value): the date moved by value years, months, weeks, days, hours,
 * minutes or seconds (negative goes back). A month on the 31st ends at the month's last day
 * (2026-01-31 + 1 month = 2026-02-28). Gives the form's format: a date stays a date, unless hours,
 * minutes or seconds are added; a date and time stays one. '' when date is empty or not a date.
 */
function modifydate(date: unknown, type: unknown, value: unknown): string {
  const unit = dateUnit(type, 'modifydate');
  const parsed = parseDate(date);
  if (!parsed) return '';
  const n = Math.trunc(Number(value) || 0);
  const d = parsed.date;
  if (unit === 'year' || unit === 'month') {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + (unit === 'year' ? n * 12 : n));
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  } else if (unit === 'week' || unit === 'day') {
    d.setDate(d.getDate() + (unit === 'week' ? n * 7 : n));
  } else {
    d.setTime(d.getTime() + n * UNIT_MS[unit]);
  }
  return dateText(d, parsed.timed || (unit !== 'year' && unit !== 'month' && unit !== 'week' && unit !== 'day'));
}

/** A copy a script may change freely; the form takes it over only when the script finishes. */
function draft(state: ScriptState): ScriptState {
  return {
    values: { ...state.values },
    lines: Object.fromEntries(Object.entries(state.lines).map(([k, ls]) => [k, ls.map((l) => ({ ...l }))])),
    hidden: new Set(state.hidden),
    readonly: new Set(state.readonly),
    required: { ...state.required },
    lookupCriteria: { ...state.lookupCriteria },
  };
}

/**
 * Runs one of a form's scripts on a copy of its state and returns the changed copy.
 * lineOf: for a line form's script, the line it runs on (detail and index); get and set then
 * work on that line, and header.get/header.set on the form above.
 * context: the form's fields and details, for fill() into lines and getLookupValue().
 */
export async function runScript(
  scripts: FormScripts,
  kind: ScriptKind,
  state: ScriptState,
  event: ScriptEvent,
  lineOf?: { detail: string; index: number },
  context?: ScriptContext,
): Promise<ScriptResult> {
  const body = scripts[kind];
  if (!body) return { state, messages: [] };

  const next = draft(state);
  const messages: string[] = [];
  const own = lineOf ? (next.lines[lineOf.detail]?.[lineOf.index] as Values | undefined) : next.values;
  if (!own) return { state, messages };

  // getConfig is plain (no await), so its settings are read before the script starts.
  const settings = /\bgetConfig\b/.test(`${scripts.var_fnc ?? ''}\n${body}`) ? await loadConfigs() : {};
  // Lines fill() is still bringing in: the script waits for them before the form takes its changes,
  // so fill(…) works with or without await.
  const pending: Promise<unknown>[] = [];

  /**
   * fill(code, filter, detail, map): adds to `detail` a line for each row the datagrid `code`
   * shows with exactly the values in `filter`, after the lines already there. map {lineField: 'rowField'} (or a
   * function of the row) says what goes where; without it, fields of the same name are copied.
   * A row already in the lines is skipped: one whose line would match an existing line in every
   * field fill sets, or only in `key` (a line field or a list of them) when given:
   *   fill('salon_crm_services_grid', { category: 'Cuts' }, 'lines', { service: 'name', price: 'price' }, 'service');
   * Gives the number of lines added. fill(getMetaId, params) still gives a get meta's values, as before.
   */
  const fill = (
    meta: number | string,
    filter: Record<string, unknown> = {},
    detail?: string,
    map?: Record<string, string | ((row: DataRow) => unknown)>,
    key?: string | string[],
  ) => {
    if (typeof meta === 'number') return dataApi.fill(meta, filter as Record<string, string>);
    const into = detail ?? '';
    const filling = (async () => {
      const target = context?.details[into];
      if (!target) throw new ScriptStop(t('This form has no lines called "{detail}".', { detail: into }));
      let rows: DataRow[];
      try {
        rows = await dataApi.rows(meta, filter);
      } catch (err) {
        throw new ScriptStop(err instanceof Error ? err.message : String(err));
      }
      const given = map
        ? rows.map((r) => Object.fromEntries(Object.entries(map).map(([to, from]) => [to, typeof from === 'function' ? from(r) : r[from]])))
        : rows;
      // Compared as built, so numbers and dates read the same way on both sides.
      const by = key === undefined ? Object.keys(map ?? given[0] ?? {}) : Array.isArray(key) ? key : [key];
      const signature = (l: Line) => JSON.stringify(by.map((f) => String(l[f] ?? '')));
      const kept = next.lines[into] ?? [];
      const seen = new Set(kept.map(signature));
      const added = target.build(given).filter((l) => !seen.has(signature(l)) && Boolean(seen.add(signature(l))));
      next.lines[into] = [...kept, ...added];
      return added.length;
    })();
    pending.push(filling);
    // Marked as looked after now; a failure still stops the script when it is waited for.
    filling.catch(() => undefined);
    return filling;
  };

  /**
   * getLookupValue(path, field): the record a lookup field has picked, or one of its fields, from
   * the record the form keeps beside the field (no server call, so no await needed):
   *   getLookupValue('client_id', 'phone')        // the picked client's phone
   *   getLookupValue('lines.service', 'price')    // on the line this event is for
   *   getLookupValue('lines.deliveries.place')    // on the line of a line this event is for
   * Without field, the whole record. null when nothing is picked, or its record isn't in yet (a
   * value set by a script this run, or a record just opened whose lookups are still coming).
   */
  const getLookupValue = (path: string, field?: string) => {
    const dot = path.lastIndexOf('.');
    const detailPath = dot > 0 ? path.slice(0, dot) : '';
    const name = dot > 0 ? path.slice(dot + 1) : path;
    const names = detailPath ? detailPath.split('.') : lineOf ? [lineOf.detail] : [];
    // Fields known for the form and its own lines; a line of a line's are not, and aren't checked.
    const params = names.length === 1 ? context?.details[names[0]]?.params : names.length ? undefined : context?.params;
    const param = params?.find((p) => p.field_path === name);
    if (params && !param?.ref_meta_id) throw new ScriptStop(t('"{path}" is not a lookup field.', { path }));
    // Where the field is: the form (or, in a line form's script, its line), or the line this event is for.
    const source: Values | undefined = !detailPath
      ? own
      : detailPath === event.detail && changedAt.length === changedNames.length
        ? lineAt(changedNames, changedAt)
        : names.length === 1
          ? linesOf(names[0])[event.line ?? lineOf?.index ?? -1]
          : undefined;
    let row: DataRow | null = null;
    if (source && param) row = pickedRow(source, param);
    else if (source) {
      try {
        row = JSON.parse(String(source[lookupRowKey(name)] || 'null')) as DataRow | null;
      } catch {
        row = null;
      }
    }
    if (!row) return null;
    return field ? (row[field] ?? null) : row;
  };

  /** A field's definition: the form's own (no detail), or a line field of one of its details. */
  const paramOf = (detail: string | undefined, f: string): MetaParam | undefined =>
    (detail ? context?.details[detail]?.params : context?.params)?.find((p) => p.field_path === f);
  /**
   * A lookup field a script set: its record is fetched and kept beside it, as a pick keeps it,
   * so getLookupValue gives it (after await set(…) in the same script; the form waits for it in
   * any case). Its fill isn't applied: only a person's pick fills fields.
   */
  const keepLookupRow = (param: MetaParam | undefined, target: Values | undefined): Promise<void> | undefined => {
    if (!target || !param?.is_select || !param.ref_meta_id) return undefined;
    const value = target[param.field_path];
    const key = lookupRowKey(param.field_path);
    // The record it had is not this one's: gone until the new one is in.
    target[key] = '';
    if (value === '' || value === false) return undefined;
    const field = lookupFields(param).value;
    const done = dataApi.list(param.ref_meta_id, { scope: { [field]: String(value) }, per_page: 1 }).then(
      (page) => {
        const row = page.data[0];
        if (row && target[param.field_path] === value) target[key] = JSON.stringify(row);
      },
      () => undefined,
    );
    pending.push(done);
    return done;
  };

  /** trigger(…)'s run (see trigger in the helpers below). */
  const triggerRun = async (path: string, index?: number | number[]): Promise<void> => {
    const depth = (event.depth ?? 0) + 1;
    if (depth > MAX_TRIGGER_DEPTH) throw new ScriptStop(t('trigger() kept calling itself: stopped after {n} levels.', { n: MAX_TRIGGER_DEPTH }));
    const run = async (ev: Omit<ScriptEvent, 'mode' | 'depth'>) => {
      const result = await runScript(scripts, 'event', next, { ...ev, mode: event.mode, depth }, lineOf, context);
      takeOver(result.state);
      messages.push(...result.messages);
      if (result.stopped) throw new ScriptStop(result.stopped);
    };
    const dot = path.lastIndexOf('.');
    // A detail itself ('lines'): a line added or removed.
    if (dot < 0 && (path in next.lines || context?.details[path])) return run({ detail: path, field: '' });
    if (dot < 0) return run({ field: path, value: next.values[path] ?? own[path] });
    const detailPath = path.slice(0, dot);
    const field = path.slice(dot + 1);
    const names = detailPath.split('.');
    const given = index === undefined ? undefined : Array.isArray(index) ? index : [index];
    const where: number[][] = given
      ? [given]
      : detailPath === event.detail && changedAt.length === names.length
        ? [changedAt]
        : allLineSpots(names);
    for (const at of where) {
      const line = lineAt(names, at);
      if (line) await run({ field, value: line[field], detail: detailPath, line: at[at.length - 1], at });
    }
  };

  /** Where every line of these details sits (an index per level), in order: e.g. each delivery of each order line. */
  const allLineSpots = (names: string[]): number[][] => {
    const walk = (lines: Line[], depth: number, at: number[]): number[][] =>
      lines.flatMap((l, i) => (depth === names.length - 1 ? [[...at, i]] : walk(l[SUBLINES]?.[names[depth + 1]] ?? [], depth + 1, [...at, i])));
    return walk(next.lines[names[0]] ?? [], 0, []);
  };
  /**
   * Takes over what a triggered run left, into this run's own copy (which the rest of the script
   * holds): values, lines (a line form's own line stays the same object), hidden and read-only.
   */
  const takeOver = (done: ScriptState) => {
    for (const k of Object.keys(next.values)) if (!(k in done.values)) delete next.values[k];
    Object.assign(next.values, done.values);
    for (const [k, ls] of Object.entries(done.lines)) next.lines[k] = [...ls];
    if (lineOf) {
      const list = next.lines[lineOf.detail];
      const now = list?.[lineOf.index];
      if (list && now && now !== own) {
        Object.assign(own, now);
        list[lineOf.index] = own as Line;
      }
    }
    next.hidden.clear();
    done.hidden.forEach((f) => next.hidden.add(f));
    next.readonly.clear();
    done.readonly.forEach((f) => next.readonly.add(f));
    next.required = { ...done.required };
    next.lookupCriteria = { ...done.lookupCriteria };
  };

  const header = {
    get: (f: string) => next.values[f],
    set: (f: string, v: unknown) => {
      next.values[f] = asInput(v);
      return keepLookupRow(paramOf(undefined, f), next.values);
    },
  };
  const linesOf = (detail: string) => (next.lines[detail] ?? []) as Values[];
  /** The values of a field over lines, in order: lines of lines go one level deeper each and come out as one list. */
  const lineValues = (lines: Values[], path: string[]): unknown[] =>
    path.length === 1 ? lines.map((l) => l[path[0]]) : lines.flatMap((l) => lineValues(((l as Line)[SUBLINES]?.[path[0]] ?? []) as Values[], path.slice(1)));
  /**
   * get('lines.quantity'): every line's quantity, as a list; get('lines.deliveries.quantity'): the
   * deliveries of every line, as one list. A line's own script reads its lines of lines so too.
   */
  const fromLines = (f: string): unknown[] | undefined => {
    const [detail, ...rest] = f.split('.');
    if (!rest.length) return undefined;
    const lines = lineOf ? ((own as Line)[SUBLINES]?.[detail] as Values[] | undefined) : (next.lines[detail] as Values[] | undefined);
    return lines ? lineValues(lines, rest) : undefined;
  };
  // Inside change(…)'s function (while it runs, awaits included): get/set('lines.x') mean the changed line's x.
  let inChange = 0;
  // Where the changed line sits: detail names and the index at each level ('lines.deliveries', [0, 2]).
  const changedNames = (event.detail ?? '').split('.').filter(Boolean);
  const changedAt = event.at ?? (event.line === undefined ? [] : [event.line]);
  /** The line at these indices down these details, if it is there. */
  const lineAt = (names: string[], at: number[]): Line | undefined => {
    let line: Line | undefined = (next.lines[names[0]] ?? [])[at[0]];
    for (let k = 1; line && k < names.length; k++) line = line[SUBLINES]?.[names[k]]?.[at[k]];
    return line;
  };
  /**
   * Sets a field of the line at these indices. A line of a line is replaced along its way down
   * (the lines under the form's own lines are shared with the form until a script changes them).
   */
  const writeAt = (names: string[], at: number[], f: string, v: unknown) => {
    const top = (next.lines[names[0]] ?? [])[at[0]];
    if (!top) return;
    if (names.length === 1) {
      top[f] = asInput(v);
      return;
    }
    const rewrite = (line: Line, depth: number): Line | undefined => {
      const name = names[depth];
      const list = line[SUBLINES]?.[name];
      const child = list?.[at[depth]];
      if (!list || !child) return undefined;
      const changed = depth === names.length - 1 ? ({ ...child, [f]: asInput(v) } as Line) : rewrite(child, depth + 1);
      if (!changed) return undefined;
      return { ...line, [SUBLINES]: { ...line[SUBLINES], [name]: list.map((l, k) => (k === at[depth] ? changed : l)) } };
    };
    const updated = rewrite(top, 1);
    if (updated) top[SUBLINES] = updated[SUBLINES];
  };
  /** change(…), click(…), dblclick(…): fn runs when the event is of that kind and one of the paths matches it. */
  const on = (kind: 'change' | 'click' | 'dblclick', paths: string | string[], fn: (value: unknown, index: number, at: number[]) => unknown) => {
    if ((event.kind ?? 'change') !== kind) return undefined;
    const changed = event.field ?? '';
    const where = event.detail ?? '';
    const hit = (Array.isArray(paths) ? paths : [paths]).some((path) => {
      const dot = path.lastIndexOf('.');
      if (dot < 0) return where ? path === where : changed !== '' && path === changed;
      return where === path.slice(0, dot) && (changed === '' || changed === path.slice(dot + 1));
    });
    if (!hit) return undefined;
    inChange++;
    let result: unknown;
    try {
      result = fn(event.value, event.line ?? lineOf?.index ?? -1, changedAt);
    } finally {
      if (!(result instanceof Promise)) inChange--;
    }
    if (result instanceof Promise) {
      const done = result.finally(() => inChange--);
      pending.push(done);
      done.catch(() => undefined);
      return done;
    }
    return result;
  };

  /**
   * The field of the changed line a 'lines.x' (or 'lines.deliveries.x') name means inside
   * change(…), else undefined. Its line is missing when the change was that line being removed:
   * get gives undefined, set nothing.
   */
  const changedLineField = (f: string): { line?: Line; name: string } | undefined => {
    if (!inChange || !changedNames.length || changedAt.length !== changedNames.length || !f.startsWith(`${event.detail}.`)) return undefined;
    const name = f.slice((event.detail ?? '').length + 1);
    return name.includes('.') ? undefined : { line: lineAt(changedNames, changedAt), name };
  };
  const api: Record<(typeof NAMES)[number], unknown> = {
    values: own,
    // The hidden key (e.g. get('id')) answers with the edited record's id; a line has no such fallback.
    get: (f: string) => {
      const at = changedLineField(f);
      if (at) return at.line?.[at.name];
      return f in own ? own[f] : (fromLines(f) ?? (lineOf || f !== context?.record?.key ? own[f] : (context.record.id ?? '')));
    },
    // set(f, v) on a lookup field also fetches its record (see keepLookupRow): await it to read it in the same script.
    set: (f: string, v: unknown) => {
      const at = changedLineField(f);
      if (at) {
        if (!at.line) return undefined;
        writeAt(changedNames, changedAt, at.name, v);
        // A line of the form's own lines: its field is known (a line of a line's is fetched after the script).
        return changedNames.length === 1 ? keepLookupRow(paramOf(changedNames[0], at.name), lineAt(changedNames, changedAt)) : undefined;
      }
      // Not about one changed line, set('lines.x', v) sets x on every line, as get('lines.x') reads
      // every line's x (e.g. a header field copied down to all lines when it changes).
      const [detail, name, ...deeper] = f.split('.');
      if (!lineOf && name && !deeper.length && !(f in own) && Array.isArray(next.lines[detail])) {
        const param = paramOf(detail, name);
        const fetches = next.lines[detail].map((l) => {
          l[name] = asInput(v);
          return keepLookupRow(param, l);
        });
        return fetches.some((p) => p) ? Promise.all(fetches) : undefined;
      }
      own[f] = asInput(v);
      return keepLookupRow(paramOf(lineOf?.detail, f), own);
    },
    lines: linesOf,
    line: (detail: string, i: number) => linesOf(detail)[i],
    sum: (detail: string, by: string | ((l: Values) => unknown)) =>
      linesOf(detail).reduce((s, l) => s + num(typeof by === 'function' ? by(l) : l[by]), 0),
    setLine: (detail: string, i: number, f: string, v: unknown) => {
      const l = linesOf(detail)[i];
      if (!l) return undefined;
      l[f] = asInput(v);
      return keepLookupRow(paramOf(detail, f), l);
    },
    // Takes line i out of the detail (e.g. a duplicate); the lines after it move up.
    removeLine: (detail: string, i: number) => {
      const ls = next.lines[detail];
      if (ls && i >= 0 && i < ls.length) next.lines[detail] = ls.filter((_, j) => j !== i);
    },
    header,
    num,
    round,
    today,
    datediff,
    modifydate,
    hide: (f: string, on = true) => void (on ? next.hidden.add(f) : next.hidden.delete(f)),
    show: (f: string) => void next.hidden.delete(f),
    readonly: (f: string, on = true) => void (on ? next.readonly.add(f) : next.readonly.delete(f)),
    // required(f, on): the form asks for f before saving (on), or stops asking (false). A field
    // required in its settings is still checked by the server: required(f, false) only drops the form's mark.
    required: (f: string, on = true) => void ((next.required ??= {})[f] = on),
    /**
     * setLookupCriteria(path, {field: value}): the lookup offers only records with exactly these
     * values (fields of the lookup's records); setLookupCriteria(path, false) offers all again.
     *   setLookupCriteria('lines.item_id', { category_id: get('category_id') });
     * A line's lookup ('lines.item_id') goes for every line. An empty value leaves that field out.
     */
    setLookupCriteria: (path: string, criteria: Record<string, unknown> | false | null) => {
      const all = (next.lookupCriteria = { ...next.lookupCriteria });
      const kept: Record<string, string> = {};
      for (const [k, v] of Object.entries(criteria || {})) if (v !== null && v !== undefined && v !== '' && typeof v !== 'object') kept[k] = String(v);
      if (!criteria || !Object.keys(kept).length) delete all[path];
      else all[path] = kept;
    },
    message: (text: unknown) => void messages.push(String(text)),
    error: (text: unknown) => {
      throw new ScriptStop(String(text));
    },
    fill,
    // A custom session value of the signed-in user, e.g. session('sessionemployeeid').
    session: (path: string) => sessionValue(path) ?? null,
    run: runMeta,
    // exec(code, params): runs a get, form or stage query and goes on at once, without its answer.
    // "Done" shows when it worked; a refusal opens the error dialog.
    exec: (code: string, params: Record<string, unknown> = {}) => void dataApi.exec(code, params),
    // getConfig(code, fallback?): a setting from the config tables, as text (this person's own, else everyone's).
    getConfig: (code: string, fallback: unknown = null) => settings[code] ?? fallback,
    // rate(currency, date?): MNT per unit on that day, or the last day before it (exchange rates); null without one.
    rate: (currency: string, date?: string | null) =>
      exchangeRatesApi.rate(String(currency ?? ''), date ? String(date).slice(0, 10) : undefined).then(
        (r) => r.rate,
        () => null,
      ),
    getLookupValue,
    /**
     * trigger(path, index?): runs On change as if this field had just changed, and goes on with
     * what it changed (await it to see that in the same script):
     *   await trigger('total_amount')          // a field of the form
     *   await trigger('lines.quantity')        // the line this event is for, else every line in turn
     *   await trigger('lines.quantity', 2)     // the third line ([i, j] for a line of a line)
     *   await trigger('lines')                 // as if a line was added or removed
     */
    trigger: (path: string, index?: number | number[]) => {
      // Waited for before the form takes the changes, even when the script doesn't await it.
      const done = triggerRun(path, index);
      pending.push(done);
      done.catch(() => undefined);
      return done;
    },
    /**
     * call(code, params?) / call(code, getCode, getParams?): opens the meta with this code the way a
     * drilldown does (a modal; another call inside it stacks, with a way back), with these values:
     *   call('proc_orders_grid', { supplier_id: get('supplier_id') })   // a grid filtered so
     *   call('proc_order_form', { id: get('order_id') })                // a form on that record
     *   call('proc_order_report', 'proc_order_get', { id: get('id') })  // a get's first row as its values
     * A grid or statement takes them as its filters' values (fields marked as filters), a form as defaults (id: that record), a
     * report or workspace its id. params may also say _open: 'modal' | 'drawer' | 'page'.
     */
    call: (code: string, getOrParams?: string | Record<string, unknown>, getParams?: Record<string, unknown>) => {
      const opening = (async () => {
        if (!context?.open) throw new ScriptStop(t('call() cannot open "{code}" here.', { code }));
        let meta: { id: number; name: string };
        let values: Record<string, unknown>;
        try {
          meta = await dataApi.metaByCode(code);
          values = typeof getOrParams === 'string' ? await dataApi.run(getOrParams, getParams ?? {}) : (getOrParams ?? {});
        } catch (err) {
          throw new ScriptStop(err instanceof Error ? err.message : String(err));
        }
        const params: Record<string, string> = {};
        for (const [k, v] of Object.entries(values)) {
          if (k !== '_open' && v !== null && v !== undefined && v !== '' && typeof v !== 'object') params[k] = String(v);
        }
        const mode = values._open;
        context.open({ metaId: meta.id, params, label: meta.name, open: mode === 'drawer' || mode === 'page' ? mode : 'modal' });
      })();
      pending.push(opening);
      opening.catch(() => undefined);
      return opening;
    },
    /**
     * change(paths, fn): in On change, runs fn(value, index, at) when one of these fields changed:
     * 'total' a field of the form; 'lines.quantity' a field of a line, and also when a line of
     * 'lines' is added or removed; 'lines' any change in those lines; 'lines.deliveries.quantity'
     * a field of a line's line (at: its line's index, then its own). A list matches any of them:
     *   change(['lines.quantity', 'lines.unit_price'], () => set('total_amount', orderTotal()));
     * Inside fn, get('lines.quantity') and set('lines.total', v) mean the line that changed.
     * Gives fn's result (await it when fn is async), or undefined when nothing matched.
     */
    change: (paths: string | string[], fn: (value: unknown, index: number, at: number[]) => unknown) => on('change', paths, fn),
    /** click(paths, fn): as change(…), when one of these fields (a button field, or any field) is clicked. */
    click: (paths: string | string[], fn: (value: unknown, index: number, at: number[]) => unknown) => on('click', paths, fn),
    /** dblclick(paths, fn): as change(…), when one of these fields is double-clicked. */
    dblclick: (paths: string | string[], fn: (value: unknown, index: number, at: number[]) => unknown) => on('dblclick', paths, fn),
    field: event.field ?? '',
    value: event.value,
    detail: event.detail ?? '',
    index: event.line ?? lineOf?.index ?? -1,
    row: event.row,
    mode: event.mode,
  };

  try {
    const fn = compile(scripts.var_fnc ?? '', body);
    const returned = await fn(...NAMES.map((n) => api[n]));
    await Promise.all(pending);
    if (kind === 'before_save' && returned === false) return { state: next, messages, stopped: messages.pop() ?? t('The form stopped the save.') };
    return { state: next, messages };
  } catch (err) {
    if (err instanceof ScriptStop) return { state: next, messages, stopped: err.message };
    throw new ScriptFailure(kind, err);
  }
}

/**
 * What a script changed (from before to after), laid over now: the form as it is when the
 * script finishes. Values and lines it did not touch keep what came in meanwhile; hidden and
 * readonly fields are the script's.
 */
export function scriptChanges(before: ScriptState, after: ScriptState, now: ScriptState): ScriptState {
  if (before === after) return now;
  const values = { ...now.values };
  for (const [k, v] of Object.entries(after.values)) {
    if (v !== before.values[k]) values[k] = v;
  }
  const lines = { ...now.lines };
  for (const [k, ls] of Object.entries(after.lines)) {
    if (linesJson(ls) !== linesJson(before.lines[k])) lines[k] = ls;
  }
  return { values, lines, hidden: after.hidden, readonly: after.readonly, required: after.required, lookupCriteria: after.lookupCriteria };
}

/** One change in a detail's lines: where (index at each level; path: the lines of lines it is in, if any) and which field. */
export interface LineChange {
  at: number[];
  path: string[];
  field: string;
  value?: string | boolean;
}

/**
 * What changed between two versions of a detail's lines: for each line still there, the
 * fields that differ, and the same for its own lines; a line added or removed is one change
 * with no field.
 */
export function lineChanges(before: Line[], after: Line[]): LineChange[] {
  if (before.length !== after.length) return [{ at: [Math.max(0, Math.min(before.length, after.length) - 1)], path: [], field: '' }];
  const changes: LineChange[] = [];
  after.forEach((l, i) => {
    const old = before[i];
    if (old === l) return;
    for (const key of Object.keys(l)) {
      if (!key.startsWith('_') && l[key] !== old[key]) changes.push({ at: [i], path: [], field: key, value: l[key] });
    }
    const was = old[SUBLINES] ?? {};
    for (const [name, sub] of Object.entries(l[SUBLINES] ?? {})) {
      if (sub === was[name]) continue;
      for (const c of lineChanges(was[name] ?? [], sub)) changes.push({ ...c, at: [i, ...c.at], path: [name, ...c.path] });
    }
  });
  return changes;
}

/** Lines as JSON with their own lines in it (JSON leaves the SUBLINES key out). */
const linesJson = (lines: Line[] | undefined): string => {
  const plain = (ls: Line[]): unknown[] =>
    ls.map((l) => ({ ...l, _sub: Object.fromEntries(Object.entries(l[SUBLINES] ?? {}).map(([k, sub]) => [k, plain(sub)])) }));
  return JSON.stringify(lines ? plain(lines) : null);
};
