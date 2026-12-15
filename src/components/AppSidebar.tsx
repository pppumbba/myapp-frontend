import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeftDouble, ChevronRightDouble, Circle, LogIn01 } from '@untitledui/icons';
import { motion, useReducedMotion } from 'motion/react';
import { Button as AriaButton, Link as AriaLink } from 'react-aria-components';
import { MobileNavigationHeader } from '@/components/application/app-navigation/base-components/mobile-header';
import { NavItemBase } from '@/components/application/app-navigation/base-components/nav-item';
import { NavList } from '@/components/application/app-navigation/base-components/nav-list';
import type { NavItemDividerType, NavItemType } from '@/components/application/app-navigation/config';
import { Dropdown } from '@/components/base/dropdown/dropdown';
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip';
import { cx } from '@/utils/cx';
import { AppHeader } from './AppHeader';
import { NotificationsMenu } from './NotificationsMenu';
import { Messenger } from './messenger/Messenger';
import { UserMenu } from './UserMenu';
import { LiquidGlass, canUseLiquidGlass, liquidFrame, liquidMove } from './LiquidGlass';
import { LensMagnifier } from './LensMagnifier';
import { useAuth } from '../auth/AuthContext';
import { MENU_WIDTH_PX, menuSurface, type MenuSettings } from '../lib/menuStyle';
import { t } from '@/i18n';

const WIDTH = 256;
const RAIL_WIDTH = 64;
/** How long folding the menu takes; menu-motion in index.css uses the same. */
const FOLD_MS = 220;
const COLLAPSED_KEY = 'sidebar_collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Storage can be blocked; the toggle still works for this visit.
  }
}

const TOGGLE_TOP_KEY = 'sidebar_toggle_top';
/** How far the pointer moves before a press on the fold button becomes a drag. */
const DRAG_PX = 4;

