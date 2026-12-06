/** How a tabs meta draws its tabs (json_config.tab_style); underline when unset or unknown. */
export type TabStyle = 'underline' | 'pill' | 'sidebar';

export const TAB_STYLES: { value: TabStyle; label: string; hint: string }[] = [
  { value: 'underline', label: 'Underline', hint: 'A line under the picked tab.' },
  { value: 'pill', label: 'Pill', hint: 'The picked tab in a sliding pill.' },
  { value: 'sidebar', label: 'Sidebar', hint: 'Tabs listed at the side. Phones: underline.' },
];

export function tabStyleOf(value: unknown): TabStyle {
  return TAB_STYLES.some((s) => s.value === value) ? (value as TabStyle) : 'underline';
}
