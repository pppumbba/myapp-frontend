import { useMemo, type FC, type ReactNode } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Circle, LogIn01 } from '@untitledui/icons';
import * as Menu from '../components/animated-icons/menu';
import type { MetaParam } from '../lib/metaApi';
import { AppSidebar, menuSideOf, menuStyleOf } from '../components/AppSidebar';
import { useMenuStyles } from '../lib/menuStyle';
import { appImageUrl } from '../lib/appImageApi';
import { LogoMark } from '../components/AppShell';
import { AppImage } from '../components/AppArt';
import type { NavItemType } from '@/components/application/app-navigation/config';
import { DrilldownHost } from './DrilldownHost';
import { MetaView } from './MetaView';
import { useScreens } from '../lib/screenApi';
import { AppFrameContext, AppMetaContext } from './appContext';
import { useOpenMetas } from '../components/commandPaletteContext';
import { presetOf, title, useMetaDef, type MetaDef } from './definitions';
import { useAuth } from '../auth/AuthContext';
import { useAppTheme } from '../components/ThemeProvider';
import { t } from '@/i18n';
import { EmptyArt } from '../components/EmptyArt';
import { appLinkOf, runPath } from '../lib/appLink';

// icon_cls on a menu item picks one of these: lucide-animated icons, which play once when their row is clicked.
// Exported for the studio's icon picker.
export const MENU_ICONS: Record<string, FC<{ className?: string }>> = {
  cart: Menu.CartIcon,
  plus: Menu.PlusIcon,
  file: Menu.FileTextIcon,
  receipt: Menu.ReceiptIcon,
  database: Menu.DatabaseIcon,
  folder: Menu.FolderOpenIcon,
  grid: Menu.LayoutGridIcon,
  home: Menu.HomeIcon,
  package: Menu.BoxIcon,
  chart: Menu.ChartColumnIcon,
  calendar: Menu.CalendarDaysIcon,
  users: Menu.UsersIcon,
  truck: Menu.TruckIcon,
  search: Menu.SearchIcon,
  settings: Menu.SettingsIcon,
  tool: Menu.WrenchIcon,
  trash: Menu.DeleteIcon,
  zap: Menu.ZapIcon,
  star: Menu.SparklesIcon,
  clock: Menu.ClockIcon,
  share: Menu.SendIcon,
  globe: Menu.EarthIcon,
  link: Menu.LinkIcon,
  mail: Menu.MailCheckIcon,
  shield: Menu.ShieldCheckIcon,
  briefcase: Menu.BriefcaseIcon,
  boxes: Menu.BoxesIcon,
  archive: Menu.ArchiveIcon,
  bookmark: Menu.BookmarkIcon,
  book: Menu.BookIcon,
  clipboard: Menu.ClipboardCheckIcon,
  done: Menu.CircleCheckIcon,
  money: Menu.DollarIcon,
  wallet: Menu.WalletIcon,
  card: Menu.CreditCardIcon,
  coins: Menu.CoinsIcon,
  handshake: Menu.HandshakeIcon,
  pie: Menu.ChartPieIcon,
  trending: Menu.TrendingUpIcon,
  gauge: Menu.GaugeIcon,
  activity: Menu.ActivityIcon,
  user: Menu.UserIcon,
  user_plus: Menu.UserPlusIcon,
  id_card: Menu.IdCardIcon,
  message: Menu.MessageIcon,
  phone: Menu.PhoneIcon,
  map: Menu.MapPinIcon,
  route: Menu.RouteIcon,
  car: Menu.CarIcon,
  plane: Menu.AirplaneIcon,
  ship: Menu.ShipIcon,
  school: Menu.GraduationCapIcon,
  health: Menu.StethoscopeIcon,
  heart: Menu.HeartIcon,
  coffee: Menu.CoffeeIcon,
  food: Menu.CookingPotIcon,
  ticket: Menu.TicketIcon,
  party: Menu.PartyIcon,
  lock: Menu.LockIcon,
  key: Menu.KeyIcon,
  fingerprint: Menu.FingerprintIcon,
  layers: Menu.LayersIcon,
  workflow: Menu.WorkflowIcon,
  kanban: Menu.KanbanIcon,
  download: Menu.DownloadIcon,
  upload: Menu.UploadIcon,
  refresh: Menu.RefreshIcon,
  history: Menu.HistoryIcon,
  timer: Menu.TimerIcon,
  alarm: Menu.AlarmIcon,
  calendar_check: Menu.CalendarCheckIcon,
  bell: Menu.BellMenuIcon,
  bot: Menu.BotIcon,
  terminal: Menu.TerminalIcon,
  cloud: Menu.CloudIcon,
  wifi: Menu.WifiIcon,
  gallery: Menu.GalleryIcon,
  stamp: Menu.StampIcon,
  legal: Menu.GavelIcon,
  construction: Menu.ConstructionIcon,
  lab: Menu.FlaskIcon,
  leaf: Menu.LeafIcon,
  rocket: Menu.RocketIcon,
  compass: Menu.CompassIcon,
  languages: Menu.LanguagesIcon,
  sliders: Menu.SlidersIcon,
};

