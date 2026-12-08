import { useEffect, useState, type FC, type ReactNode } from 'react';
import { ArrowRight, Check, Dataflow03, Edit05, Flag01, Grid01, Link01, SearchLg, Shield01, Star01, Trash01, Users01 } from '@untitledui/icons';
import { Link } from 'react-router-dom';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { ApiError } from '../lib/api';
import { accessApi, type MetaPermissionRow, type Role, type StatusPermissionRow, type UserRoleRow, type WorkflowRow } from '../lib/accessApi';
import { PageHeader } from '../components/AppShell';
import { EmptyState, MetaRights, Person, RightPill, RoleBadge, StatTiles, StatusPill, StatusStrip, useFitHeight } from '../components/AccessLooks';
import type { EmptyArtKind } from '../components/EmptyArt';
import { TypeIcon } from '../components/TypeIcon';
import { WorkflowCanvasModal } from './WorkflowCanvasModal';
import { Badge } from '@/components/base/badges/badges';
import { Alert } from '../components/ui';
import { t } from '@/i18n';

/**
 * User management's lists across everything: who has which role, every role's rights on metas,
 * and on workflow statuses. They show; changes are made on the person's or role's page, or on the
 * meta's Permissions section, which every row links to.
 */

/**
 * How tall a User management list is: the window, less the space above it (the page's title and
 * padding), but never squeezed below a few rows; what doesn't fit scrolls inside. A first guess:
 * useFitHeight measures the real height once the list is on screen.
 */
export const LIST_HEIGHT = 'h-[max(24rem,calc(100dvh-10rem))]';

/** A value a moment after typing in it stops, so a search doesn't ask the server on each key. */
function useSettled<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** The customer's roles, for the role filter. */
function useRoleOptions() {
  const [roles, setRoles] = useState<Role[]>([]);
  useEffect(() => {
    accessApi.roles().then(setRoles, () => undefined);
  }, []);
  return roles;
}

/** Loads a list again whenever its filters change; the last answer wins. */
function useList<T>(load: () => Promise<T[]>, key: string) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setError(null);
    load().then(
      (r) => live && setRows(r),
      (err) => live && (setRows([]), setError(err instanceof ApiError ? err.message : t('This list could not be loaded.'))),
    );
    return () => {
      live = false;
    };
    // The filters are in key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { rows, error };
}

