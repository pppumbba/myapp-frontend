/** How tall a datagrid's table rows are (json_config.row_height); md when unset. */
export type RowHeight = 'sm' | 'md' | 'lg';

export const ROW_HEIGHT_LABELS: Record<RowHeight, string> = { sm: 'Small', md: 'Medium', lg: 'Large' };

/** The default, saved as no value. */
export const DEFAULT_ROW_HEIGHT: RowHeight = 'md';

/** Classes for a row: its height and its cells' padding (beats the cells' own py-4); lg is the table's own 72px. */
export const ROW_HEIGHTS: Record<RowHeight, string> = {
  sm: 'h-10 [&>td]:py-1.5',
  md: 'h-14 [&>td]:py-3',
  lg: '',
};

export function rowHeightOf(config: Record<string, unknown> | null | undefined): RowHeight {
  const v = config?.row_height;
  return v === 'sm' || v === 'md' || v === 'lg' ? v : DEFAULT_ROW_HEIGHT;
}
