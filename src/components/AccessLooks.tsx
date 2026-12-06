import { useLayoutEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/base/avatar/avatar';
import { Badge } from '@/components/base/badges/badges';
import type { BadgeColors } from '@/components/base/badges/badge-types';
import { cx } from '@/utils/cx';
import { avatarUrl } from '../lib/avatarApi';
import { initials } from '../lib/initials';
import { CountUp } from './motion';
import { t } from '@/i18n';
import { EmptyArt, type EmptyArtKind } from './EmptyArt';

/**
 * The pieces User management's lists share, so they read alike and at a glance: stat tiles,
 * people with their photo, roles each in a colour of their own, rights as coloured pills,
 * statuses in their colour, and an empty state with an icon.
 */

/**
 * What the page keeps under an element down to its end: the bottom padding, border and margin of
 * everything around it (the main area's padding, the inset menu style's margin…). Measured, so a
 * fitted element ends exactly at the window's bottom whatever the menu style or screen size.
 */
function spaceBelow(el: HTMLElement): number {
  let space = 0;
  for (let node = el.parentElement; node && node !== document.documentElement; node = node.parentElement) {
    const style = getComputedStyle(node);
    space += parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth) + parseFloat(style.marginBottom);
  }
  return space;
}

/**
 * The height that takes a list from where it starts down to the bottom of the window, leaving
 * what the page keeps under it (spaceBelow; bottom overrides it): whatever sits above it (the
 * title, stat tiles that wrap on a phone). It is measured from the page's top, so it holds while
 * scrolling, and again when the window or the page above it changes size. Never below a few rows (min).
 */
export function useFitHeight<T extends HTMLElement>({ bottom, min = 384 }: { bottom?: number; min?: number } = {}) {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(min, Math.floor(window.innerHeight - top - (bottom ?? spaceBelow(el)))));
    };
    fit();
    window.addEventListener('resize', fit);
    // What sits above it can change size after it (tiles counting up, an error appearing).
    const observer = new ResizeObserver(fit);
    if (el.parentElement) observer.observe(el.parentElement);
    return () => {
      window.removeEventListener('resize', fit);
      observer.disconnect();
    };
  }, [bottom, min]);
  return { ref, height };
}

/**
 * A workspace tab's card reaching down to the bottom of the window: the card stays put and its
 * content scrolls inside its border (the scrollbar too), so a pinned table header stays in it.
 */
export function FitCard({ children, className }: { children: ReactNode; className?: string }) {
  const fit = useFitHeight<HTMLElement>();
  return (
    <section
      ref={fit.ref}
      style={fit.height ? { height: fit.height } : undefined}
      className={cx('flex h-[max(24rem,calc(100dvh-14rem))] flex-col overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary', className)}
    >
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  );
}

/** Colours roles take, in turn by id; the admin role is always the brand colour. */
const ROLE_COLORS: BadgeColors[] = ['blue', 'purple', 'orange', 'pink', 'sky', 'indigo', 'success', 'warning'];

export const roleColor = (role: { id: number; code?: string }): BadgeColors => (role.code === 'admin' ? 'brand' : ROLE_COLORS[role.id % ROLE_COLORS.length]);

/** A role as a coloured pill, opening its page when it has an id to go to. */
export function RoleBadge({ role, link = true }: { role: { id: number; code?: string; name: string }; link?: boolean }) {
  const badge = (
    <Badge type="pill-color" size="sm" color={roleColor(role)}>
      {role.name}
    </Badge>
  );
  return link ? (
    <Link to={`/admin/roles/${role.id}`} className="rounded-full outline-focus-ring focus-visible:outline-2">
      {badge}
    </Link>
  ) : (
    badge
  );
}

/** A person: their photo (or initials), name and email; the name opens their page. */
export function Person({ user, note }: { user: { id: number; name: string; email: string; avatar?: string | null }; note?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar size="sm" src={avatarUrl(user)} initials={initials(user.name)} alt={user.name} />
      <span className="min-w-0">
        <Link to={`/admin/users/${user.id}`} className="block truncate text-sm font-semibold text-primary hover:underline">
          {user.name}
          {note}
        </Link>
        <span className="block truncate text-xs text-tertiary">{user.email}</span>
      </span>
    </span>
  );
}

