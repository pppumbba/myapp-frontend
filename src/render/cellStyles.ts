import { cx } from '@/utils/cx';
import { criteriaPasses } from './criteria';
import { ymd } from './palette';

/*
 * A datagrid's style rules (json_config.styles): each one, when its condition holds for a row,
 * makes one column's cells, or the whole row, bold, italic, underlined or coloured. Conditions are
 * criteria expressions on the row's fields (render/criteria), e.g. "amount > 1000000" or
 * "due_date < today and status_id != 3"; an empty one always holds. Later rules win where they clash.
 */

export const STYLE_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray'] as const;
export type StyleColor = (typeof STYLE_COLORS)[number];

export const STYLE_COLOR_LABELS: Record<StyleColor, string> = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  purple: 'Purple',
  gray: 'Gray',
};

export type StyleRule = {
  /** Criteria on the row's fields; empty: every row. */
  when?: string;
  /** The column it styles; empty: the whole row. */
  field?: string | null;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: StyleColor | null;
  background?: StyleColor | null;
};

// Written out whole so Tailwind finds them. The utility colours follow the theme into dark mode.
const TEXT: Record<StyleColor, string> = {
  red: 'text-utility-red-700',
  orange: 'text-utility-orange-700',
  yellow: 'text-utility-yellow-700',
  green: 'text-utility-green-700',
  blue: 'text-utility-blue-700',
  purple: 'text-utility-purple-700',
  gray: 'text-utility-neutral-700',
};
const BACKGROUND: Record<StyleColor, string> = {
  red: 'bg-utility-red-50',
  orange: 'bg-utility-orange-50',
  yellow: 'bg-utility-yellow-50',
  green: 'bg-utility-green-50',
  blue: 'bg-utility-blue-50',
  purple: 'bg-utility-purple-50',
  gray: 'bg-utility-neutral-50',
};
/** A swatch for pickers: the background with the text colour's dot. */
export const swatchClasses = (color: StyleColor) => cx(BACKGROUND[color], TEXT[color]);

const isColor = (v: unknown): v is StyleColor => STYLE_COLORS.includes(v as StyleColor);

/** The rules kept in a grid's config, dropping anything malformed. */
export function styleRulesOf(config: Record<string, unknown> | null | undefined): StyleRule[] {
  const list = config?.styles;
  if (!Array.isArray(list)) return [];
  return list
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
    .map((r) => ({
      when: typeof r.when === 'string' ? r.when : '',
      field: typeof r.field === 'string' && r.field ? r.field : null,
      bold: r.bold === true,
      italic: r.italic === true,
      underline: r.underline === true,
      color: isColor(r.color) ? r.color : null,
      background: isColor(r.background) ? r.background : null,
    }));
}

/** What a rule does to a cell, as classes. */
export function ruleClasses(rule: StyleRule): string {
  return cx(
    rule.bold && 'font-semibold',
    rule.italic && 'italic',
    rule.underline && 'underline',
    rule.color && TEXT[rule.color],
    // A coloured cell still shows the row as picked.
    rule.background && cx(BACKGROUND[rule.background], 'group-data-[selected]:bg-brand-primary_alt'),
  );
}

/** Why a condition can't be read with these fields (and today), or null when it can. */
export function conditionProblem(when: string, fields: string[]): string | null {
  try {
    criteriaPasses(when, Object.fromEntries([['today', ''], ...fields.map((f) => [f, null])]));
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

/** A row's classes: for every cell (whole-row rules) and per column. */
export type RowStyle = { all: string; byField: Record<string, string> };
const NONE: RowStyle = { all: '', byField: {} };

/**
 * The style of each row under the rules. "today" can be used in conditions (a row's own field of
 * that name wins). A condition that can't be read never holds.
 */
export function rowStyle(rules: StyleRule[], row: Record<string, unknown>): RowStyle {
  if (!rules.length) return NONE;
  const vars = { today: ymd(new Date()), ...row };
  let all = '';
  const byField: Record<string, string> = {};
  for (const rule of rules) {
    let holds = false;
    try {
      holds = criteriaPasses(rule.when, vars);
    } catch {
      holds = false;
    }
    if (!holds) continue;
    const classes = ruleClasses(rule);
    if (!classes) continue;
    if (rule.field) byField[rule.field] = cx(byField[rule.field], classes);
    else all = cx(all, classes);
  }
  return all || Object.keys(byField).length ? { all, byField } : NONE;
}

/** A cell's classes: the row's, then its column's (a column rule beats a whole-row one). */
export const cellStyle = (style: RowStyle, field: string) => (style.byField[field] ? cx(style.all, style.byField[field]) : style.all);
