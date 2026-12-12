import { dataApi, type DataRow } from '../lib/dataApi';
import type { MetaParam } from '../lib/metaApi';
import { SUBLINES, type Line } from './DetailLines';
import { lookupFields, lookupRowKey, pickedRow, type DetailNode } from './definitions';
import type { Values } from './formValues';

/** Looked-up records already asked for, by lookup meta, value field and value: each is asked for once. */
export type LookupRowCache = Map<string, Promise<DataRow | null>>;

const isLookup = (p: MetaParam) => !!p.is_select && typeof p.ref_meta_id === 'number' && p.ref_meta_id > 0;

function fetchRow(cache: LookupRowCache, param: MetaParam, value: string): Promise<DataRow | null> {
  const field = lookupFields(param).value;
  const key = `${param.ref_meta_id}|${field}|${value}`;
  let row = cache.get(key);
  if (!row) {
    row = dataApi.list(param.ref_meta_id as number, { scope: { [field]: value }, per_page: 1 }).then(
      (page) => page.data[0] ?? null,
      () => null,
    );
    cache.set(key, row);
  }
  return row;
}

/** One record's (or line's) values with the picked record of each lookup field that has a value but not its record yet. */
async function withRows<T extends Values>(record: T, params: MetaParam[], cache: LookupRowCache): Promise<T> {
  const missing = params.filter((p) => isLookup(p) && record[p.field_path] !== '' && record[p.field_path] != null && !pickedRow(record, p));
  if (!missing.length) return record;
  const rows = await Promise.all(missing.map((p) => fetchRow(cache, p, String(record[p.field_path]))));
  const add: Record<string, string> = {};
  missing.forEach((p, i) => {
    const row = rows[i];
    if (row) add[lookupRowKey(p.field_path)] = JSON.stringify(row);
  });
  return Object.keys(add).length ? { ...record, ...add } : record;
}

async function linesWithRows(lines: Line[], node: DetailNode, cache: LookupRowCache): Promise<Line[]> {
  let changed = false;
  const out = await Promise.all(
    lines.map(async (line) => {
      let next = await withRows(line, node.def.params, cache);
      const subs = line[SUBLINES];
      if (subs && node.children.length) {
        const nextSubs = { ...subs };
        let subChanged = false;
        for (const child of node.children) {
          const sub = subs[child.detail.field_path];
          if (!sub) continue;
          const filled = await linesWithRows(sub, child, cache);
          if (filled !== sub) {
            nextSubs[child.detail.field_path] = filled;
            subChanged = true;
          }
        }
        if (subChanged) next = { ...next, [SUBLINES]: nextSubs };
      }
      if (next !== line) changed = true;
      return next;
    }),
  );
  return changed ? out : lines;
}

/**
 * The form's values and lines with the record each lookup field points at, for a field whose
 * record the form doesn't hold yet (a record opened to edit, a default, a value a script set).
 * A record picked in the field is kept as it is picked, without asking again. changed: false when
 * nothing was missing (or nothing could be found), and then the same objects come back.
 */
export async function withLookupRows(
  params: MetaParam[],
  tree: DetailNode[],
  values: Values,
  lines: Record<string, Line[]>,
  cache: LookupRowCache,
): Promise<{ values: Values; lines: Record<string, Line[]>; changed: boolean }> {
  const nextValues = await withRows(values, params, cache);
  let linesChanged = false;
  const nextLines = { ...lines };
  for (const node of tree) {
    const own = lines[node.detail.field_path];
    if (!own) continue;
    const filled = await linesWithRows(own, node, cache);
    if (filled !== own) {
      nextLines[node.detail.field_path] = filled;
      linesChanged = true;
    }
  }
  return { values: nextValues, lines: linesChanged ? nextLines : lines, changed: nextValues !== values || linesChanged };
}