export interface StatItem {
  label: string;
  /** null while it loads. */
  value: number | null;
  icon: FC<{ className?: string }>;
  /** Its icon's colour, to tell the tiles apart. */
  tone?: 'brand' | 'success' | 'warning' | 'error' | 'gray';
}

const TONES = {
  brand: 'bg-brand-secondary text-fg-brand-primary',
  success: 'bg-success-secondary text-fg-success-primary',
  warning: 'bg-warning-secondary text-fg-warning-primary',
  error: 'bg-error-secondary text-fg-error-primary',
  gray: 'bg-secondary text-fg-quaternary',
} as const;

/** A row of numbers about the list, as on the Metas home: an icon, a label, a number that counts up. */
export function StatTiles({ items }: { items: StatItem[] }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ label, value, icon: Icon, tone = 'gray' }) => (
        <div key={label} className="flex items-center gap-3 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary ring-inset">
          <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-lg', TONES[tone])}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm text-tertiary">{label}</span>
            {value === null ? (
              <span className="mt-1 block h-7 w-10 animate-pulse rounded bg-secondary motion-reduce:animate-none" aria-busy="true" />
            ) : (
              <span className="block text-display-xs font-semibold text-primary tabular-nums">
                <CountUp value={value} format={(n) => String(Math.round(n))} />
              </span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

/** A right as a pill: in its colour when given, faint and struck when not. */
export function RightPill({ on, label, color }: { on: boolean; label: string; color: BadgeColors }) {
  return on ? (
    <Badge type="pill-color" size="sm" color={color}>
      {label}
    </Badge>
  ) : (
    <span className="inline-flex rounded-full px-2 py-0.5 text-xs font-medium text-quaternary line-through decoration-1" aria-label={t('{right}: no', { right: label })}>
      {label}
    </span>
  );
}

/** A meta's four rights as pills, each in its own colour. */
export function MetaRights({ rights }: { rights: { can_view: boolean; can_create: boolean; can_edit: boolean; can_delete: boolean } }) {
  return (
    <span className="flex flex-wrap gap-1">
      <RightPill on={rights.can_view} label={t('View')} color="sky" />
      <RightPill on={rights.can_create} label={t('Add')} color="success" />
      <RightPill on={rights.can_edit} label={t('Change')} color="warning" />
      <RightPill on={rights.can_delete} label={t('Delete')} color="error" />
    </span>
  );
}

/** A status as a pill tinted with its colour. */
export function StatusPill({ status }: { status: { name: string; color: string | null } }) {
  const color = status.color || 'var(--color-fg-quaternary)';
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-primary ring-1 ring-inset"
      style={{ backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`, ['--tw-ring-color' as string]: `color-mix(in srgb, ${color} 35%, transparent)` }}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      {status.name}
    </span>
  );
}

/** A workflow's statuses as a strip of their colours, in order. */
export function StatusStrip({ statuses }: { statuses: { id: number; name: string; color: string | null }[] }) {
  return (
    <span className="flex h-2 w-40 overflow-hidden rounded-full bg-secondary" role="img" aria-label={statuses.map((s) => s.name).join(', ')}>
      {statuses.map((s) => (
        <span key={s.id} className="h-full flex-1 border-r border-bg-primary last:border-r-0" style={{ backgroundColor: s.color || 'var(--color-fg-quaternary)' }} title={s.name} />
      ))}
    </span>
  );
}

/** Nothing to list: an icon, what that means, and what to do about it. */
export function EmptyState({ art = 'search', title, text }: { art?: EmptyArtKind; title: string; text?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      <EmptyArt kind={art} />
      <p className="mt-4 text-md font-semibold text-primary">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-tertiary">{text}</p>}
    </div>
  );
}
