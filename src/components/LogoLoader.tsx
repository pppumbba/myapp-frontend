import { cx } from '@/utils/cx';
import { t } from '@/i18n';

/**
 * The loading mark: the favicon's three squares rising in from the bottom one by one, then all
 * fading away and starting again (keyframes in styles/base.css). Takes the theme's brand colour.
 */
export function LogoLoader({ size = 40, label = t('Loading…'), className }: { size?: number; label?: string; className?: string }) {
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox="0 0 32 32" className={cx('logo-loader shrink-0 overflow-visible', className)} style={{ fill: 'var(--color-bg-brand-solid, #4f39f6)' }}>
      <rect className="sq-3" width="14" height="14" rx="2" />
      <rect className="sq-2" x="15.5" y="15.5" width="9.5" height="9.5" rx="1.5" fillOpacity="0.55" />
      <rect className="sq-1" x="26.5" y="26.5" width="5.5" height="5.5" rx="1" fillOpacity="0.25" />
    </svg>
  );
}

/** A whole page waiting: the loader in the middle of the screen. */
export function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <LogoLoader />
    </div>
  );
}
