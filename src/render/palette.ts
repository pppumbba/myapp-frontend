import type { CSSProperties } from 'react';

// json_config.colors on calendar and gantt metas maps a field value to one of these names.
export const palette = {
  blue: { chip: 'bg-utility-blue-50 text-utility-blue-700 ring-utility-blue-200', dot: 'bg-utility-blue-500', track: 'bg-utility-blue-100 ring-utility-blue-300' },
  red: { chip: 'bg-utility-red-50 text-utility-red-700 ring-utility-red-200', dot: 'bg-utility-red-500', track: 'bg-utility-red-100 ring-utility-red-300' },
  purple: { chip: 'bg-utility-purple-50 text-utility-purple-700 ring-utility-purple-200', dot: 'bg-utility-purple-500', track: 'bg-utility-purple-100 ring-utility-purple-300' },
  amber: { chip: 'bg-utility-amber-50 text-utility-amber-700 ring-utility-amber-200', dot: 'bg-utility-amber-500', track: 'bg-utility-amber-100 ring-utility-amber-300' },
  green: { chip: 'bg-utility-green-50 text-utility-green-700 ring-utility-green-200', dot: 'bg-utility-green-500', track: 'bg-utility-green-100 ring-utility-green-300' },
  gray: { chip: 'bg-utility-neutral-50 text-utility-neutral-700 ring-utility-neutral-200', dot: 'bg-utility-neutral-500', track: 'bg-utility-neutral-100 ring-utility-neutral-300' },
};

/** Classes for a swatch; a colour of its own (a hex code) comes as --swatch in style, which the classes mix from. */
export interface Swatch {
  chip: string;
  dot: string;
  track: string;
  style?: CSSProperties;
}

// The same light fill, darker text and ring as the named colours, mixed from --swatch (light and dark themes alike).
const own = {
  chip: 'bg-[color:color-mix(in_srgb,var(--swatch)_14%,var(--color-bg-primary))] text-[color:color-mix(in_oklab,var(--swatch)_70%,var(--color-text-primary))] ring-[color:color-mix(in_srgb,var(--swatch)_45%,transparent)]',
  dot: 'bg-(--swatch)',
  track: 'bg-[color:color-mix(in_srgb,var(--swatch)_28%,var(--color-bg-primary))] ring-[color:color-mix(in_srgb,var(--swatch)_60%,transparent)]',
};

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** A value that is a colour by itself: a palette name ("red") or a hex code ("fe9a00", "#fe9a00"). */
export function directColor(value: unknown): string | null {
  const v = String(value ?? '').trim();
  if (v in palette) return v;
  return HEX.test(v) ? `#${v.replace(/^#/, '').toLowerCase()}` : null;
}

/**
 * A value's swatch: what json_config.colors names for it (a palette name or a hex code), else the
 * value itself when it is a colour (e.g. a CASE … END AS color in the query), else gray.
 */
export function swatchFor(colors: unknown, value: unknown): Swatch {
  const mapped = colors && typeof colors === 'object' ? (colors as Record<string, unknown>)[String(value ?? '')] : undefined;
  const color = directColor(mapped) ?? directColor(value);
  if (!color) return palette.gray;
  if (color in palette) return palette[color as keyof typeof palette];
  return { ...own, style: { '--swatch': color } as CSSProperties };
}

/** Local "YYYY-MM-DD". */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "2026-10-20 09:30:00" -> a local Date, without the browser guessing a time zone. */
export function parseLocal(value: unknown): Date | null {
  if (typeof value !== 'string' || !value) return null;
  const [y, m, d, h = 0, min = 0] = value.split(/[-T :]/).map(Number);
  return y && m && d ? new Date(y, m - 1, d, h, min) : null;
}

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
