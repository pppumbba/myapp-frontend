import { useSyncExternalStore } from 'react';

/** How dates are written (users.preferences.date_format); auto: the browser's way. */
export const DATE_FORMATS = ['auto', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD.MM.YYYY'] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

/** How times are written (users.preferences.time_format); auto: the browser's way. */
export const TIME_FORMATS = ['auto', '24h', '12h'] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];

/**
 * React Aria orders a date field's segments by locale, so each format is the English locale that
 * writes dates that way (checked in Chrome): the field's month names stay English, the calendar
 * keeps the app's own locale.
 */
const DATE_LOCALES: Record<Exclude<DateFormat, 'auto'>, string> = {
  'YYYY-MM-DD': 'en-CA',
  'DD/MM/YYYY': 'en-GB',
  'MM/DD/YYYY': 'en-US',
  'DD.MM.YYYY': 'en-CH',
};

interface Formats {
  date: DateFormat;
  time: TimeFormat;
}

let current: Formats = { date: 'auto', time: 'auto' };
const listeners = new Set<() => void>();

/** The signed-in person's choices (AuthContext calls this whenever the user changes). */
export function setDateFormats(prefs: { date_format?: string | null; time_format?: string | null } | null | undefined) {
  const next: Formats = {
    date: (DATE_FORMATS as readonly string[]).includes(prefs?.date_format ?? '') ? (prefs!.date_format as DateFormat) : 'auto',
    time: (TIME_FORMATS as readonly string[]).includes(prefs?.time_format ?? '') ? (prefs!.time_format as TimeFormat) : 'auto',
  };
  if (next.date === current.date && next.time === current.time) return;
  current = next;
  listeners.forEach((l) => l());
}

/** The locale that writes dates and times the chosen way; undefined: leave it to the browser. */
export function formatLocale(f: Formats = current): string | undefined {
  if (f.date === 'auto' && f.time === 'auto') return undefined;
  const base = f.date === 'auto' ? navigator.language || 'en-US' : DATE_LOCALES[f.date];
  return f.time === 'auto' ? base : `${base}-u-hc-${f.time === '24h' ? 'h23' : 'h12'}`;
}

/** Whether times have AM/PM, by the choice or else by this locale. */
export function twelveHour(locale?: string, f: Formats = current): boolean {
  if (f.time !== 'auto') return f.time === '12h';
  const cycle = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hourCycle;
  return cycle === 'h12' || cycle === 'h11';
}

/** The current choices; components re-render when they change. */
export function useDateFormats(): Formats {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export const dateFormats = () => current;
