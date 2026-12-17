import type { ReactNode } from 'react';
import { SearchLg } from '@untitledui/icons';
import { Link } from 'react-router-dom';
import { cx } from '@/utils/cx';
import { Logo, LogoMark } from './AppShell';
import { commandKeyHint } from './CommandPalette';
import { useOpenCommandPalette } from './commandPaletteContext';
import { Messenger } from './messenger/Messenger';
import { NotificationsMenu } from './NotificationsMenu';
import { UserMenu } from './UserMenu';
import { t } from '@/i18n';

/** Home and Apps: no sidebar, the top bar over the page, and the chat box. */
export function HomeLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <HomeHeader />
      <main className="mx-auto max-w-7xl min-w-0 px-4 py-5 sm:px-6 lg:py-6">
        <div className="page-enter">{children}</div>
      </main>
      <Messenger />
    </div>
  );
}

// No lines: the same soft shadow (light glow in dark mode) as the dashboard's date-range pill.
const pill = 'flex items-center rounded-full bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]';

/**
 * The home page's bar across the top, in place of the sidebar: the logo on the left, a search
 * over the apps in the middle (Ctrl/⌘ K), notifications and the signed-in user on the right.
 */
export function HomeHeader() {
  return (
    <header className="sticky top-0 z-30 px-4 pt-3 backdrop-blur-sm sm:px-6">
      {/* The pills blur in one after another (.blur-in, --i in index.css). */}
      <div className="grid h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 lg:grid-cols-[1fr_minmax(0,34rem)_1fr]">
        {/* The logo leads home. */}
        <Link to="/" aria-label={t('Home')} className="blur-in min-w-0 justify-self-start rounded-md outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2">
          <span className="sm:hidden">
            <LogoMark />
          </span>
          <span className="hidden sm:inline-flex">
            <Logo />
          </span>
        </Link>
        <div className="blur-in" style={{ '--i': 1 } as React.CSSProperties}>
          <AppSearch />
        </div>
        <div className="blur-in flex items-center justify-end gap-2" style={{ '--i': 2 } as React.CSSProperties}>
          <div className={cx(pill, 'p-1 [&_button]:rounded-full')}>
            <NotificationsMenu collapsed below />
          </div>
          <div className={cx(pill, 'p-0.5 *:rounded-full sm:hidden')}>
            <UserMenu collapsed below />
          </div>
          <div className={cx(pill, 'hidden w-60 p-0.5 pr-1 *:rounded-full sm:flex')}>
            <UserMenu below />
          </div>
        </div>
      </div>
    </header>
  );
}

/** The search pill: opens the command palette (AppPalette), which finds apps and their screens. */
function AppSearch() {
  const openPalette = useOpenCommandPalette();
  return (
    <button
      type="button"
      aria-label={t('Search apps')}
      aria-haspopup="dialog"
      onClick={openPalette}
      className={cx(pill, 'h-11 w-full gap-2 px-4 text-left outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2')}
    >
      <SearchLg className="size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-sm text-placeholder">{t('Search apps')}</span>
      <kbd className="pointer-events-none hidden shrink-0 rounded px-1 py-px text-xs font-medium text-quaternary ring-1 ring-secondary select-none ring-inset sm:block" aria-hidden="true">
        {commandKeyHint()}
      </kbd>
    </button>
  );
}
