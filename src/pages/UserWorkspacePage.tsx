import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Edit01 } from '@untitledui/icons';
import { Link, useParams } from 'react-router-dom';
import { Avatar } from '@/components/base/avatar/avatar';
import { Button } from '@/components/base/buttons/button';
import { ButtonGroup, ButtonGroupItem } from '@/components/base/button-group/button-group';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../lib/api';
import { accessApi, type Role, type UserWorkspace } from '../lib/accessApi';
import { initials } from '../lib/initials';
import { PageHeader } from '../components/AppShell';
import { Alert } from '../components/ui';
import { ABILITIES, StatusDot, Yes } from './AccessListPages';
import { UserRolesModal } from './AdminPage';
import { FitCard } from '../components/AccessLooks';
import { t } from '@/i18n';
import { EmptyArt } from '../components/EmptyArt';

type Tab = 'roles' | 'metas' | 'statuses';

/**
 * A person's workspace (/admin/users/:id), as a role's: their roles (changed here), and what those
 * let them do — each meta and workflow status a role of theirs has rights on, the rights added up
 * and which roles give them. An admin may do everything, which it says instead.
 */
export default function UserWorkspacePage() {
  const userId = Number(useParams().id);
  const { user: me, refreshAccess } = useAuth();
  const [ws, setWs] = useState<UserWorkspace | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('roles');
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setWs(await accessApi.userWorkspace(userId));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('This person could not be loaded.'));
    }
  }, [userId]);

  useEffect(() => {
    void load();
    accessApi.roles().then(setRoles, () => undefined);
  }, [load]);

  return (
    <>
      <Link to="/admin" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-tertiary hover:text-tertiary_hover">
        <ArrowLeft className="size-4 text-fg-quaternary" aria-hidden="true" />
        {t('People')}
      </Link>
      <PageHeader
        title={ws?.user.name ?? (error ? t('Not available') : t('Loading…'))}
        subtitle={ws?.user.email}
        actions={
          ws && (
            <Button size="sm" color="secondary" iconLeading={Edit01} onPress={() => setEditing(true)}>
              {t('Edit roles')}
            </Button>
          )
        }
      />
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {!ws && !error && (
        <div aria-busy="true" aria-label={t('Loading')} className="space-y-2 motion-safe:[&_.bone]:animate-pulse">
          <div className="bone h-9 w-80 rounded-lg bg-secondary" />
          <div className="bone h-48 rounded-xl bg-secondary" />
        </div>
      )}

      {ws && (
        <>
          <ButtonGroup size="sm" aria-label={t('Person workspace')} selectionMode="single" disallowEmptySelection selectedKeys={[tab]} onSelectionChange={(keys) => setTab(([...keys][0] as Tab) ?? 'roles')} className="mb-4">
            <ButtonGroupItem id="roles">{t('Roles ({n})', { n: ws.roles.length })}</ButtonGroupItem>
            <ButtonGroupItem id="metas">{t('Metas ({n})', { n: ws.metas.length })}</ButtonGroupItem>
            <ButtonGroupItem id="statuses">{t('Statuses ({n})', { n: ws.statuses.length })}</ButtonGroupItem>
          </ButtonGroup>

          {ws.is_admin && (
            <p className="mb-4 rounded-xl bg-brand-primary px-4 py-3 text-sm font-medium text-brand-secondary ring-1 ring-brand ring-inset">
              {t('An admin may open, change and move everything, whatever is listed here.')}
            </p>
          )}

          {/* Down to the bottom of the window; the list scrolls inside the card's border. */}
          <FitCard>
            {tab === 'roles' &&
              (ws.roles.length ? (
                <ul className="divide-y divide-secondary">
                  {ws.roles.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                      <Avatar size="sm" initials={initials(r.name)} alt="" />
                      <Link to={`/admin/roles/${r.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold text-primary hover:underline">
                        {r.name}
                      </Link>
                      <span className="text-xs text-tertiary">{r.code}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty text={t('No roles yet: they can open only what is open to everyone.')} />
              ))}

            {tab === 'metas' &&
              (ws.metas.length ? (
                <Table head={[t('Meta'), ...ABILITIES.map(([, l]) => t(l)), t('From roles')]}>
                  {ws.metas.map((m) => (
                    <tr key={m.meta.id}>
                      <td className={td}>
                        <Link to={`/metas/${m.meta.id}?section=permissions`} className="font-semibold text-primary hover:underline">
                          {m.meta.name}
                        </Link>
                        <span className="block text-xs text-tertiary">{[m.meta.type?.name, m.meta.code].filter(Boolean).join(' · ')}</span>
                      </td>
                      {ABILITIES.map(([k, l]) => (
                        <td key={k} className={td}>
                          <Yes on={m[k]} label={t(l)} />
                        </td>
                      ))}
                      <td className={`${td} text-tertiary`}>{m.from.join(', ')}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty text={t('No role of theirs has rights on any meta.')} />
              ))}

            {tab === 'statuses' &&
              (ws.statuses.length ? (
                <Table head={[t('Workflow'), t('Status'), t('Move into'), t('See'), t('From roles')]}>
                  {ws.statuses.map((s) => (
                    <tr key={s.status.id}>
                      <td className={td}>
                        <Link to={`/admin/workflows/${s.workflow.id}`} className="font-semibold text-primary hover:underline">
                          {s.workflow.name}
                        </Link>
                      </td>
                      <td className={td}>
                        <StatusDot color={s.status.color} name={s.status.name} />
                      </td>
                      <td className={td}>
                        <Yes on={s.can_enter} label={t('Move into')} />
                      </td>
                      <td className={td}>
                        <Yes on={s.can_see} label={t('See')} />
                      </td>
                      <td className={`${td} text-tertiary`}>{s.from.join(', ')}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty text={t('No role of theirs has rights on any status. Statuses no role has rights on are open to everyone.')} />
              ))}
          </FitCard>
        </>
      )}

      {editing && ws && (
        <UserRolesModal
          user={{ ...ws.user, roles: roles.filter((r) => ws.roles.some((x) => x.id === r.id)) }}
          roles={roles}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            if (ws.user.id === me?.id) refreshAccess();
            void load();
          }}
        />
      )}
    </>
  );
}

const td = 'px-4 py-2.5 align-top first:sm:pl-5';

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="rounded-xl">
      <table className="w-full text-sm">
        {/* Its line is a shadow: table borders scroll away from a pinned header. */}
        <thead className="sticky top-0 z-10 bg-primary shadow-[inset_0_-1px_0_var(--color-border-secondary)]">
          <tr className="text-left text-xs font-medium text-tertiary">
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-2.5 font-medium first:sm:pl-5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-secondary">{children}</tbody>
      </table>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="px-4 py-10 text-center text-sm text-tertiary sm:px-5">
      <EmptyArt kind="user" size="sm" className="mb-2" />
      {text}
    </div>
  );
}

