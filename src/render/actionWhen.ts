import type { MetaAction } from '../lib/metaApi';
import { criteriaPasses, type CriteriaVars } from './criteria';

/*
 * A grid button's condition (json_config.when): criteria on the row's fields (render/criteria),
 * e.g. "type_id == 1" or "status == 'draft' and created_by == sessionUserId". For a row that
 * doesn't meet it the button is left out of the row's buttons and menu, greyed out in the
 * toolbar, and opening the row (double-click, Enter) takes the first Edit whose condition holds.
 * A button without one is there for every row. It only steers the screen: roles decide who may.
 */

export const actionWhenOf = (a: Pick<MetaAction, 'json_config'>): string =>
  typeof a.json_config?.when === 'string' ? a.json_config.when.trim() : '';

/**
 * Whether the button is there for this row: always without a row or a condition, and for a button
 * that doesn't work on a row (Add, Import). One whose condition can't be read never is.
 */
export function actionFits(a: Pick<MetaAction, 'json_config' | 'needs_row'>, row: Record<string, unknown> | null | undefined, userVars: CriteriaVars): boolean {
  const when = actionWhenOf(a);
  if (!when || !row || !a.needs_row) return true;
  try {
    return criteriaPasses(when, { ...userVars, ...row });
  } catch {
    return false;
  }
}

/** Help for a button's condition (json_config.when), for the Buttons panel and the studio's button properties. */
export const BUTTON_WHEN_TIP =
  "A condition on the row's fields: the button is there only for rows that meet it, e.g. type_id == 1, status == 'draft', created_by == sessionUserId. With several Edit buttons, opening a row takes the first whose condition holds.";