function RoleFilter({ roles, value, onChange }: { roles: Role[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="w-48">
      <NativeSelect aria-label={t('Role')} size="sm" value={value} onChange={(e) => onChange(e.target.value)} options={[{ label: t('All roles'), value: '' }, ...roles.map((r) => ({ label: r.name, value: String(r.id) }))]} />
    </div>
  );
}

function SearchFilter({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="min-w-48 flex-1">
      <Input aria-label={placeholder} placeholder={placeholder} size="sm" icon={SearchLg} value={value} onChange={onChange} />
    </div>
  );
}

/** A list's card: its filters on top, then the table (or loading rows, or an empty state). */
function ListCard({
  filters,
  error,
  loading,
  empty,
  emptyText,
  emptyArt,
  count,
  head,
  children,
}: {
  filters: ReactNode;
  error: string | null;
  loading: boolean;
  empty: boolean;
  emptyText: string;
  /** The picture over the empty list: a different one on each of these pages. */
  emptyArt: EmptyArtKind;
  count: number;
  head: ReactNode;
  children: ReactNode;
}) {
  const fit = useFitHeight<HTMLElement>();
  return (
    // Down to the bottom of the window, whatever is above it: the rows scroll inside, under their sticky header.
    <section ref={fit.ref} style={fit.height ? { height: fit.height } : undefined} className={`flex flex-col overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary ${LIST_HEIGHT}`}>
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-secondary px-4 py-3 sm:px-5">
        {filters}
        {!loading && (
          <Badge type="pill-color" size="sm" color="gray" className="ml-auto">
            {t('{n} rows', { n: count })}
          </Badge>
        )}
      </div>
      {error && (
        <div className="px-4 pt-4 sm:px-5">
          <Alert>{error}</Alert>
        </div>
      )}
      {loading ? (
        <div aria-busy="true" aria-label={t('Loading')} className="space-y-2 p-4 sm:p-5 motion-safe:[&_.bone]:animate-pulse">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="bone size-8 shrink-0 rounded-full bg-secondary" />
              <div className="bone h-4 rounded bg-secondary" style={{ width: `${[38, 52, 30, 45, 34, 48][i]}%` }} />
            </div>
          ))}
        </div>
      ) : empty ? (
        <EmptyState art={emptyArt} title={t('Nothing matches these filters.')} text={emptyText} />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-secondary_subtle">
              <tr className="border-b border-secondary text-left text-xs font-medium text-tertiary">{head}</tr>
            </thead>
            <tbody className="divide-y divide-secondary [&>tr]:transition-colors [&>tr]:duration-100 [&>tr:hover]:bg-primary_hover">{children}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const th = 'px-4 py-3 font-medium first:sm:pl-5';
const td = 'px-4 py-3 align-middle first:sm:pl-5';
const link = 'font-semibold text-primary hover:underline';

/** A right: a tick when given, a dash when not (the person's workspace). */
export function Yes({ on, label }: { on: boolean; label: string }) {
  return on ? <Check className="size-4 text-fg-success-primary" aria-label={label} /> : <span className="text-quaternary" aria-label={t('No')}>—</span>;
}

export function StatusDot({ color, name }: { color: string | null; name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2 shrink-0 rounded-full bg-quaternary" style={color ? { backgroundColor: color } : undefined} aria-hidden="true" />
      {name}
    </span>
  );
}

const unique = <T,>(rows: T[] | null, key: (row: T) => unknown) => (rows ? new Set(rows.map(key)).size : null);

/** User roles (/admin/user-roles): one row per person and role. */
export function UserRolesPage() {
  const roles = useRoleOptions();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const q = useSettled(search.trim());
  const { rows, error } = useList<UserRoleRow>(() => accessApi.userRoleList({ search: q, role_id: Number(role) || null }), `${q}|${role}`);

  return (
    <>
      <PageHeader title={t('User roles')} subtitle={t('Who has which role. Open a person or a role to change it.')} />
      <StatTiles
        items={[
          { label: t('Role assignments'), value: rows?.length ?? null, icon: Link01, tone: 'brand' },
          { label: t('People with roles'), value: unique(rows, (r) => r.user.id), icon: Users01, tone: 'success' },
          { label: t('Roles in use'), value: unique(rows, (r) => r.role.id), icon: Shield01, tone: 'warning' },
          { label: t('Admins'), value: rows ? new Set(rows.filter((r) => r.role.code === 'admin').map((r) => r.user.id)).size : null, icon: Star01, tone: 'error' },
        ]}
      />
      <ListCard
        filters={<><SearchFilter value={search} onChange={setSearch} placeholder={t('Search people')} /><RoleFilter roles={roles} value={role} onChange={setRole} /></>}
        error={error}
        loading={rows === null}
        empty={rows?.length === 0}
        emptyArt="idCard"
        emptyText={t('Give someone a role on People, or in a role’s page.')}
        count={rows?.length ?? 0}
        head={<><th className={th}>{t('Person')}</th><th className={th}>{t('Role')}</th></>}
      >
        {rows?.map((r) => (
          <tr key={`${r.user.id}-${r.role.id}`}>
            <td className={td}><Person user={r.user} /></td>
            <td className={td}><RoleBadge role={r.role} /></td>
          </tr>
        ))}
      </ListCard>
    </>
  );
}

export const ABILITIES = [
  ['can_view', 'View'],
  ['can_create', 'Add'],
  ['can_edit', 'Change'],
  ['can_delete', 'Delete'],
] as const;

/** Meta permissions (/admin/meta-permissions): every role's rights on each meta that has any. */
export function MetaPermissionsPage() {
  const roles = useRoleOptions();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const q = useSettled(search.trim());
  const { rows, error } = useList<MetaPermissionRow>(() => accessApi.metaPermissionList({ search: q, role_id: Number(role) || null }), `${q}|${role}`);

  return (
    <>
      <PageHeader title={t('Meta permissions')} subtitle={t('What each role may do on each meta. A meta no role has rights on is for admins only.')} />
      <StatTiles
        items={[
          { label: t('Metas with rights'), value: unique(rows, (r) => r.meta.id), icon: Grid01, tone: 'brand' },
          { label: t('Roles with rights'), value: unique(rows, (r) => r.role.id), icon: Shield01, tone: 'success' },
          { label: t('May change records'), value: rows ? rows.filter((r) => r.can_edit || r.can_create).length : null, icon: Edit05, tone: 'warning' },
          { label: t('May delete records'), value: rows ? rows.filter((r) => r.can_delete).length : null, icon: Trash01, tone: 'error' },
        ]}
      />
      <ListCard
        filters={<><SearchFilter value={search} onChange={setSearch} placeholder={t('Search metas')} /><RoleFilter roles={roles} value={role} onChange={setRole} /></>}
        error={error}
        loading={rows === null}
        empty={rows?.length === 0}
        emptyArt="shield"
        emptyText={t('Rights are given on each meta’s Permissions section, or in a role’s page.')}
        count={rows?.length ?? 0}
        head={<><th className={th}>{t('Meta')}</th><th className={th}>{t('Role')}</th><th className={th}>{t('Rights')}</th></>}
      >
        {rows?.map((r) => (
          <tr key={`${r.meta.id}-${r.role.id}`}>
            <td className={td}>
              <span className="flex min-w-0 items-center gap-3">
                <TypeIcon code={r.meta.type?.code} size="sm" />
                <span className="min-w-0">
                  <Link to={`/metas/${r.meta.id}?section=permissions`} className={`block truncate ${link}`}>{r.meta.name}</Link>
                  <span className="block truncate text-xs text-tertiary">{[r.meta.type?.name, r.meta.code].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
            </td>
            <td className={td}><RoleBadge role={r.role} /></td>
            <td className={td}><MetaRights rights={r} /></td>
          </tr>
        ))}
      </ListCard>
    </>
  );
}

/** Status permissions (/admin/status-permissions): every role's rights on each workflow status that has any. */
export function StatusPermissionsPage() {
  const roles = useRoleOptions();
  const [role, setRole] = useState('');
  const { rows, error } = useList<StatusPermissionRow>(() => accessApi.statusPermissionList({ role_id: Number(role) || null }), role);

  return (
    <>
      <PageHeader title={t('Status permissions')} subtitle={t('Which roles may move records into each status, and see records in it. A status no role has rights on is open to everyone.')} />
      <StatTiles
        items={[
          { label: t('Workflows'), value: unique(rows, (r) => r.workflow.id), icon: Dataflow03, tone: 'brand' },
          { label: t('Statuses with rights'), value: unique(rows, (r) => r.status.id), icon: Flag01, tone: 'success' },
          { label: t('Roles with rights'), value: unique(rows, (r) => r.role.id), icon: Shield01, tone: 'warning' },
          { label: t('May move records'), value: rows ? rows.filter((r) => r.can_enter).length : null, icon: ArrowRight, tone: 'gray' },
        ]}
      />
      <ListCard
        filters={<RoleFilter roles={roles} value={role} onChange={setRole} />}
        error={error}
        loading={rows === null}
        empty={rows?.length === 0}
        emptyArt="flag"
        emptyText={t('No role has rights on any status, so every status is open to everyone.')}
        count={rows?.length ?? 0}
        head={<><th className={th}>{t('Workflow')}</th><th className={th}>{t('Status')}</th><th className={th}>{t('Role')}</th><th className={th}>{t('Rights')}</th></>}
      >
        {rows?.map((r) => (
          <tr key={`${r.status.id}-${r.role.id}`}>
            <td className={td}><Link to={`/admin/workflows/${r.workflow.id}`} className={link}>{r.workflow.name}</Link></td>
            <td className={td}><StatusPill status={r.status} /></td>
            <td className={td}><RoleBadge role={r.role} /></td>
            <td className={td}>
              <span className="flex flex-wrap gap-1">
                <RightPill on={r.can_enter} label={t('Move into')} color="brand" />
                <RightPill on={r.can_see} label={t('See')} color="sky" />
              </span>
            </td>
          </tr>
        ))}
      </ListCard>
    </>
  );
}

/** Workflows (/admin/workflows): each workflow, its statuses, its grids and the roles with status rights; one opens its canvas in a modal. */
export function WorkflowsPage() {
  const [search, setSearch] = useState('');
  const q = useSettled(search.trim());
  // The workflow whose canvas is open; closing it reads the list again, as its counts may have changed.
  const [open, setOpen] = useState<WorkflowRow | null>(null);
  const [round, setRound] = useState(0);
  const { rows, error } = useList<WorkflowRow>(() => accessApi.workflowList({ search: q }), `${q}|${round}`);
  const sum = (pick: (w: WorkflowRow) => number) => (rows ? rows.reduce((n, w) => n + pick(w), 0) : null);

  return (
    <>
      <PageHeader title={t('Workflows')} subtitle={t('The statuses records move through. Open one to see who may move records into each status, its moves and its grids.')} />
      <StatTiles
        items={[
          { label: t('Workflows'), value: rows?.length ?? null, icon: Dataflow03, tone: 'brand' },
          { label: t('Statuses'), value: sum((w) => w.statuses_count), icon: Flag01, tone: 'success' },
          { label: t('Moves'), value: sum((w) => w.transitions_count), icon: ArrowRight, tone: 'warning' },
          { label: t('Grids'), value: sum((w) => w.grids_count), icon: Grid01, tone: 'gray' },
        ]}
      />
      <ListCard
        filters={<SearchFilter value={search} onChange={setSearch} placeholder={t('Search workflows')} />}
        error={error}
        loading={rows === null}
        empty={rows?.length === 0}
        emptyArt="map"
        emptyText={t('Make a workflow meta in the builder, then give a grid its statuses.')}
        count={rows?.length ?? 0}
        head={<><th className={th}>{t('Workflow')}</th><th className={th}>{t('Statuses')}</th><th className={th}>{t('Moves')}</th><th className={th}>{t('Grids')}</th><th className={th}>{t('Roles with rights')}</th></>}
      >
        {rows?.map((w) => (
          <tr key={w.id}>
            <td className={td}>
              <span className="flex min-w-0 items-center gap-3">
                <TypeIcon code="workflow" size="sm" />
                <span className="min-w-0">
                  <button type="button" onClick={() => setOpen(w)} className={`block max-w-full cursor-pointer truncate text-left ${link}`}>
                    {w.name}
                  </button>
                  <span className="block truncate text-xs text-tertiary">{w.description || w.code}</span>
                </span>
              </span>
            </td>
            <td className={td}>
              <span className="flex items-center gap-2">
                <StatusStrip statuses={w.statuses} />
                <span className="text-xs text-tertiary tabular-nums">{w.statuses_count}</span>
              </span>
            </td>
            <td className={`${td} tabular-nums`}>{w.transitions_count}</td>
            <td className={`${td} tabular-nums`}>{w.grids_count}</td>
            <td className={td}>
              {w.roles.length ? (
                <span className="flex flex-wrap gap-1">
                  {w.roles.map((name) => (
                    <Badge key={name} type="pill-color" size="sm" color="gray">
                      {name}
                    </Badge>
                  ))}
                </span>
              ) : (
                <span className="text-xs text-tertiary">{t('None: every status is open to everyone')}</span>
              )}
            </td>
          </tr>
        ))}
      </ListCard>
      {open && (
        <WorkflowCanvasModal
          id={open.id}
          name={open.name}
          onClose={() => {
            setOpen(null);
            setRound((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