function readToggleTop(): number | null {
  try {
    const value = Number(localStorage.getItem(TOGGLE_TOP_KEY));
    return localStorage.getItem(TOGGLE_TOP_KEY) !== null && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** Keeps the fold button on the screen: a little in from the top and bottom. */
const clampToggleTop = (top: number) => Math.min(Math.max(top, 8), window.innerHeight - 32);

/**
 * The fold button's height on the menu's edge, which can be dragged up or down (remembered).
 * A press that moved further than DRAG_PX is a drag, so it doesn't fold the menu.
 */
function useDraggableToggle(defaultTop: number) {
  const [top, setTop] = useState(readToggleTop);
  const dragged = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    dragged.current = false;
    const startY = e.clientY;
    const startTop = top ?? defaultTop;
    let last = startTop;
    const move = (ev: PointerEvent) => {
      const dy = ev.clientY - startY;
      if (!dragged.current && Math.abs(dy) < DRAG_PX) return;
      dragged.current = true;
      last = clampToggleTop(startTop + dy);
      setTop(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!dragged.current) return;
      try {
        localStorage.setItem(TOGGLE_TOP_KEY, String(Math.round(last)));
      } catch {
        // Storage can be blocked; the button stays where it was dropped for this visit.
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  /** True once for the press that ended a drag. */
  const wasDrag = () => {
    const was = dragged.current;
    dragged.current = false;
    return was;
  };
  return { top: top === null ? defaultTop : clampToggleTop(top), onPointerDown, wasDrag };
}

type Item = NavItemType | NavItemDividerType;

/** How an app's menu sits on the page (an app meta's json_config.menu_style). */
export type MenuStyle = 'classic' | 'floating' | 'compact' | 'inset' | 'dark' | 'topbar' | 'header';

export const MENU_STYLES: { id: MenuStyle; name: string; hint: string }[] = [
  { id: 'classic', name: 'Classic', hint: 'Fixed to the page edge, with a line beside it.' },
  { id: 'floating', name: 'Floating', hint: 'A rounded panel lifted off the page edge.' },
  { id: 'compact', name: 'Compact', hint: 'A small floating bar of icons, centred on the page edge; groups open beside it.' },
  { id: 'inset', name: 'Inset', hint: 'The menu sits on the frame; the screen is a rounded panel inside it.' },
  { id: 'dark', name: 'Dark', hint: 'A dark menu beside the screen, whatever the light or dark mode.' },
  { id: 'topbar', name: 'Top bar', hint: 'The menu runs across the top; groups open as dropdowns.' },
  { id: 'header', name: 'Header', hint: 'A bar across the top with the app, a search, notifications, settings and you; the menu is a column of icons.' },
];

export const menuStyleOf = (value: unknown): MenuStyle => (MENU_STYLES.some((m) => m.id === value) ? (value as MenuStyle) : 'classic');

/** Which side of the screen an app's side menu is on (an app meta's json_config.menu_side). The top bar has no side. */
export type MenuSide = 'left' | 'right';

export const menuSideOf = (value: unknown): MenuSide => (value === 'right' ? 'right' : 'left');

/** Per side style: the menu panel, the fixed column holding it, the space it takes, and the main area. The top bar is drawn by TopBar. */
const LOOKS: Record<Exclude<MenuStyle, 'topbar' | 'header'>, { aside: string; column: string; gap: number; frame: string; main: string }> = {
  // On large screens no line at its edge, a soft shadow instead (every side style).
  classic: { aside: 'border-secondary bg-primary md:border-r lg:border-r-0 lg:shadow-md', column: '', gap: 0, frame: '', main: '' },
  floating: { aside: 'border-secondary bg-primary md:border-r lg:rounded-xl lg:border-r-0 lg:shadow-lg', column: 'lg:p-3', gap: 12, frame: '', main: '' },
  // Floating, but always the icon rail, as tall as its icons and centred top to bottom (up to the screen's height, then the icons scroll).
  compact: {
    aside: 'border-secondary bg-primary md:border-r lg:h-auto lg:max-h-full lg:rounded-xl lg:border-r-0 lg:shadow-lg',
    column: 'lg:items-center lg:p-3',
    gap: 12,
    frame: '',
    main: '',
  },
  inset: {
    aside: 'border-secondary bg-primary md:border-r lg:border-r-0 lg:bg-transparent',
    column: '',
    gap: 0,
    // menu-inset: menu-style.css lets the items show the frame and raises the current one.
    frame: 'menu-inset lg:bg-tertiary',
    main: 'lg:my-2 lg:mr-2 lg:rounded-xl lg:bg-secondary lg:ring-1 lg:ring-secondary',
  },
  // The Untitled UI dark tokens, scoped to the menu.
  dark: { aside: 'dark-mode border-secondary bg-primary scheme-dark md:border-r lg:border-r-0 lg:shadow-md', column: '', gap: 0, frame: '', main: '' },
};

/** What a style adds with the menu on the right: the inset screen's margin moves to the other side. */
const ON_RIGHT: Record<Exclude<MenuStyle, 'topbar' | 'header'>, { aside: string; main: string }> = {
  classic: { aside: '', main: '' },
  floating: { aside: '', main: '' },
  compact: { aside: '', main: '' },
  inset: { aside: '', main: 'lg:mr-0 lg:ml-2' },
  dark: { aside: '', main: '' },
};

/**
 * A menu style meta's look, in the same parts as LOOKS. The colour, corners, gap and width are
 * CSS variables (menuSurface) set on the layout; menu-style.css marks the items.
 */
function customLook(s: MenuSettings, onRight: boolean) {
  const surface = menuSurface(s);
  const { dark, vars } = surface;
  // Liquid glass needs WebGL; without it the menu is frosted glass.
  const liquid = surface.liquid && canUseLiquidGlass();
  const glass = surface.glass && !liquid;
  const line = onRight ? 'md:border-r lg:border-r-0 lg:border-l' : 'md:border-r';
  return {
    aside: cx(
      'border-secondary',
      // The phone drawer may render outside the layout, so the variable falls back to the surface.
      '[background:var(--menu-fill,var(--color-bg-primary))]',
      // On a frame the menu is the frame's colour, unless it is glass over the frame.
      s.frame && !glass && 'lg:[background:transparent]',
      glass && 'menu-glass',
      // The LiquidGlass canvas inside draws the menu on large screens (the phone drawer keeps its fill).
      liquid && 'isolate lg:[background:transparent]',
      dark && 'dark-mode scheme-dark',
      s.edge === 'line' ? line : 'md:border-r lg:border-r-0',
      s.edge === 'shadow' && 'lg:shadow-lg lg:ring-1 lg:ring-secondary',
      'lg:rounded-(--menu-radius)',
    ),
    column: 'lg:p-(--menu-gap)',
    gap: s.gap,
    // The backdrop, else the menu's own colour when framed.
    // Under liquid glass the backdrop stays put as the page scrolls, so the texture the glass bends matches it.
    frame: s.backdrop ? cx('lg:[background:var(--menu-backdrop)]', liquid && 'lg:bg-fixed') : s.frame ? 'lg:[background:var(--menu-fill)]' : '',
    // With a backdrop the screen lets it through: a light glass pane when framed, else nothing,
    // and menu-style.css turns the panels inside frosted.
    main: s.frame
      ? cx('lg:my-2 lg:rounded-xl lg:ring-1', s.backdrop ? 'menu-glass-pane lg:ring-white/15' : 'lg:bg-secondary lg:ring-secondary', onRight ? 'lg:ml-2' : 'lg:mr-2')
      : '',
    backdrop: !!s.backdrop,
    liquid,
    width: MENU_WIDTH_PX[s.width],
    vars,
    item: s.item,
  };
}

/**
 * The Untitled UI sidebar used by the builder and by running apps, with the notifications
 * bell and the signed-in user at the foot (a guest, e.g. on a portal, gets Log in instead). On large screens it's fixed to the left (or menuSide right) and can fold into an icon rail (the
 * choice is remembered); below that it becomes a top bar whose menu button opens it as a
 * drawer.
 */
export function AppSidebar({
  logo,
  logoMark,
  items,
  activeUrl,
  footerItems: ownFooterItems = [],
  label,
  menuStyle = 'classic',
  menuSide = 'left',
  customMenu = null,
  background = null,
  phoneTabs = false,
  children,
}: {
  logo: ReactNode;
  /** The small logo shown when the sidebar is folded. */
  logoMark: ReactNode;
  items: Item[];
  /** href of the current item; a group holding it starts open. */
  activeUrl?: string;
  footerItems?: NavItemType[];
  /** Accessible name of the navigation. */
  label: string;
  menuStyle?: MenuStyle;
  menuSide?: MenuSide;
  /** A menu style meta's settings; when set they replace menuStyle (side menus only). */
  customMenu?: MenuSettings | null;
  /** The menu style's background picture (a URL), behind the screens; their panels turn frosted over it. */
  background?: string | null;
  /** Phones (below lg): the menu as a tab bar along the bottom, with notifications and the user on its right, instead of the drawer. Apps use it. */
  phoneTabs?: boolean;
  children: ReactNode;
}) {
  const { user } = useAuth();
  const footerItems: NavItemType[] = user ? ownFooterItems : [...ownFooterItems, { label: t('Log in'), icon: LogIn01, href: '/login' }];
  const [folded, setCollapsed] = useState(readCollapsed);
  // The header style's menu is the compact rail; the top bar's phone drawer is classic.
  const sideStyle = menuStyle === 'topbar' ? 'classic' : menuStyle === 'header' ? 'compact' : menuStyle;
  const across = menuStyle === 'topbar' || menuStyle === 'header';
  const onRight = menuSide === 'right' && !across;
  const custom = customMenu && !across ? customLook(customMenu, onRight) : null;
  // Compact is always the rail, with no way to unfold it, whatever was remembered from other apps.
  const foldable = !!custom || sideStyle !== 'compact';
  const collapsed = !foldable || folded;
  const look =
    custom ??
    (onRight
      ? { ...LOOKS[sideStyle], aside: cx(LOOKS[sideStyle].aside, ON_RIGHT[sideStyle].aside), main: cx(LOOKS[sideStyle].main, ON_RIGHT[sideStyle].main) }
      : LOOKS[sideStyle]);
  const fullWidth = custom?.width ?? WIDTH;
  // The background picture covers the page and stays put as it scrolls; like a menu style's
  // backdrop, the screens' panels go frosted over it (data-menu-backdrop, menu-style.css). A veil
  // of the page's colour keeps the text drawn straight on it (breadcrumb, tabs) readable.
  const veil = 'color-mix(in srgb, var(--color-bg-primary) 55%, transparent)';
  const picture = background ? { backgroundImage: `linear-gradient(${veil}, ${veil}), url("${background}")` } : undefined;
  const pictureClass = background && 'bg-cover bg-center bg-no-repeat lg:bg-fixed';
  const backdrop = !!background || !!custom?.backdrop;
  // The arrows point the way the menu folds: towards its own edge.
  const FoldIcon = onRight ? ChevronRightDouble : ChevronLeftDouble;
  // Where the menu is heading: flips the moment the button is pressed (collapsed only flips once
  // a fold has finished), so the arrows turn round with the click.
  const [aim, setAim] = useState(folded);
  const reducedMotion = useReducedMotion();
  // While folding, the full menu shows at the width it is moving to (see toggle); null otherwise.
  const [foldWidth, setFoldWidth] = useState<number | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => clearTimeout(id)), []);
  /**
   * Folding slides: the full menu's width moves between its own and the rail's (a CSS
   * transition, FOLD_MS) while its content fades; the rail takes over once it has shrunk.
   * Unfolding starts the full menu at the rail's width and lets it grow on the next frame.
   */
  const toggle = (next: boolean) => {
    if (!foldable) return;
    setAim(next);
    saveCollapsed(next);
    timers.current.forEach((id) => clearTimeout(id));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setFoldWidth(null);
      return setCollapsed(next);
    }
    const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
    if (next) {
      setFoldWidth(RAIL_WIDTH);
      later(() => {
        setCollapsed(true);
        setFoldWidth(null);
      }, FOLD_MS);
    } else {
      setCollapsed(false);
      setFoldWidth(RAIL_WIDTH);
      requestAnimationFrame(() => requestAnimationFrame(() => setFoldWidth(fullWidth)));
      later(() => setFoldWidth(null), FOLD_MS + 40);
    }
  };
  // Stable, so the memoized rail pieces don't render again on every fold step.
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  const expand = useCallback(() => toggleRef.current(false), []);
  const folding = foldWidth !== null;
  const menuWidth = foldWidth ?? (collapsed ? RAIL_WIDTH : fullWidth);
  const growing = folding && foldWidth === fullWidth;
  const toggleButton = useDraggableToggle(look.gap + 68);

  // A menu style with liquid glass: one canvas per menu box, large screens only.
  const liquidGlass = custom?.liquid ? <LiquidGlass className="hidden lg:block" picture={background} gradient={customMenu?.backdrop ?? null} /> : null;
  // ...and the current item's highlight a clear liquid lens that magnifies the menu under it. Memoized, so
  // the memoized menu lists don't render again on every fold step.
  const lensGradient = customMenu?.backdrop ?? null;
  const lensKey = lensGradient ? `${lensGradient.from}|${lensGradient.to}|${lensGradient.angle}` : '';
  // Only a filled mark (pill, bar) becomes a lens; an underline or plain current item stays as it is.
  const itemLens = !!custom?.liquid && (custom.item === 'pill' || custom.item === 'bar');
  const lens = useMemo(
    () =>
      itemLens ? (
        <>
          <LiquidGlass className="hidden lg:block" picture={background} gradient={lensGradient} veil={0.35} zoom={0.1} frost={0} boost={1} />
          <LensMagnifier className="hidden lg:block" />
        </>
      ) : null,
    // lensGradient is read through lensKey, so a new object with the same colours keeps the lens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemLens, background, lensKey],
  );
  const fullRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLElement>(null);
  useFoldSlide(fullRef, railRef, folding, aim);

  const full = (withToggle: boolean, hide = false) => (
    // Only the menu scrolls: the app name, the collapse button and the profile stay put.
    <aside
      ref={withToggle ? fullRef : undefined}
      className={cx(
        'flex h-full w-full max-w-full flex-col overflow-hidden pt-6',
        // On large screens the width moves while folding; the phone drawer is always full.
        withToggle && 'menu-motion lg:w-(--menu-now)',
        withToggle && folding && (growing ? 'menu-folding menu-folding-in' : 'menu-folding'),
        !withToggle && 'lg:w-(--width)',
        look.aside,
        liquidGlass && 'relative',
        hide && 'hidden',
      )}
    >
      {withToggle && liquidGlass}
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-4 lg:px-4">
        <div className="min-w-0 flex-1">{logo}</div>
      </div>

      <FullMenuNav label={label} items={items} activeUrl={activeUrl} lens={lens} />

      <div className="flex shrink-0 flex-col gap-2 border-t border-secondary px-3 py-3">
        {footerItems.length > 0 && (
          <ul className="flex flex-col">
            {footerItems.map((item) => (
              <li key={item.label} className="py-px">
                <NavItemBase icon={item.icon} badge={item.badge} href={item.href} type="link" current={item.href === activeUrl}>
                  {item.label}
                </NavItemBase>
              </li>
            ))}
          </ul>
        )}
        {user && (
          <>
            <NotificationsMenu />
            <div className="border-t border-secondary pt-3">
              <UserMenu />
            </div>
          </>
        )}
      </div>
    </aside>
  );

  // Folded: one icon per top-level item. A group's icon opens a dropdown of its screens. Bare (under the header): only the items.
  // [motion]: while folding, the rail lies over the moving menu with no box of its own and its
  // icons cross-fade with the menu's (in when folding, out when unfolding), so nothing blinks.
  const rail = (bare = false, hide = false, motion?: 'in' | 'still' | 'out') => (
    // The compact rail blurs in (after the header's first pill), its icons after it (SpringRailList).
    <aside
      ref={bare ? undefined : railRef}
      className={cx(
        'flex h-full w-(--rail) flex-col items-center overflow-hidden border-r pt-6',
        // The foot's bell and avatar sit level with the full menu's (pb and the avatar's mt below).
        bare ? 'pb-4' : 'pb-[21px]',
        look.aside,
        bare && 'blur-in lg:rounded-full lg:py-2 [&_a]:rounded-full [&_button]:rounded-full',
        motion && cx('menu-rail-cross absolute', motion === 'in' && 'menu-rail-cross-in', motion === 'out' && 'menu-rail-cross-out'),
        liquidGlass && !bare && !motion && 'relative',
        hide && 'hidden',
      )}
      // Over the menu exactly: inside the column's padding (floating, custom gap), not at its edge.
      style={bare ? ({ '--i': 1 } as React.CSSProperties) : motion ? { top: look.gap, bottom: look.gap, height: 'auto', [onRight ? 'right' : 'left']: look.gap } : undefined}
    >
      {!bare && liquidGlass}
      {/* Level with the full menu's logo, and its first icon with the full menu's first. */}
      {!bare && <div className="mt-[3px] mb-[19px] shrink-0">{logoMark}</div>}

      <RailNav label={label} items={items} activeUrl={activeUrl} onExpand={expand} bare={bare} lens={bare ? undefined : lens} />

      {!bare && (
        <div className="flex shrink-0 flex-col items-center gap-2 border-t border-secondary pt-3">
          {footerItems.map((item) => (
            <RailItem key={item.label} item={item} activeUrl={activeUrl} onExpand={expand} />
          ))}
          {user && (
            <>
              <NotificationsMenu collapsed />
              <div className="mt-[7px] border-t border-secondary pt-3">
                <UserMenu collapsed />
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );

  const width = menuWidth + look.gap;

  // The page beside a folding menu moves with a transform, not a width: it is laid out once at
  // its new width and then only slides (FLIP), instead of being laid out again every frame.
  const mainRef = useRef<HTMLElement>(null);
  const lastWidth = useRef(width);
  useLayoutEffect(() => {
    const from = lastWidth.current;
    lastWidth.current = width;
    const main = mainRef.current;
    if (!main || from === width || !folding) return;
    main.style.transition = 'none';
    main.style.transform = `translateX(${(onRight ? -1 : 1) * (from - width)}px)`;
    void main.offsetWidth; // start from there
    main.style.transition = `transform ${FOLD_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
    main.style.transform = '';
    const done = () => (main.style.transition = '');
    main.addEventListener('transitionend', done, { once: true });
    return () => main.removeEventListener('transitionend', done);
  }, [width, folding, onRight]);

  // Phones: the drawer behind a menu button, or with phoneTabs the logo on top with notifications
  // and the user on its right, and the tab bar below.
  const phoneTop = phoneTabs ? (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-secondary bg-primary p-3 pl-4 lg:hidden">
      <div className="min-w-0">{logo}</div>
      {user && (
        <div className="flex shrink-0 items-center gap-1">
          <NotificationsMenu collapsed below />
          <UserMenu collapsed below />
        </div>
      )}
    </header>
  ) : (
    <MobileNavigationHeader key={activeUrl} logo={logo}>
      {full(false)}
    </MobileNavigationHeader>
  );
  const phoneBar = phoneTabs && <PhoneTabBar items={items} footerItems={footerItems} activeUrl={activeUrl} label={label} />;
  // Room under the page for the tab bar.
  const phonePad = phoneTabs && 'max-lg:pb-24';

  // The header across the top, the compact rail of icons under it on the left. Phones keep the drawer (or the tab bar).
  if (menuStyle === 'header') {
    return (
      <div className={cx('min-h-screen', pictureClass)} data-menu-backdrop={backdrop || undefined} style={{ ...picture, '--rail': `${RAIL_WIDTH}px` } as React.CSSProperties}>
        {phoneTop}
        <AppHeader logo={logo} signedIn={!!user} />
        <div className="lg:flex">
          <div className={cx('sidebar-fixed hidden lg:fixed lg:top-19 lg:bottom-0 lg:left-0 lg:z-20 lg:flex', look.column)}>{rail(true)}</div>
          <div className="hidden shrink-0 lg:block" style={{ width }} />
          <main className={cx('sidebar-main min-w-0 flex-1 px-4 py-5 sm:px-6 lg:py-6', phonePad)}>
            <div className="page-enter">{children}</div>
          </main>
        </div>
        {phoneBar}
        <Messenger bottomBar={phoneTabs ? TAB_BAR_HEIGHT : 0} />
      </div>
    );
  }

  // Across the top on large screens; phones keep the same top bar and drawer as every style.
  if (menuStyle === 'topbar') {
    return (
      <div className={cx('min-h-screen', pictureClass)} data-menu-backdrop={backdrop || undefined} style={picture}>
        {phoneTop}
        <TopBar logo={logo} items={items} footerItems={footerItems} activeUrl={activeUrl} label={label} signedIn={!!user} />
        <main className={cx('sidebar-main min-w-0 px-4 py-5 sm:px-6 lg:py-6', phonePad)}>
          <div className="page-enter">{children}</div>
        </main>
        {phoneBar}
        <Messenger bottomBar={phoneTabs ? TAB_BAR_HEIGHT : 0} />
      </div>
    );
  }

  return (
    <div
      // overflow-x-clip: the page sliding out past the edge while the menu folds makes no scrollbar.
      className={cx('min-h-screen overflow-x-clip lg:flex', onRight && 'lg:flex-row-reverse', look.frame, pictureClass)}
      data-menu-item={custom?.item}
      data-menu-backdrop={backdrop || undefined}
      style={{ ...custom?.vars, ...picture, '--width': `${fullWidth}px`, '--rail': `${RAIL_WIDTH}px`, '--menu-now': `${menuWidth}px` } as React.CSSProperties}
    >
      {/* Keyed on the page so the drawer closes once a link is followed. */}
      {phoneTop}
      <div className={cx('sidebar-fixed hidden lg:fixed lg:inset-y-0 lg:z-30 lg:flex', onRight ? 'lg:right-0' : 'lg:left-0', look.column)}>
        {/* Both stay mounted, so folding mounts nothing (that was the hitch at each fold). One shows
            at rest; while folding both do, the rail's icons cross-fading over the moving menu. */}
        {foldable && full(true, collapsed && !folding)}
        {rail(false, !collapsed && !folding, folding ? (aim ? 'in' : growing ? 'out' : 'still') : undefined)}
        {/* Folds or unfolds the menu: a round button on its outer edge, level with the gap under the logo
            until it is dragged up or down the edge. */}
        {foldable && (
          <div
            onPointerDownCapture={toggleButton.onPointerDown}
            // Centred on the menu's own edge, inside the column's padding (floating, inset).
            style={{ [onRight ? 'left' : 'right']: look.gap - 12, top: toggleButton.top }}
            className="absolute z-10 cursor-grab touch-none active:cursor-grabbing"
          >
            <Tooltip title={collapsed ? t('Expand menu') : t('Collapse menu')} placement={onRight ? 'left' : 'right'}>
              <TooltipTrigger
                aria-label={collapsed ? t('Expand menu') : t('Collapse menu')}
                onPress={() => {
                  if (!toggleButton.wasDrag()) toggle(!collapsed);
                }}
                className="flex size-6 cursor-[inherit] items-center justify-center rounded-full bg-primary text-fg-quaternary shadow-xs ring-1 ring-secondary outline-focus-ring transition duration-100 ease-linear hover:text-fg-quaternary_hover focus-visible:outline-2"
              >
                {/* One pair of arrows that turns round as the menu folds or unfolds. */}
                <motion.span
                  className="flex"
                  initial={false}
                  animate={{ rotate: aim ? 180 : 0 }}
                  transition={reducedMotion ? { duration: 0 } : { duration: FOLD_MS / 1000, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  <FoldIcon className="size-3.5" />
                </motion.span>
              </TooltipTrigger>
            </Tooltip>
          </div>
        )}
      </div>
      {/* Takes the fixed sidebar's space in the layout. It jumps while folding; the page slides instead (see mainRef). */}
      <div className="hidden shrink-0 lg:block" style={{ width }} />

      {/* Over a picture the inset screen is a glass pane, so the picture shows through it. */}
      <main ref={mainRef} className={cx('sidebar-main min-w-0 flex-1 px-4 py-5 sm:px-6 lg:py-6', phonePad, look.main, background && !custom && sideStyle === 'inset' && 'menu-glass-pane lg:ring-white/15')}>
        <div className="page-enter">{children}</div>
      </main>
      {phoneBar}
      <Messenger menuRight={onRight ? width : 0} bottomBar={phoneTabs ? TAB_BAR_HEIGHT : 0} />
    </div>
  );
}

/** The phone tab bar's height in px (h-16), without the home indicator's safe area. */
const TAB_BAR_HEIGHT = 64;

/**
 * Phones: the menu as a tab bar along the bottom (an app's phoneTabs). Every item stays in it;
 * when they don't fit it scrolls sideways, the tabs nearest the edges shrinking and fading like
 * the side menu's rows. A group opens its screens upwards. Notifications and the user are in the
 * phone's top bar instead.
 */
function PhoneTabBar({ items, footerItems, activeUrl, label }: { items: Item[]; footerItems: NavItemType[]; activeUrl?: string; label: string }) {
  const tabs = [...items.filter((item): item is NavItemType => !item.divider), ...footerItems];
  const list = useSideFade();
  // The current tab scrolled into view, when the page changes.
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(CURRENT)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [activeUrl, list]);

  return (
    <nav aria-label={label} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-secondary bg-primary pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul ref={list} data-no-rubber-band className="flex h-16 min-w-0 flex-1 items-stretch overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((item) => (
          // A fifth of the bar each: five fit, more scroll, fewer share the width.
          <li key={item.href ?? item.label} className="flex min-w-[20%] shrink-0 grow basis-0">
            <PhoneTab item={item} activeUrl={activeUrl} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** One tab: its icon over its name; a group's opens its screens in a menu above. */
function PhoneTab({ item, activeUrl }: { item: NavItemType; activeUrl?: string }) {
  const Icon = item.icon;
  const current = item.href === activeUrl || !!item.items?.some((c) => c.href === activeUrl);
  const look = cx(
    'flex w-full min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2 focus-visible:-outline-offset-2',
    current ? 'text-brand-secondary' : 'text-tertiary hover:text-secondary',
  );
  const content = (
    <>
      <span className={cx('flex h-7 w-12 items-center justify-center rounded-full transition duration-150', current && 'bg-brand-primary_alt')}>
        {Icon ? <Icon className={cx('size-5 shrink-0', current ? 'text-fg-brand-primary' : 'text-fg-quaternary')} aria-hidden="true" /> : <Circle className="size-2 text-fg-quaternary" aria-hidden="true" />}
      </span>
      <span className="w-full truncate text-center">{item.label}</span>
    </>
  );

  if (item.items?.length) {
    return (
      <Dropdown.Root>
        <AriaButton data-current={current || undefined} className={look}>
          {content}
        </AriaButton>
        <Dropdown.Popover placement="top" offset={8} className="w-60">
          <Dropdown.Menu aria-label={item.label}>
            {item.items.map((child) => (
              <Dropdown.Item key={child.href} id={child.href} href={child.href} label={child.label} icon={child.icon} className={child.href === activeUrl ? '[&>div]:bg-secondary' : undefined} />
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown.Root>
    );
  }

  return item.href ? (
    <AriaLink href={item.href} aria-current={current ? 'page' : undefined} className={look}>
      {content}
    </AriaLink>
  ) : null;
}

/**
 * Sideways twin of useEdgeShrink, for the phone tab bar: tabs within EDGE_ZONE of an edge that
 * has more beyond it shrink and fade, so the bar shows there's more to scroll to.
 */
function useSideFade() {
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const paint = () => {
      const edge = el.getBoundingClientRect();
      const right = el.scrollWidth - el.clientWidth - el.scrollLeft;
      const leftPull = Math.min(1, el.scrollLeft / EDGE_ZONE);
      const rightPull = Math.min(1, right / EDGE_ZONE);
      for (const tab of Array.from(el.children) as HTMLElement[]) {
        const r = tab.getBoundingClientRect();
        const middle = (r.left + r.right) / 2;
        const fromLeft = Math.max(0, Math.min(1, (middle - edge.left) / EDGE_ZONE));
        const fromRight = Math.max(0, Math.min(1, (edge.right - middle) / EDGE_ZONE));
        const near = Math.min(1 - leftPull * (1 - fromLeft), 1 - rightPull * (1 - fromRight));
        if (near >= 1) {
          tab.style.removeProperty('scale');
          tab.style.removeProperty('opacity');
        } else {
          tab.style.scale = String(0.6 + 0.4 * near);
          tab.style.opacity = String(near);
        }
      }
    };
    paint();
    el.addEventListener('scroll', paint, { passive: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(paint);
    resize?.observe(el);
    return () => {
      el.removeEventListener('scroll', paint);
      resize?.disconnect();
    };
  }, []);
  return box;
}

/**
 * The menu as a bar across the top: the logo, one entry per top-level item (a group opens a
 * dropdown of its screens), then the footer items, the bell and the user. Too many items
 * scroll sideways rather than wrap.
 */
function TopBar({ logo, items, footerItems, activeUrl, label, signedIn }: { logo: ReactNode; items: Item[]; footerItems: NavItemType[]; activeUrl?: string; label: string; signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-30 hidden border-b border-secondary bg-primary lg:block">
      <div className="flex h-15 items-center gap-6 px-6">
        <div className="w-56 shrink-0">{logo}</div>
        <nav aria-label={label} className="min-w-0 flex-1 overflow-x-auto">
          <SpringList axis="x" activeUrl={activeUrl} items={items} markClassName="rounded-md">
            <ul className="flex items-center gap-1 py-1">
              {items.map((item, i) =>
                item.divider ? (
                  <li key={i} className="h-5 w-px shrink-0 bg-border-secondary" aria-hidden="true" />
                ) : (
                  <li key={item.label} className="relative shrink-0">
                    <TopItem item={item} activeUrl={activeUrl} plain />
                  </li>
                ),
              )}
            </ul>
          </SpringList>
        </nav>
        <div className="flex shrink-0 items-center gap-1">
          {footerItems.map((item) => (
            <TopItem key={item.label} item={item} activeUrl={activeUrl} />
          ))}
          {signedIn && (
            <>
              <NotificationsMenu collapsed below />
              <div className="ml-1">
                <UserMenu collapsed below />
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function TopItem({ item, activeUrl, plain = false }: { item: NavItemType; activeUrl?: string; /** The highlight is drawn behind it (SpringList). */ plain?: boolean }) {
  const Icon = item.icon;
  const current = item.href === activeUrl || !!item.items?.some((c) => c.href === activeUrl);
  const look = cx(
    'flex h-9 items-center gap-2 rounded-md px-3 text-sm font-semibold whitespace-nowrap outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
    current ? cx('text-secondary_hover', !plain && 'bg-secondary') : 'text-secondary hover:bg-primary_hover hover:text-secondary_hover',
  );
  const content = (
    <>
      {Icon && <Icon className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />}
      {item.label}
    </>
  );

  if (item.items?.length) {
    return (
      <Dropdown.Root>
        <AriaButton data-current={current || undefined} className={look}>
          {content}
          <ChevronDown className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
        </AriaButton>
        <Dropdown.Popover placement="bottom start" offset={6} className="w-60">
          <Dropdown.Menu aria-label={item.label}>
            {item.items.map((child) => (
              <Dropdown.Item key={child.href} id={child.href} href={child.href} label={child.label} icon={child.icon} className={child.href === activeUrl ? '[&>div]:bg-secondary' : undefined} />
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown.Root>
    );
  }

  return item.href ? (
    <AriaLink href={item.href} aria-current={current ? 'page' : undefined} className={look}>
      {content}
    </AriaLink>
  ) : null;
}

const isCurrent = (item: Item, activeUrl?: string) => !item.divider && (item.href === activeUrl || !!item.items?.some((c) => c.href === activeUrl));

/** Where the highlight sits: its box in px within the list. */
interface Mark {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The current item: the page's link, or a group's button holding it (data-current). */
const CURRENT = 'a[aria-current="page"], [data-current]';

/** An item's box within the list, by offsets (they ignore the items' own blur-in transforms); null when hidden, e.g. in a closed group. */
function markOf(el: HTMLElement, root: HTMLElement): Mark | null {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return node === root ? { x, y, w: el.offsetWidth, h: el.offsetHeight } : null;
}

const sameMark = (a: Mark | null, b: Mark | null) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

/**
 * Slides the highlight from where it was to where it is drawn now: it keeps its size and just
 * moves (no stretching or overshoot). Only transforms move, so a busy page doesn't make it stutter.
 * A liquid lens (stretchy) instead stretches along the way like a drop, overshoots a little and
 * settles, the further it goes the more.
 */
function spring(el: HTMLElement, axis: 'x' | 'y', before: Mark, next: Mark, stretchy = false) {
  const p0 = axis === 'y' ? before.y : before.x;
  const p1 = axis === 'y' ? next.y : next.x;
  if (p0 === p1) return;
  if (stretchy) {
    const d = p0 - p1;
    const k = Math.min(0.45, Math.abs(d) / 260);
    const move = (at: number) => (axis === 'y' ? `translateY(${at}px)` : `translateX(${at}px)`);
    // Long along the way it moves, thin across it; then squashed for a moment as it lands.
    const scale = (along: number, across: number) => (axis === 'y' ? `scale(${across}, ${along})` : `scale(${along}, ${across})`);
    el.animate(
      [
        { transform: `${move(d)} ${scale(1, 1)}`, transformOrigin: 'center' },
        { offset: 0.35, transform: `${move(d * 0.45)} ${scale(1 + k * 1.6, 1 - k * 0.3)}`, transformOrigin: 'center' },
        { offset: 0.7, transform: `${move(-d * 0.04)} ${scale(1 - k * 0.25, 1 + k * 0.12)}`, transformOrigin: 'center' },
        { transform: `${move(0)} ${scale(1, 1)}`, transformOrigin: 'center' },
      ],
      { duration: 700, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' },
    );
    liquidMove(el);
    return;
  }
  // Drawn at the new place; it starts offset back to the old one and slides home.
  const from = axis === 'y' ? `translateY(${p0 - p1}px)` : `translateX(${p0 - p1}px)`;
  el.animate([{ transform: from }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
}

/**
 * A menu list with one highlight behind its current item, which springs to a newly picked one
 * (down a side menu, across the top bar). It starts on the click, not when the new screen has
 * rendered. The items stay see-through and the highlight takes each menu style's current look
 * (spring-marked / spring-mark in menu-style.css). A group's screens open in a dropdown outside
 * the list, so their group's item takes the highlight once the screen opens.
 */
function SpringList({
  axis = 'y',
  activeUrl,
  items,
  markClassName,
  markStyle,
  lens,
  children,
}: {
  axis?: 'x' | 'y';
  activeUrl?: string;
  items: Item[];
  markClassName?: string;
  markStyle?: React.CSSProperties;
  /** A liquid glass drawn as the highlight (a liquid menu style): it springs with a stretch. */
  lens?: ReactNode;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const blob = useRef<HTMLSpanElement>(null);
  const last = useRef<Mark | null>(null);
  const [mark, setMark] = useState<Mark | null>(null);
  // The link just clicked, until the page catches up with it.
  const [pending, setPending] = useState<HTMLElement | null>(null);
  useEffect(() => setPending(null), [activeUrl]);

  const find = useCallback(() => {
    const box = root.current;
    const el = pending?.isConnected ? pending : box?.querySelector<HTMLElement>(CURRENT);
    return box && el ? markOf(el, box) : null;
  }, [pending]);

  const hovering = useLensFollow(root, blob, last, axis, !!lens);

  useLayoutEffect(() => {
    const next = find();
    const before = last.current;
    last.current = next;
    setMark((m) => (sameMark(m, next) ? m : next));
    // Under the pointer the lens is already where it should be (useLensFollow keeps it there).
    if (blob.current && before && next && !hovering.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) spring(blob.current, axis, before, next, !!lens);
  }, [find, activeUrl, items, axis, lens]);

  // A group opening or the menu changing width moves the items: follow them without springing.
  useEffect(() => {
    const box = root.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const next = find();
      last.current = next;
      setMark((m) => (sameMark(m, next) ? m : next));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [find]);

  const onClickCapture = (e: React.MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest<HTMLElement>('a[href]');
    if (link && root.current?.contains(link) && link.getAttribute('aria-current') !== 'page' && link.getAttribute('target') !== '_blank') setPending(link);
  };

  return (
    <div ref={root} className={cx('spring-marked relative', lens && 'spring-lens')} onClickCapture={onClickCapture}>
      {mark && (
        <span
          ref={blob}
          aria-hidden="true"
          className={cx(
            'spring-mark pointer-events-none absolute will-change-transform',
            axis === 'y' ? 'origin-top' : 'origin-left',
            // On large screens over the items, its glass hiding them and its copy of them magnified
            // (LensMagnifier); below that the usual highlight under their text.
            lens && 'spring-mark-liquid -z-1 lg:z-1',
            markClassName,
          )}
          style={{ left: mark.x, top: mark.y, width: mark.w, height: mark.h, ...markStyle }}
        >
          {lens}
        </span>
      )}
      {children}
    </div>
  );
}

/**
 * A liquid lens follows the pointer over the list: it glides after it on a spring, stretching
 * with its speed like a drop, kept within the items, and springs back to the current item when
 * the pointer leaves. Moved by an inline transform from where it is drawn (the current item), so
 * when that changes under the pointer (a click) the lens stays put. Mouse and pen only; off when
 * motion is turned down. Answers whether the pointer is over the list.
 */
function useLensFollow(
  root: React.RefObject<HTMLDivElement | null>,
  blob: React.RefObject<HTMLSpanElement | null>,
  last: React.RefObject<Mark | null>,
  axis: 'x' | 'y',
  enabled: boolean,
) {
  const hovering = useRef(false);
  useEffect(() => {
    const box = root.current;
    if (!enabled || !box || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const along = (m: Mark | null) => (m ? (axis === 'y' ? m.y : m.x) : 0);
    const length = (m: Mark | null) => (m ? (axis === 'y' ? m.h : m.w) : 0);
    // Offset from where the lens is drawn, and its speed, in px.
    let offset = 0;
    let speed = 0;
    let target = 0;
    let pointer = 0;
    let base = along(last.current);
    let frame = 0;
    let range: [number, number] = [0, 0];

    /** Where the items start and end along the list, so the lens never leaves them. */
    const measure = () => {
      const rows = [...box.querySelectorAll<HTMLElement>('a[href], summary, button')].map((el) => markOf(el, box)).filter((m): m is Mark => !!m);
      range = rows.length ? [Math.min(...rows.map(along)), Math.max(...rows.map((m) => along(m) + length(m)))] : [0, 0];
    };
    const aim = () => {
      const size = length(last.current);
      const at = Math.min(Math.max(pointer - size / 2, range[0]), Math.max(range[0], range[1] - size));
      target = hovering.current ? at - base : 0;
    };
    const step = () => {
      frame = 0;
      const el = blob.current;
      if (!el) return;
      // The current item moved under the lens (a click, a group opening): keep it where it was.
      const now = along(last.current);
      if (now !== base) {
        offset -= now - base;
        base = now;
        aim();
      }
      speed = (speed + (target - offset) * 0.16) * 0.74;
      offset += speed;
      const settled = !hovering.current && Math.abs(offset) < 0.3 && Math.abs(speed) < 0.3;
      if (settled) {
        offset = 0;
        speed = 0;
        el.style.removeProperty('transform');
        el.style.removeProperty('transform-origin');
      } else {
        const stretch = Math.min(0.35, Math.abs(speed) / 40);
        const scale = axis === 'y' ? `scale(${1 - stretch * 0.35}, ${1 + stretch})` : `scale(${1 + stretch}, ${1 - stretch * 0.35})`;
        el.style.transformOrigin = 'center';
        el.style.transform = `${axis === 'y' ? 'translateY' : 'translateX'}(${offset}px) ${scale}`;
      }
      liquidFrame(el);
      if (!settled) frame = requestAnimationFrame(step);
    };
    const run = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rect = box.getBoundingClientRect();
      pointer = axis === 'y' ? e.clientY - rect.top : e.clientX - rect.left;
      if (!hovering.current) {
        hovering.current = true;
        base = along(last.current);
        measure();
        // A spring already running takes over from where it is.
        blob.current?.getAnimations().forEach((a) => a.cancel());
      }
      aim();
      run();
    };
    const onLeave = () => {
      hovering.current = false;
      aim();
      run();
    };
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerleave', onLeave);
    return () => {
      box.removeEventListener('pointermove', onMove);
      box.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
      hovering.current = false;
      blob.current?.style.removeProperty('transform');
      blob.current?.style.removeProperty('transform-origin');
    };
  }, [root, blob, last, axis, enabled]);
  return hovering;
}

/** The rail's items with the springing highlight. Bare (the header style's rail): round, and the icons arrive one after another. */
function SpringRailList({ items, activeUrl, onExpand, bare = false, lens }: { items: Item[]; activeUrl?: string; onExpand: () => void; bare?: boolean; lens?: ReactNode }) {
  const enter = (i: number) => (bare ? ({ '--i': i + 2 } as React.CSSProperties) : undefined);
  return (
    <SpringList
      activeUrl={activeUrl}
      items={items}
      markClassName={bare ? 'blur-in rounded-full' : 'rounded-md'}
      markStyle={enter(Math.max(0, items.findIndex((item) => isCurrent(item, activeUrl))))}
      lens={lens}
    >
      {/* Spaced as the full menu's list (NavList: py-4, rows 36px + 1px each side, dividers py-2),
          its icons on the same line, so folding only slides them (see useFoldSlide). */}
      <ul className={cx('flex flex-col items-center', bare ? 'gap-1 px-2 py-1' : 'pr-3 pl-2 py-4')}>
        {items.map((item, i) =>
          item.divider ? (
            <li key={i} className={cx('w-full', bare ? 'py-1.5' : 'py-2', bare && 'blur-in')} style={enter(i)} aria-hidden="true">
              <hr className="h-px border-none bg-border-secondary" />
            </li>
          ) : (
            <li key={item.label} className={cx('relative', bare ? 'blur-in' : 'py-px')} style={enter(i)}>
              <RailItem item={item} activeUrl={activeUrl} onExpand={onExpand} plain short={!bare} />
            </li>
          ),
        )}
      </ul>
    </SpringList>
  );
}

// Memoized, like the other menu pieces: a fold step changes none of their props.
const RailItem = memo(function RailItem({
  item,
  activeUrl,
  onExpand,
  plain = false,
  short = false,
}: {
  item: NavItemType;
  activeUrl?: string;
  onExpand: () => void;
  /** The highlight is drawn behind it (SpringList). */
  plain?: boolean;
  /** As tall as a full menu row (36px), so the two menus line up. */
  short?: boolean;
}) {
  const Icon = item.icon ?? Circle;
  const current = item.href === activeUrl || !!item.items?.some((c) => c.href === activeUrl);
  const look = cx(
    'flex items-center justify-center rounded-md outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
    short ? 'h-9 w-10' : 'size-10',
    current
      ? cx('text-fg-quaternary_hover', !plain && 'bg-secondary')
      : 'text-fg-quaternary hover:bg-primary_hover hover:text-fg-quaternary_hover',
  );

  // A group opens a dropdown of its screens beside the rail, without unfolding the sidebar.
  if (item.items?.length) {
    return (
      <Dropdown.Root>
        <AriaButton aria-label={t('{name} menu', { name: item.label })} data-current={current || undefined} className={look}>
          <Icon className="size-5" />
        </AriaButton>
        <Dropdown.Popover placement="right top" offset={8} className="w-56">
          <Dropdown.Menu aria-label={item.label}>
            <Dropdown.Section>
              <Dropdown.SectionHeader className="px-4 pt-1.5 pb-1 text-xs font-semibold text-quaternary">{item.label}</Dropdown.SectionHeader>
              {item.items.map((child) => (
                <Dropdown.Item
                  key={child.href}
                  id={child.href}
                  href={child.href}
                  label={child.label}
                  icon={child.icon}
                  className={child.href === activeUrl ? '[&>div]:bg-secondary' : undefined}
                />
              ))}
            </Dropdown.Section>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown.Root>
    );
  }

  return (
    <Tooltip title={item.label} placement="right">
      {item.href ? (
        <AriaLink href={item.href} aria-label={item.label} aria-current={current ? 'page' : undefined} className={look}>
          <Icon className="size-5" />
        </AriaLink>
      ) : (
        <TooltipTrigger aria-label={t('{name} (opens the menu)', { name: item.label })} onPress={onExpand} className={look}>
          <Icon className="size-5" />
        </TooltipTrigger>
      )}
    </Tooltip>
  );
});

/** The first icon in a menu row (a group's own icon, not its chevron), or the row itself. */
const iconOf = (row: Element) => row.querySelector('svg, img') ?? row;

/**
 * Slides the rail's icons between their places and the full menu's while the menu folds: from
 * the full menu's icons to their own when folding, back out to them when unfolding. Rows match by
 * place in the list (both lists hold one row per item, dividers too), so an open group, whose
 * screens push the full menu's rows down, slides as well. The highlight goes with its row.
 */
function useFoldSlide(fullRef: React.RefObject<HTMLElement | null>, railRef: React.RefObject<HTMLElement | null>, folding: boolean, folds: boolean) {
  useLayoutEffect(() => {
    const full = fullRef.current;
    const rail = railRef.current;
    if (!full || !rail) return;
    const railRows = [...rail.querySelectorAll<HTMLElement>('nav ul > li')];
    railRows.forEach((li) => li.getAnimations().forEach((a) => a.cancel()));
    const railMark = rail.querySelector<HTMLElement>('nav .spring-mark');
    railMark?.getAnimations().forEach((a) => a.cancel());
    if (!folding || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const fullRows = [...(full.querySelector('nav ul')?.children ?? [])];
    const timing: KeyframeAnimationOptions = { duration: FOLD_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: folds ? 'none' : 'forwards' };
    const slide = (el: HTMLElement, dx: number, dy: number) => {
      // Already in place (the two lists are spaced alike): nothing to slide.
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const away = `translate(${dx}px, ${dy}px)`;
      el.animate(folds ? [{ transform: away }, { transform: 'none' }] : [{ transform: 'none' }, { transform: away }], timing);
    };
    railRows.forEach((li, i) => {
      const row = fullRows[i];
      if (!row || li.getAttribute('aria-hidden')) return;
      const from = iconOf(row).getBoundingClientRect();
      const to = iconOf(li).getBoundingClientRect();
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      slide(li, dx, dy);
      if (railMark && li.querySelector(CURRENT)) slide(railMark, dx, dy);
    });
  }, [fullRef, railRef, folding, folds]);
}

/** How close to the menu's top or bottom edge an item starts to shrink and fade. */
const EDGE_ZONE = 56;

/**
 * The menu scrolls without a scrollbar: an item nearing the top or bottom edge (with more of the
 * menu beyond it) shrinks and fades away, so the edge shows there is more. Rows are links,
 * group headers and buttons, plus the springing highlight behind the current one.
 */
function useEdgeShrink() {
  const nav = useRef<HTMLElement>(null);

  const paint = useCallback(() => {
    const box = nav.current;
    if (!box) return;
    const edge = box.getBoundingClientRect();
    const below = box.scrollHeight - box.clientHeight - box.scrollTop;
    // At the very top (or bottom) nothing is hidden there, so that edge leaves items alone.
    const topPull = Math.min(1, box.scrollTop / EDGE_ZONE);
    const bottomPull = Math.min(1, below / EDGE_ZONE);
    for (const el of Array.from(box.querySelectorAll<HTMLElement>('a[href], summary, button, .spring-mark'))) {
      // Measured untransformed: the scale is around the middle, so the middle doesn't move.
      const r = el.getBoundingClientRect();
      const middle = (r.top + r.bottom) / 2;
      const fromTop = Math.max(0, Math.min(1, (middle - edge.top) / EDGE_ZONE));
      const fromBottom = Math.max(0, Math.min(1, (edge.bottom - middle) / EDGE_ZONE));
      const near = Math.min(1 - topPull * (1 - fromTop), 1 - bottomPull * (1 - fromBottom));
      if (near >= 1) {
        el.style.removeProperty('scale');
        el.style.removeProperty('opacity');
      } else {
        el.style.scale = String(0.6 + 0.4 * near);
        el.style.opacity = String(near);
      }
    }
  }, []);

  useEffect(() => {
    const box = nav.current;
    if (!box) return;
    paint();
    box.addEventListener('scroll', paint, { passive: true });
    // A group opening, the menu changing size or the items changing.
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(paint);
    resize?.observe(box);
    const list = box.firstElementChild;
    if (list) resize?.observe(list);
    const changes = new MutationObserver(paint);
    changes.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    return () => {
      box.removeEventListener('scroll', paint);
      resize?.disconnect();
      changes.disconnect();
    };
  }, [paint]);

  return nav;
}

/** The full menu's list: scrolls with no scrollbar, its edge items shrinking away. */
const FullMenuNav = memo(function FullMenuNav({ label, items, activeUrl, lens }: { label: string; items: Item[]; activeUrl?: string; lens?: ReactNode }) {
  const nav = useEdgeShrink();
  return (
    <nav ref={nav} aria-label={label} className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
      <SpringList activeUrl={activeUrl} items={items} markClassName="rounded-md" lens={lens}>
        <NavList activeUrl={activeUrl} items={items} className="px-3 py-4" />
      </SpringList>
    </nav>
  );
});

/** The rail's icons: scrolls with no scrollbar, its edge icons shrinking away. */
const RailNav = memo(function RailNav({ label, items, activeUrl, onExpand, bare, lens }: { label: string; items: Item[]; activeUrl?: string; onExpand: () => void; bare: boolean; lens?: ReactNode }) {
  const nav = useEdgeShrink();
  return (
    <nav ref={nav} aria-label={label} className="no-scrollbar min-h-0 w-full flex-1 overflow-y-auto">
      <SpringRailList items={items} activeUrl={activeUrl} onExpand={onExpand} bare={bare} lens={lens} />
    </nav>
  );
});