export const menuLabel = (p: MetaParam) => p.label_name || p.param_name;

/**
 * Each screen's part of its address, /app/{app}/{part}: the menu item's field_path (e.g.
 * asset_register). Taken from the whole menu, not what this person may see, so a link is the same
 * for everyone. An item whose field_path is blank, all digits or used by an earlier item goes by its
 * param id instead (/app/{app}/2047), which is also how an id-only link finds it.
 */
export function screenParts(params: MetaParam[]): Map<number, string> {
  const parts = new Map<number, string>();
  const taken = new Set<string>();
  for (const p of screens(params)) {
    const name = p.field_path?.trim();
    const own = !!name && !/^\d+$/.test(name) && !taken.has(name);
    if (own) taken.add(name);
    parts.set(p.id, own ? name : String(p.id));
  }
  return parts;
}

/** The address of a screen in an app at /app/{code}: /app/{code}/{part}. */
export const screenPath = (app: MetaDef['meta'], part: string) => `${runPath(app)}/${encodeURIComponent(part)}`;

/** Menu items that open something, in menu order, for picking the first screen. */
export function screens(items: MetaParam[]): MetaParam[] {
  return items.flatMap((p) => (p.is_show ? [...(p.ref_meta_id ? [p] : []), ...screens(p.children ?? [])] : []));
}

/**
 * The menu as this user may see it: items whose screen they may not view lose their link,
 * and groups left with nothing to open drop out.
 */
export function allowedMenu(items: MetaParam[], canView: (metaId: number) => boolean): MetaParam[] {
  return items.flatMap((p) => {
    const children = allowedMenu(p.children ?? [], canView);
    const opens = !!p.ref_meta_id && canView(p.ref_meta_id);
    return opens || children.length ? [{ ...p, ref_meta_id: opens ? p.ref_meta_id : null, children }] : [];
  });
}

/** The menu items leading to the one with this id, itself included. */
export function trail(items: MetaParam[], id: number): MetaParam[] | null {
  for (const p of items) {
    if (p.id === id) return [p];
    const below = trail(p.children ?? [], id);
    if (below) return [p, ...below];
  }
  return null;
}

/**
 * An app meta: its params are the menu. Items with ref_meta_id open that screen; items
 * without one but with children are collapsible groups. The open screen is in the address:
 * /app/{app}/{screen} (see screenParts); an old ?screen={param id} link moves there. On a portal
 * (paths false) it stays in ?screen=.
 * home is where its logo leads: the builder's start page, or on a portal the portal itself.
 *
 * Items that open a screen meta (a built-in page) link to the page's own address. Such a page
 * shows inside the app as children, with activePath naming its screen (see ScreenApp).
 */
