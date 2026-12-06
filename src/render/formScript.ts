import { dataApi, onDataWrite, type DataRow } from '../lib/dataApi';
import { tokenStore } from '../lib/api';
import { sessionValue } from '../lib/sessionApi';
import type { Meta, MetaParam } from '../lib/metaApi';
import type { Values } from './formValues';
import type { Line } from './DetailLines';
import { lookupFields } from './definitions';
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
}

/** What a script was run for. */
export interface ScriptEvent {
  /** The field that changed; empty when a line was added or removed. */
  field?: string;
  value?: string | boolean;
  /** The detail (e.g. "lines") a changed line belongs to, and the line's index in it. */
  detail?: string;
  line?: number;
  /** after_save: the record as saved. */
  row?: DataRow;
  /** Whether the form adds a record or edits one. */
  mode: 'new' | 'edit';
}

/** What the form knows about itself, for helpers that need its fields or must build lines. */
export interface ScriptContext {
  /** The form's own fields. */
  params: MetaParam[];
  /** Each detail (by field, e.g. "lines"): its line fields, and lines made from rows (with the line form's defaults). */
  details: Record<string, { params: MetaParam[]; build: (rows: DataRow[]) => Line[] }>;
  /** The record being edited: its key field (e.g. "id", hidden on the form) and id; null id while adding. */
  record?: { key: string; id: string | null };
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
  'exec', 'getConfig', 'getLookupValue',
  'field', 'value', 'detail', 'index', 'row', 'mode',
] as const;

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

/** A copy a script may change freely; the form takes it over only when the script finishes. */
function draft(state: ScriptState): ScriptState {
  return {
    values: { ...state.values },
    lines: Object.fromEntries(Object.entries(state.lines).map(([k, ls]) => [k, ls.map((l) => ({ ...l }))])),
    hidden: new Set(state.hidden),
    readonly: new Set(state.readonly),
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
   * getLookupValue(path, field): the record a lookup field has picked, or one of its fields:
   *   await getLookupValue('client_id', 'phone')   // the picked client's phone
   *   await getLookupValue('lines.service', 'price') // on the line this event is for
   * Without field, the whole record. null when nothing is picked or the record is gone.
   */
  const getLookupValue = async (path: string, field?: string) => {
    const dot = path.indexOf('.');
    const detailName = dot > 0 ? path.slice(0, dot) : lineOf?.detail;
    const name = dot > 0 ? path.slice(dot + 1) : path;
    const params = detailName ? context?.details[detailName]?.params : context?.params;
    const source = dot > 0 ? (linesOf(path.slice(0, dot))[event.line ?? lineOf?.index ?? -1] as Values | undefined) : own;
    const param = params?.find((p) => p.field_path === name);
    if (!param?.ref_meta_id) throw new ScriptStop(t('"{path}" is not a lookup field.', { path }));
    const picked = source?.[name];
    if (picked === undefined || picked === '' || picked === null) return null;
    const { value } = lookupFields(param);
    let found: DataRow | undefined;
    try {
      found = (await dataApi.list(param.ref_meta_id, { scope: { [value]: String(picked) }, per_page: 1 })).data[0];
    } catch (err) {
      throw new ScriptStop(err instanceof Error ? err.message : String(err));
    }
    if (!found) return null;
    return field ? (found[field] ?? null) : found;
  };

  const header = {
    get: (f: string) => next.values[f],
    set: (f: string, v: unknown) => void (next.values[f] = asInput(v)),
  };
  const linesOf = (detail: string) => (next.lines[detail] ?? []) as Values[];
  const api: Record<(typeof NAMES)[number], unknown> = {
    values: own,
    // The hidden key (e.g. get('id')) answers with the edited record's id; a line has no such fallback.
    get: (f: string) => (f in own || lineOf || f !== context?.record?.key ? own[f] : (context.record.id ?? '')),
    set: (f: string, v: unknown) => void (own[f] = asInput(v)),
    lines: linesOf,
    line: (detail: string, i: number) => linesOf(detail)[i],
    sum: (detail: string, by: string | ((l: Values) => unknown)) =>
      linesOf(detail).reduce((s, l) => s + num(typeof by === 'function' ? by(l) : l[by]), 0),
    setLine: (detail: string, i: number, f: string, v: unknown) => {
      const l = linesOf(detail)[i];
      if (l) l[f] = asInput(v);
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
    hide: (f: string, on = true) => void (on ? next.hidden.add(f) : next.hidden.delete(f)),
    show: (f: string) => void next.hidden.delete(f),
    readonly: (f: string, on = true) => void (on ? next.readonly.add(f) : next.readonly.delete(f)),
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
    getLookupValue,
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
    if (JSON.stringify(ls) !== JSON.stringify(before.lines[k])) lines[k] = ls;
  }
  return { values, lines, hidden: after.hidden, readonly: after.readonly };
}

/**
 * What changed between two versions of a detail's lines: for each line still there, the
 * fields that differ; a line added or removed is one change with no field.
 */
export function lineChanges(before: Line[], after: Line[]): { index: number; field: string; value?: string | boolean }[] {
  if (before.length !== after.length) return [{ index: Math.max(0, Math.min(before.length, after.length) - 1), field: '' }];
  const changes: { index: number; field: string; value?: string | boolean }[] = [];
  after.forEach((l, i) => {
    const old = before[i];
    if (old === l) return;
    for (const key of Object.keys(l)) {
      if (!key.startsWith('_') && l[key] !== old[key]) changes.push({ index: i, field: key, value: l[key] });
    }
  });
  return changes;
}
