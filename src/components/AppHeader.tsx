import type { ReactNode } from 'react';
import { SearchLg, Settings01 } from '@untitledui/icons';
import { Button as AriaButton, Link as AriaLink } from 'react-aria-components';
import { Tooltip } from '@/components/base/tooltip/tooltip';
import { cx } from '@/utils/cx';
import { commandKeyHint } from './CommandPalette';
import { useOpenCommandPalette } from './commandPaletteContext';
import { NotificationsMenu } from './NotificationsMenu';
import { UserMenu } from './UserMenu';
import { useProfileHref } from '../render/appContext';
import { t } from '@/i18n';

const iconButton =
  'flex size-10 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2';

const pill = 'flex items-center rounded-full bg-primary shadow-xs ring-1 ring-secondary';

/**
 * The header menu style's bar across the top (lg and up), as three pills: the app's logo and
 * name; a search over the app's screens (an icon that opens the command palette, Ctrl/⌘ K),
 * notifications and settings; and the signed-in user. The menu itself is the icon rail beside
 * the screen (AppSidebar).
 */
export function AppHeader({ logo, signedIn }: { logo: ReactNode; signedIn: boolean }) {
  const profileHref = useProfileHref();
  return (
    <header className="sticky top-0 z-30 hidden pt-3 backdrop-blur-sm lg:block">
      <div className="flex h-16 items-center gap-3 px-3">
        {/* The pills blur in one after another (.blur-in, --i in index.css). */}
        <div className={cx(pill, 'blur-in max-w-80 min-w-0 py-1.5 pr-5 pl-1.5 *:min-w-0')}>{logo}</div>
        <div className="flex-1" />
        <div className={cx(pill, 'blur-in gap-0.5 p-1 [&_a]:rounded-full [&_button]:rounded-full')} style={{ '--i': 1 } as React.CSSProperties}>
          <ScreenSearch />
          {signedIn && (
            <>
              <NotificationsMenu collapsed below />
              <Tooltip title={t('Settings')} placement="bottom">
                <AriaLink href={profileHref} aria-label={t('Settings')} className={iconButton}>
                  <Settings01 className="size-5" />
                </AriaLink>
              </Tooltip>
            </>
          )}
        </div>
        {signedIn && <div className={cx(pill, 'blur-in w-60 p-0.5 pr-1 *:rounded-full')} style={{ '--i': 2 } as React.CSSProperties}><UserMenu below /></div>}
      </div>
    </header>
  );
}

/** The search icon: opens the command palette (AppPalette), with this app's screens first. */
function ScreenSearch() {
  const openPalette = useOpenCommandPalette();
  return (
    <Tooltip title={`${t('Search screens')} (${commandKeyHint()})`} placement="bottom">
      <AriaButton aria-label={t('Search screens')} aria-haspopup="dialog" onPress={openPalette} className={iconButton}>
        <SearchLg className="size-5" />
      </AriaButton>
    </Tooltip>
  );
}