export function AppView({ def, home = '/', children, activePath, paths: screenPaths = true }: { def: MetaDef; home?: string; children?: ReactNode; activePath?: string; paths?: boolean }) {
  const { user, can } = useAuth();
  useAppTheme(def.meta.id);
  const [search] = useSearchParams();
  const { screen: openPart } = useParams();
  const parts = useMemo(() => screenParts(def.params), [def.params]);
  const screenList = useScreens();
  const menuStyles = useMenuStyles();
  // A picked menu style that is gone or turned off falls back to the built-in style.
  const customStyle = menuStyles?.find((s) => s.id === Number(def.meta.json_config?.menu_style_meta_id)) ?? null;
  const customMenu = customStyle?.menu ?? null;
  const menu = useMemo(() => allowedMenu(def.params, (id) => can(id, 'view')), [def.params, can]);
  const all = screens(menu);
  const paths = useMemo(() => new Map((screenList ?? []).map((s) => [s.id, s.path])), [screenList]);
  const pathOf = (p: MetaParam) => (p.ref_meta_id ? paths.get(p.ref_meta_id) : undefined);
  // Inside a built-in page, the other items lead back to the app's own address.
  const hrefOf = (p: MetaParam) => pathOf(p) ?? (screenPaths ? screenPath(def.meta, parts.get(p.id) ?? String(p.id)) : screenUrl(p));
  // An old link: ?screen={param id}.
  const oldScreen = screenPaths && !children ? search.get('screen') : null;
  const current = children
    ? all.find((p) => activePath !== undefined && pathOf(p) === activePath)
    : screenPaths
      ? (all.find((p) => openPart !== undefined && (parts.get(p.id) === openPart || String(p.id) === openPart)) ??
        all.find((p) => String(p.id) === oldScreen) ??
        all[0])
      : (all.find((p) => String(p.id) === search.get('screen')) ?? all[0]);
  // The address names the screen by its part: an old ?screen= link or a bare param id moves there,
  // keeping the rest of the query (e.g. ?record=).
  const movedTo = (() => {
    if (!current || children || !screenPaths || pathOf(current)) return null;
    const part = parts.get(current.id);
    if (!(oldScreen || (openPart !== undefined && openPart !== part && openPart === String(current.id)))) return null;
    const rest = new URLSearchParams(search);
    rest.delete('screen');
    const query = rest.toString();
    return hrefOf(current) + (query ? `?${query}` : '');
  })();
  const currentPath = current ? pathOf(current) : undefined;
  // The command palette offers to edit the open screen, then the app itself.
  useOpenMetas([...(current?.ref_meta_id ? [{ id: current.ref_meta_id, label: menuLabel(current) }] : []), { id: def.meta.id, label: title(def.meta), app: true }]);
  const menuStyle = menuStyleOf(def.meta.json_config?.menu_style);
  // The header style names the screen (its menu label and description) rather than the path to it,
  // except dashboards and forms, which draw their own title.
  const { def: screenDef } = useMetaDef(menuStyle === 'header' && !children ? current?.ref_meta_id : null);
  const selfTitled = ['dashboard', 'form'].includes(screenDef?.meta.type?.code ?? '');
  const heading = menuStyle === 'header' && current && (!current.ref_meta_id || screenDef) && !selfTitled ? { title: menuLabel(current), description: screenDef?.meta.description } : undefined;
  // The app's brand: its uploaded picture, round in the header's pill. With none (or its icon
  // switched off), the Wand mark, in its own indigo whatever the app's theme; the header's pill
  // holds it small, white in a brand circle.
  const mark =
    def.meta.image_path && def.meta.json_config?.show_icon !== false ? (
      <AppImage app={def.meta} variant="icon" className={menuStyle === 'header' ? 'size-9 shrink-0 rounded-full' : 'size-8 shrink-0 rounded-lg ring-1 ring-black/5'} />
    ) : menuStyle === 'header' ? (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-solid">
        <LogoMark size={16} className="translate-x-px translate-y-px text-white" />
      </span>
    ) : (
      <LogoMark size={32} />
    );

  // The app's logo is the way home.
  const homeLink = 'rounded-lg outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2';

  return (
    <AppFrameContext.Provider value={def.meta.id}>
      <AppSidebar
        label={t('{name} menu', { name: title(def.meta) })}
        menuStyle={menuStyle}
        menuSide={menuSideOf(def.meta.json_config?.menu_side)}
        customMenu={customMenu}
        // The background picture comes with the menu style.
        background={customStyle ? appImageUrl(customStyle, 'background') : null}
        logo={
          <Link to={home} aria-label={t("Home")} className={`flex items-center gap-2.5 ${homeLink}`}>
            {mark}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-primary">{title(def.meta)}</p>
              {def.meta.description && <p className="truncate text-xs text-tertiary">{def.meta.description}</p>}
            </div>
          </Link>
        }
        logoMark={
          <Link to={home} aria-label={t("Home")} className={homeLink}>
            {mark}
          </Link>
        }
        items={navItems(menu, hrefOf)}
        // Phones: the menu as a tab bar along the bottom.
        phoneTabs
        activeUrl={current ? hrefOf(current) : undefined}
      >
        {children ? (
          children
        ) : movedTo ? (
          <Navigate to={movedTo} replace />
        ) : current?.ref_meta_id && !screenList ? (
          <div className="h-64" aria-busy="true" />
        ) : currentPath ? (
          <Navigate to={currentPath} replace />
        ) : current?.ref_meta_id ? (
          <>
            <AppMetaContext.Provider value={def.meta.id}>
              {/* Each screen draws its own title, so the page's breadcrumb only says where you are. */}
              <DrilldownHost
                key={current.id}
                trail={menuStyle === 'header' ? undefined : [title(def.meta), ...(trail(menu, current.id) ?? [current]).map(menuLabel)]}
                heading={heading}
              >
                <MetaView key={current.id} metaId={current.ref_meta_id} preset={presetOf(current, user)} fill />
              </DrilldownHost>
            </AppMetaContext.Provider>
          </>
        ) : (
          <div className="rounded-xl bg-primary px-6 py-14 text-center shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]">
            <EmptyArt kind="sidebar" className="mb-4" />
            <p className="text-md font-semibold text-primary">{t("This app has no screens yet")}</p>
            <p className="mt-1 text-sm text-tertiary">{t("Add menu items that refer to a grid, form or tab set.")}</p>
          </div>
        )}
      </AppSidebar>
    </AppFrameContext.Provider>
  );
}

