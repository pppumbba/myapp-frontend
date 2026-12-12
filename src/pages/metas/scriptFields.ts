import { useEffect, useState } from 'react';
import { metaApi, type MetaParam } from '../../lib/metaApi';
import type { CodeField, CodeFieldGroup, CodeName } from '../../components/CodeEditor';
import { t } from '@/i18n';

/** How deep lines of lines go (as forms allow). */
const MAX_DEPTH = 3;

const isLines = (p: MetaParam) => (p.data_type === 'detail' || p.data_type === 'subgrid') && typeof p.ref_meta_id === 'number' && p.ref_meta_id > 0;

/** A field as the list shows it: a line's field under its detail's path, e.g. lines.quantity. */
const toField = (p: MetaParam, path: string[]): CodeField => ({
  name: [...path, p.field_path].join('.'),
  label: p.label_name || p.param_name,
  type: p.data_type ?? undefined,
  hidden: !p.is_show,
});

/**
 * The fields a form's scripts can name: the form's own, then each detail's line fields (and
 * their lines', a few levels down), for the list beside the script editor. skip: the column
 * that ties a line to its record, which a script never needs.
 */
async function groupsOf(metaId: number, title: string, path: string[], depth: number, skip?: unknown): Promise<CodeFieldGroup[]> {
  const params = await metaApi.params(metaId);
  const own = params.filter((p) => p.data_type !== 'detail' && p.data_type !== 'subgrid' && p.field_path !== skip);
  const groups: CodeFieldGroup[] = [
    {
      title,
      note: path.length ? `detail '${path.join('.')}'` : undefined,
      fields: own.map((p) => toField(p, path)),
    },
  ];
  if (depth >= MAX_DEPTH) return groups;
  const nested = await Promise.all(
    params
      .filter(isLines)
      .map((d) =>
        groupsOf(d.ref_meta_id as number, d.label_name || d.param_name || d.field_path, [...path, d.field_path], depth + 1, (d.json_config as { foreign_key?: unknown } | null)?.foreign_key),
      ),
  );
  return [...groups, ...nested.flat()];
}

/** The fields of this form and its lines, for its script editors; undefined while loading or without a form. */
export function useScriptFields(metaId: number | undefined, enabled: boolean): CodeFieldGroup[] | undefined {
  const [groups, setGroups] = useState<CodeFieldGroup[] | undefined>(undefined);
  useEffect(() => {
    if (!enabled || !metaId) {
      setGroups(undefined);
      return;
    }
    let live = true;
    groupsOf(metaId, t('This form'), [], 1).then(
      (list) => live && setGroups(list),
      () => live && setGroups(undefined),
    );
    return () => {
      live = false;
    };
  }, [metaId, enabled]);
  return groups;
}

