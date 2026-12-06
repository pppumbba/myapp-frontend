import type { ReactNode } from 'react';
import { I18nProvider } from 'react-aria-components';
import { formatLocale, useDateFormats } from '@/lib/dateFormat';

/**
 * The typed part of a date or time field, written the way the person chose in their profile
 * (lib/dateFormat): React Aria orders segments by locale, so only this part gets that locale.
 */
export function FormatLocale({ children }: { children: ReactNode }) {
  const locale = formatLocale(useDateFormats());
  return locale ? <I18nProvider locale={locale}>{children}</I18nProvider> : <>{children}</>;
}
