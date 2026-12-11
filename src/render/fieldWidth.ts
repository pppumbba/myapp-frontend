/**
 * A form field's width (json_config.width): a quarter, half or the whole of a form's row, or
 * none (auto: what its type needs). Forms lay fields on a four-column grid; a quarter shows as a
 * half on narrow screens. In a form's lines the same width sizes the field's column.
 */
export type FieldWidth = 'quarter' | 'half' | 'full';

export function widthOf(p: { json_config?: unknown }): FieldWidth | null {
  const width = (p.json_config as Record<string, unknown> | null | undefined)?.width;
  return width === 'quarter' || width === 'half' || width === 'full' ? width : null;
}

/** The form grid: four columns from sm up. */
export const FORM_GRID = 'sm:grid-cols-4';
/** Something across a whole form row (a detail, a group heading). */
export const FORM_ROW = 'sm:col-span-4';

/** A field's place in the form grid: its width, else the whole row when its type needs it (wide), else a half. */
export function formSpan(p: { json_config?: unknown }, wide: boolean): string {
  switch (widthOf(p)) {
    case 'quarter':
      return 'sm:col-span-2 md:col-span-1';
    case 'half':
      return 'sm:col-span-2';
    case 'full':
      return FORM_ROW;
    default:
      return wide ? FORM_ROW : 'sm:col-span-2';
  }
}

/**
 * A line column's width in a lines table, or '' to size by its type. Real sizes, not shares of
 * the table: a lines table is often wider than the screen and scrolls, and then the browser
 * squeezes percentage columns to nothing. A min-width also beats the type's own width.
 */
export function lineColumnWidth(p: { json_config?: unknown }): string {
  switch (widthOf(p)) {
    case 'quarter':
      return 'min-w-48';
    case 'half':
      return 'min-w-72';
    case 'full':
      return 'min-w-96';
    default:
      return '';
  }
}
