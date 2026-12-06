import type { MetaParam } from '../lib/metaApi';

const RELATIVE = /^\s*(now|today)\s*(?:([+-])\s*(\d+)\s*(min|mo|h|d|w|y)?)?\s*$/i;
const FIELD = /^\s*\{\s*([\w.]+)\s*\}\s*$/;

const pad = (n: number) => String(n).padStart(2, '0');

/** A moment in the shape a picker of this type keeps values: "YYYY-MM-DD", "YYYY-MM-DDTHH:mm" or "HH:mm". */
function asValue(at: Date, type: string): string {
  const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  return type === 'date' ? day : type === 'time' ? time : `${day}T${time}`;
}

/** A form value (or fixed limit) reshaped for this type's picker; unreadable gives null. */
function reshape(value: string, type: string): string | null {
  const text = value.trim().replace(' ', 'T');
  if (type === 'time') return /^\d{2}:\d{2}/.test(text) ? text.slice(0, 5) : /T\d{2}:\d{2}/.test(text) ? text.split('T')[1].slice(0, 5) : null;
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return null;
  if (type === 'date') return text.slice(0, 10);
  return text.length >= 16 ? text.slice(0, 16) : `${text.slice(0, 10)}T00:00`;
}

/**
 * One min or max of a date, datetime or time param (meta_params.min_value / max_value), as the
 * picker's value: now/today with an offset ("today+1", "now+2h"), another field ("{starts_at}",
 * read from values) or a fixed value. The server (DateLimit) checks the same on save; this only
 * greys out what can't be picked, on the browser's clock.
 */
export function limitValue(limit: string | null | undefined, type: string, values: Record<string, unknown>): string | null {
  if (!limit || !limit.trim()) return null;
  const field = FIELD.exec(limit);
  if (field) {
    const v = values[field[1]];
    return typeof v === 'string' && v ? reshape(v, type) : null;
  }
  const rel = RELATIVE.exec(limit);
  if (rel) {
    const at = new Date();
    if (rel[1].toLowerCase() === 'today') at.setHours(0, 0, 0, 0);
    if (rel[3]) {
      const n = Number(rel[3]) * (rel[2] === '-' ? -1 : 1);
      const unit = (rel[4] ?? 'd').toLowerCase();
      if (unit === 'min') at.setMinutes(at.getMinutes() + n);
      else if (unit === 'h') at.setHours(at.getHours() + n);
      else if (unit === 'w') at.setDate(at.getDate() + n * 7);
      else if (unit === 'mo') at.setMonth(at.getMonth() + n);
      else if (unit === 'y') at.setFullYear(at.getFullYear() + n);
      else at.setDate(at.getDate() + n);
    }
    return asValue(at, type);
  }
  return reshape(limit, type);
}

/** A date/datetime/time param's min and max for its picker, with the record's (or line's) values. */
export function limitsOf(f: MetaParam, values: Record<string, unknown>): { min?: string; max?: string } {
  if (!['date', 'datetime', 'time'].includes(f.data_type)) return {};
  return { min: limitValue(f.min_value, f.data_type, values) ?? undefined, max: limitValue(f.max_value, f.data_type, values) ?? undefined };
}