const screenUrl = (p: MetaParam) => `?screen=${p.id}`;

/**
 * The menu params as Untitled UI nav items. An item with children becomes a collapsible
 * group listing every screen beneath it (deeper levels are flattened into the group).
 */
function navItems(items: MetaParam[], hrefOf: (p: MetaParam) => string): NavItemType[] {
  return items
    .filter((p) => p.is_show)
    .flatMap((p): NavItemType[] => {
      const icon = (p.icon_cls && MENU_ICONS[p.icon_cls]) || Circle;
      const children = screens(p.children ?? []);
      if (children.length) {
        const inside = p.ref_meta_id ? [p, ...children] : children;
        return [{ label: menuLabel(p), icon, items: inside.map((c) => ({ label: menuLabel(c), href: hrefOf(c) })) }];
      }
      return p.ref_meta_id ? [{ label: menuLabel(p), icon, href: hrefOf(p) }] : [];
    });
}

/**
 * Loads a meta and shows it full-screen: apps with their own menu, anything else in a simple
 * frame. On a portal (a public meta opened by anyone, see PortalPage) there is no way back to the builder.
 * frame, when given, draws a meta that isn't an app instead of the simple frame (RunPage: inside Meta studio).
 */
export function RunMeta({ metaId, portal = false, frame }: { metaId: number; portal?: boolean; frame?: (def: MetaDef) => ReactNode }) {
  const { def, error } = useMetaDef(metaId);
  const { user } = useAuth();
  // Run on its own (not an app, which says so itself): the palette offers to edit it.
  useOpenMetas(def && def.meta.type?.code !== 'app' ? [{ id: metaId, label: title(def.meta) }] : []);

  if (def?.meta.type?.code === 'app' && !portal && appLinkOf(def.meta)) return <Navigate to={appLinkOf(def.meta)!} replace />;
  if (def?.meta.type?.code === 'app') return <AppView def={def} home={portal ? `/portal/${metaId}` : '/'} paths={!portal} />;
  // A built-in page lives at its own address.
  if (def?.meta.type?.code === 'screen' && typeof def.meta.json_config?.path === 'string') return <Navigate to={def.meta.json_config.path} replace />;
  // A project opens in the project manager.
  if (def?.meta.type?.code === 'project' && !portal) return <Navigate to={`/projects/${metaId}`} replace />;
  // Until it's known whether this is an app (own layout) or not (the frame below), show nothing:
  // no builder bar flashing before an app opens.
  if (!def && !error) return <div className="min-h-screen" aria-busy="true" />;
  if (frame && def) return frame(def);

  return (
    <div className="min-h-screen">
      <header className="border-b border-secondary bg-primary px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <p className="truncate text-md font-semibold text-primary">{def ? title(def.meta) : error ? t("Not available") : t("Loading…")}</p>
          {!portal ? (
            <Link to={`/metas/${metaId}`} className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-tertiary hover:text-tertiary_hover">
              <ArrowLeft className="size-4 text-fg-quaternary" />
              {t("Back to builder")}
            </Link>
          ) : (
            !user && (
              <Link to="/login" className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-tertiary hover:text-tertiary_hover">
                <LogIn01 className="size-4 text-fg-quaternary" />
                {t("Log in")}
              </Link>
            )
          )}
        </div>
      </header>
      <main className="px-4 py-8 sm:px-8 lg:py-10">
        <div className="mx-auto max-w-6xl">
          <DrilldownHost>
            <MetaView metaId={metaId} fill />
          </DrilldownHost>
        </div>
      </main>
    </div>
  );
}
