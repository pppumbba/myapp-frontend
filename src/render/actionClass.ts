import type { MetaAction } from '../lib/metaApi';

/**
 * A grid button's class (meta_actions.json_config.class): a ready look, with its own hover and
 * pressed colours. Not set: the usual look for its kind (Add primary, Delete red, the rest plain).
 */
export const ACTION_CLASSES = [
  { value: 'primary', label: 'Primary' },
  { value: 'secondary', label: 'Secondary' },
  { value: 'success', label: 'Success' },
  { value: 'info', label: 'Info' },
  { value: 'warning', label: 'Warning' },
  { value: 'danger', label: 'Danger' },
  { value: 'dark', label: 'Dark' },
] as const;

export type ActionClass = (typeof ACTION_CLASSES)[number]['value'];

/**
 * Outlined: white with a border and text in the class's colour; hover and pressed tint it.
 * Written out in full so Tailwind finds every class.
 */
const OUTLINED: Record<ActionClass, string> = {
  primary:
    'bg-white text-brand-700 ring-brand-600 hover:bg-brand-50 hover:text-brand-800 active:bg-brand-100 data-loading:bg-brand-50 *:data-icon:text-brand-600 hover:*:data-icon:text-brand-700 dark:bg-primary dark:text-brand-300 dark:ring-brand-400 dark:hover:bg-brand-950 dark:hover:text-brand-200 dark:*:data-icon:text-brand-300',
  secondary:
    'bg-white text-gray-700 ring-gray-300 hover:bg-gray-50 hover:text-gray-800 active:bg-gray-100 data-loading:bg-gray-50 *:data-icon:text-gray-500 hover:*:data-icon:text-gray-600 dark:bg-primary dark:text-gray-300 dark:ring-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200 dark:*:data-icon:text-gray-400',
  success:
    'bg-white text-green-700 ring-green-600 hover:bg-green-50 hover:text-green-800 active:bg-green-100 data-loading:bg-green-50 *:data-icon:text-green-600 hover:*:data-icon:text-green-700 dark:bg-primary dark:text-green-400 dark:ring-green-500 dark:hover:bg-green-950 dark:hover:text-green-300 dark:*:data-icon:text-green-400',
  info:
    'bg-white text-blue-700 ring-blue-600 hover:bg-blue-50 hover:text-blue-800 active:bg-blue-100 data-loading:bg-blue-50 *:data-icon:text-blue-600 hover:*:data-icon:text-blue-700 dark:bg-primary dark:text-blue-400 dark:ring-blue-500 dark:hover:bg-blue-950 dark:hover:text-blue-300 dark:*:data-icon:text-blue-400',
  warning:
    'bg-white text-amber-700 ring-amber-500 hover:bg-amber-50 hover:text-amber-800 active:bg-amber-100 data-loading:bg-amber-50 *:data-icon:text-amber-600 hover:*:data-icon:text-amber-700 dark:bg-primary dark:text-amber-400 dark:ring-amber-500 dark:hover:bg-amber-950 dark:hover:text-amber-300 dark:*:data-icon:text-amber-400',
  danger:
    'bg-white text-red-700 ring-red-600 hover:bg-red-50 hover:text-red-800 active:bg-red-100 data-loading:bg-red-50 *:data-icon:text-red-600 hover:*:data-icon:text-red-700 dark:bg-primary dark:text-red-400 dark:ring-red-500 dark:hover:bg-red-950 dark:hover:text-red-300 dark:*:data-icon:text-red-400',
  dark:
    'bg-white text-gray-900 ring-gray-900 hover:bg-gray-100 hover:text-gray-950 active:bg-gray-200 data-loading:bg-gray-100 *:data-icon:text-gray-800 hover:*:data-icon:text-gray-900 dark:bg-primary dark:text-gray-100 dark:ring-gray-300 dark:hover:bg-gray-800 dark:hover:text-white dark:*:data-icon:text-gray-200',
};

export const actionClassOf = (a: MetaAction): ActionClass | null => {
  const c = a.json_config?.class;
  return ACTION_CLASSES.some((k) => k.value === c) ? (c as ActionClass) : null;
};

/** The Button colour and extra classes for a grid button. */
export function actionLook(a: MetaAction): { color: 'primary' | 'secondary' | 'secondary-destructive'; className?: string } {
  const cls = actionClassOf(a);
  if (!cls) return { color: a.action === 'add' ? 'primary' : a.action === 'delete' ? 'secondary-destructive' : 'secondary' };
  return { color: 'secondary', className: OUTLINED[cls] };
}
