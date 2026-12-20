import { Link, useNavigate } from 'react-router-dom';
import { Edit01 } from '@untitledui/icons';
import type { Meta } from '../lib/metaApi';
import { appHref, appLinkOf } from '../lib/appLink';
import { libraryApi } from '../lib/libraryApi';
import { ButtonUtility } from '@/components/base/buttons/button-utility';
import { AppImage } from './AppArt';
import { t } from '@/i18n';

/** An app opening its own page (json_config.path) never passes /app/..., so its tile counts the opening. */
function countLinkApp(app: Meta) {
  if (appLinkOf(app)) libraryApi.opened(app.id).catch(() => undefined);
}

/**
 * One of the apps the user opens most, small: its icon and name in one row, the whole chip a link.
 */
export function AppChip({ app }: { app: Meta }) {
  const name = app.label_name || app.name;
  return (
    <Link
      to={appHref(app)}
      onClick={() => countLinkApp(app)}
      className="group flex min-w-0 items-center gap-3 rounded-xl bg-primary p-2.5 shadow-md outline-none transition-[scale,box-shadow] duration-500 ease-out hover:scale-[1.02] hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] dark:hover:shadow-[0_12px_32px_-8px_rgb(255_255_255/0.14)] motion-reduce:transition-none motion-reduce:hover:scale-100"
    >
      <AppImage app={app} variant="icon" className="size-10 shrink-0 rounded-lg" />
      <span className="truncate text-sm font-semibold text-primary">{name}</span>
    </Link>
  );
}

/** A chip while Frequently used loads: the same size, its icon and name as pulsing bones. */
export function AppChipSkeleton() {
  return (
    <div aria-hidden="true" className="flex items-center gap-3 rounded-xl bg-primary p-2.5 shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]">
      <div className="size-10 shrink-0 animate-pulse rounded-lg bg-tertiary motion-reduce:animate-none" />
      <div className="h-3.5 w-2/3 animate-pulse rounded-md bg-tertiary motion-reduce:animate-none" />
    </div>
  );
}

/**
 * An app tile while apps load: the same card, its cover, name and description as pulsing bones,
 * so the real tiles take their places without the page shifting.
 */
export function AppTileSkeleton() {
  return (
    <div aria-hidden="true" className="rounded-2xl bg-primary p-2 shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]">
      <div className="animate-pulse motion-reduce:animate-none">
        <div className="aspect-[2/1] w-full rounded-xl bg-tertiary" />
        <div className="px-2 pt-3 pb-2">
          {/* The name's and description's line heights (text-md, text-sm), so the tile is as tall as a real one. */}
          <div className="flex h-6 items-center">
            <div className="h-4 w-2/3 rounded-md bg-tertiary" />
          </div>
          <div className="mt-0.5 flex h-5 items-center">
            <div className="h-3 w-1/2 rounded-md bg-tertiary" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * One app as a card with its cover as a card inside it, its name and description under the
 * cover. The whole card opens the app (the name is the link, stretched over the card);
 * showEdit adds Edit in the builder in the corner.
 */
export function AppTile({ app, showEdit = false }: { app: Meta; showEdit?: boolean }) {
  const navigate = useNavigate();
  const name = app.label_name || app.name;
  const items = app.params_count ?? 0;
  const about = app.description || appLinkOf(app) || (items === 1 ? t('1 menu item') : t('{count} menu items', { count: items }));

  return (
    // No lines: a soft shadow (a white glow in dark mode). On hover or keyboard focus it grows a little and lifts.
    <div className="group relative rounded-2xl bg-primary p-2 shadow-md transition-[scale,box-shadow] duration-500 ease-out focus-within:scale-[1.02] focus-within:shadow-xl hover:scale-[1.02] hover:shadow-xl dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] dark:focus-within:shadow-[0_12px_32px_-8px_rgb(255_255_255/0.14)] dark:hover:shadow-[0_12px_32px_-8px_rgb(255_255_255/0.14)] motion-reduce:transition-none motion-reduce:focus-within:scale-100 motion-reduce:hover:scale-100">
      {/* The cover: a card of its own inside the card. */}
      <AppImage app={app} variant="cover" seed={`app-${app.id}`} className="aspect-[2/1] w-full rounded-xl" />
      <div className="px-2 pt-3 pb-2">
        <Link to={appHref(app)} onClick={() => countLinkApp(app)} className="block truncate text-md font-semibold text-primary outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus-ring">
          {name}
        </Link>
        <p className="mt-0.5 line-clamp-1 text-sm text-tertiary">{about}</p>
      </div>
      {showEdit && (
        // Above the stretched link, so it keeps its own action.
        <ButtonUtility
          size="xs"
          color="secondary"
          icon={Edit01}
          tooltip={t('Edit {name} in the builder', { name })}
          aria-label={t('Edit {name} in the builder', { name })}
          onPress={() => navigate(`/metas/${app.id}`)}
          className="absolute top-4 right-4 z-10"
        />
      )}
    </div>
  );
}
