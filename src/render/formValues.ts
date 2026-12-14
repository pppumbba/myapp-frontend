import type { DataRow } from '../lib/dataApi';
import type { MetaParam } from '../lib/metaApi';
import { fillTokens } from '../lib/sessionApi';
import { isFileParam } from '../lib/contentApi';
import { filesOf } from './FileField';

/** A form's or a line's values as its inputs hold them. */
export type Values = Record<string, string | boolean>;

const isTrue = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true';

/** A database value as an input expects it: dates as "YYYY-MM-DD", datetimes as "YYYY-MM-DDTHH:mm", times as "HH:mm". */
function inputValue(f: MetaParam, raw: unknown): string {
  if (f.data_type === 'date') return String(raw).slice(0, 10);
  if (f.data_type === 'datetime') return String(raw).replace(' ', 'T').slice(0, 16);
  if (f.data_type === 'time') return String(raw).slice(0, 5);
  return String(raw);
}

/**
 * The values fields start with: the record's, else the defaults given, else each param's
 * default_value with its {placeholders} filled (e.g. {today}, {sessionemployeeid}).
 */
export function startValues(fields: MetaParam[], record: DataRow | null, defaults?: DataRow): Values {
  const values: Values = {};
  for (const f of fields) {
    const raw = record ? record[f.field_path] : (defaults?.[f.field_path] ?? (f.default_value == null ? null : fillTokens(f.default_value)));
    if (f.data_type === 'boolean') values[f.field_path] = isTrue(raw);
    // A file field keeps its files as JSON; a new record starts without any.
    else if (isFileParam(f) || f.data_type === 'document') values[f.field_path] = record && filesOf(raw).length ? JSON.stringify(raw) : '';
    else if (raw === null || raw === undefined) values[f.field_path] = '';
    else values[f.field_path] = inputValue(f, raw);
  }
  return values;
}

/** Form values -> what the API expects: numbers as numbers, blanks as null. */
export function toPayload(fields: MetaParam[], values: Values): DataRow {
  const out: DataRow = {};
  for (const f of fields) {
    const v = values[f.field_path];
    // A document field's PDF is made by the server when the record saves.
    if (f.data_type === 'document' || f.data_type === 'button') continue;
    if (isFileParam(f)) {
      const files = filesOf(v).map((x) => ({ id: x.id, description: x.description ?? null }));
      out[f.field_path] = f.data_type === 'multifile' ? files : (files[0] ?? null);
    } else if (typeof v === 'boolean') out[f.field_path] = v;
    else if (v === '' || v === undefined) out[f.field_path] = null;
    else if (f.data_type === 'integer') out[f.field_path] = parseInt(v, 10);
    else if (f.data_type === 'decimal') out[f.field_path] = Number(v);
    else if (f.data_type === 'datetime') out[f.field_path] = `${v.replace('T', ' ')}:00`.slice(0, 19);
    else out[f.field_path] = v;
  }
  return out;
}