/** [signature, what it does, what a click puts in the code] */
const HELPERS: [string, string, string][] = [
  ["get(field)", 'A field\'s value; get(\'lines.f\') every line\'s (inside change: the changed line\'s).', "get('')"],
  ["set(field, value)", 'Sets a field; inside change, set(\'lines.f\', v) sets the changed line\'s. A lookup fetches its record (await it to read it).', "set('', )"],
  ["change(path, fn)", 'Runs fn(value, index, at) when that field (or one of a list) changed: \'f\', \'lines.f\', \'lines\'.', "change('', (value) => {\n  \n});"],
  ["await trigger(path, index?)", 'Runs On change as if that field had changed (every line, or line index).', "await trigger('')"],
  ["call(code, params | getCode, getParams)", 'Opens a meta as a drilldown does: a grid, form, report…', "call('', {})"],
  ['values', 'All of the form\'s values, by field.', 'values'],
  ["lines(detail)", 'A detail\'s lines, a list of their values.', "lines('')"],
  ["line(detail, i)", 'Line i of a detail.', "line('', 0)"],
  ["sum(detail, field | fn)", 'Adds up a field (or what fn gives) over the lines.', "sum('', '')"],
  ["setLine(detail, i, field, value)", 'Sets a field of line i.', "setLine('', i, '', )"],
  ["removeLine(detail, i)", 'Takes line i out.', "removeLine('', i)"],
  ['header.get(f) / header.set(f, v)', 'In a line\'s own script: the form\'s fields.', "header.get('')"],
  ["num(value)", 'A number from a value; 0 when empty.', 'num()'],
  ["round(value, digits)", 'Rounds to that many digits.', 'round(, 2)'],
  ['today()', 'Today, as yyyy-MM-dd.', 'today()'],
  ["datediff(type, from, to)", 'Whole years, months, weeks, days, hours, minutes or seconds between two dates.', "datediff('day', , )"],
  ["modifydate(date, type, value)", 'A date moved by that many years, months, weeks, days, hours…', "modifydate(, 'day', 1)"],
  ["hide(field)", 'Hides a field; show(field) brings it back.', "hide('')"],
  ["show(field)", 'Shows a hidden field.', "show('')"],
  ["readonly(field, on?)", 'Locks a field; readonly(f, false) unlocks it.', "readonly('', true)"],
  ["required(field, on?)", 'Makes a field required; required(f, false) stops asking for it.', "required('', true)"],
  ["setLookupCriteria(path, criteria | false)", 'Keeps a lookup to records with these values: setLookupCriteria(\'lines.item_id\', {category_id: 3}); false offers all again.', "setLookupCriteria('', {})"],
  ["message(text)", 'Shows a note on the form.', "message('')"],
  ["error(text)", 'Stops the script (and the save, in Before save) with this message.', "error('')"],
  ["await run(code, params, field?)", 'Runs a get (its first row), a form (saves a record) or a stage query.', "await run('', {})"],
  ["exec(code, params)", 'Runs a get, form or stage query without waiting.', "exec('', {})"],
  ["await fill(code, filter, detail, map)", 'Adds a line per row of a grid: {lineField: rowField}.', "await fill('', {}, '', {})"],
  ["getLookupValue(path, field?)", 'A field of the record a lookup picked.', "getLookupValue('', '')"],
  ["getConfig(code, fallback?)", 'A setting from the config tables.', "getConfig('')"],
  ["session(path)", 'A session value of the signed-in person.', "session('')"],
  ['field / value / detail / index / row / mode', 'What changed: its field, value, detail and line index; mode is new or edit.', 'field'],
];

/** The helpers a form's scripts can call, listed under the fields; a click puts a call in the code. */
export function scriptHelpers(): CodeFieldGroup {
  return {
    title: t('Helpers'),
    fields: HELPERS.map(([signature, about, insert]) => ({ name: signature, label: t(about), insert })),
  };
}

/** A helper's name in its signature: get(field) → get, await run(…) → run, header.get(f) / … → header. */
const helperName = (signature: string) => signature.replace(/^await\s+/, '').match(/^[\w$]+/)?.[0] ?? '';

/**
 * What the script editor suggests as you type: the helpers (with their call and what they do) and
 * what Variables & functions declares (shared: its code), which every other script can use.
 */
export function scriptCompletions(names: readonly string[], shared = ''): CodeName[] {
  const out = new Map<string, CodeName>();
  for (const name of names) {
    const helper = HELPERS.find(([signature]) => helperName(signature) === name);
    const call = helper?.[0].replace(/^await\s+/, '');
    out.set(name, {
      label: name,
      type: call?.startsWith(name + '(') ? 'function' : 'variable',
      detail: call?.startsWith(name + '(') ? call.slice(name.length) : undefined,
      info: helper ? t(helper[1]) : undefined,
    });
  }
  const from = t('From Variables & functions');
  const ident = '[A-Za-z_$][\\w$]*';
  for (const m of shared.matchAll(new RegExp(`\\bfunction\\s+(${ident})\\s*\\(([^)]*)\\)`, 'g'))) {
    out.set(m[1], { label: m[1], type: 'function', detail: `(${m[2].trim()})`, info: from });
  }
  for (const m of shared.matchAll(new RegExp(`\\b(?:const|let|var)\\s+(${ident})\\s*=\\s*(?:async\\s*)?(?:function\\b[^(]*)?(\\(([^)]*)\\)\\s*(?:=>|\\{)|${ident}\\s*=>)?`, 'g'))) {
    if (out.has(m[1]) && !names.includes(m[1])) continue;
    out.set(m[1], m[2] ? { label: m[1], type: 'function', detail: `(${(m[3] ?? m[2].replace(/\s*=>$/, '')).trim()})`, info: from } : { label: m[1], type: 'variable', info: from });
  }
  return [...out.values()];
}
