import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Edit01, Mail01, Plus, SearchLg, Shield01, Star01, Tool01, Trash01, UserPlus01, UserX01, Users01 } from '@untitledui/icons';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../lib/api';
import { accessApi, FEATURES, type Feature, type Role, type UserWithRoles } from '../lib/accessApi';
import { PageHeader } from '../components/AppShell';
import { ConfirmDialog, Modal } from '../components/Modal';
import { Alert, IconAction } from '../components/ui';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { Checkbox } from '@/components/base/checkbox/checkbox';
import { Input } from '@/components/base/input/input';
import { LanguagesCard } from './LanguagesCard';
import { InvitesCard } from './InvitesCard';
import { LIST_HEIGHT } from './AccessListPages';
import { EmptyState, Person, RoleBadge, StatTiles, useFitHeight } from '../components/AccessLooks';
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon';
import { customerApi } from '../lib/customerApi';
import { TextArea } from '@/components/base/textarea/textarea';
import { t } from '@/i18n';
import { useSingleEdition } from '../lib/authProviders';
import { AddRolesDialog } from './metas/PermissionsPanel';
import { SaveButton } from '@/components/SaveButton';

const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** The customer's roles, loaded once and again after a change, with an error when they can't be. */
function useRoles() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRoles(await accessApi.roles());
      setError(null);
    } catch (err) {
      setError(message(err, t("Roles could not be loaded.")));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { roles, error, load };
}

/** A page of User management: its title, why it is there, and an error above it when there is one. */
function AdminScreen({ title, subtitle, error, children }: { title: string; subtitle: string; error?: string | null; children: ReactNode }) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {children}
    </>
  );
}

/**
 * People (/admin): everyone in this customer and their roles. User management's other pages are
 * Roles, Invite codes and Languages; what each role may do is set on each meta (and on a
 * workflow's statuses) in the builder.
 */
export default function AdminPage() {
  const { roles, error, load } = useRoles();
  return (
    <AdminScreen title={t('People')} subtitle={t('Give people roles here. What a role may open, change or move is set on each meta in the builder.')} error={error}>
      <UsersCard roles={roles} onChanged={load} />
    </AdminScreen>
  );
}

/** Roles (/admin/roles): the customer's roles, their features, and each role's own page. */
export function AdminRolesPage() {
  const { roles, error, load } = useRoles();
  return (
    <AdminScreen title={t('Roles')} subtitle={t('Make roles and pick their features. Open one to see its people, metas and statuses.')} error={error}>
      <RolesCard roles={roles} onChanged={load} />
    </AdminScreen>
  );
}

/** Invite codes (/admin/invites): codes that let people join this customer with chosen roles. */
export function AdminInvitesPage() {
  const { roles, error } = useRoles();
  return (
    <AdminScreen title={t('Invite codes')} subtitle={t('Give a code to someone so they can join with the roles you pick.')} error={error}>
      <InvitesCard roles={roles} card={Card} />
    </AdminScreen>
  );
}

/** Languages (/admin/languages): the languages screens can be shown in. */
export function AdminLanguagesPage() {
  return (
    <AdminScreen title={t('Languages')} subtitle={t('The languages people can pick for screens, labels and buttons.')}>
      <LanguagesCard />
    </AdminScreen>
  );
}

/**
 * A User management list's card. Its title and description are the page's own (PageHeader), so
 * the card doesn't say them again: its top row holds only its buttons, when it has any. The title
 * still names it for screen readers. It takes the page's whole width and at least the window's
 * height (LIST_HEIGHT), like the other lists.
 */
function Card({ title, actions, children }: { title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  // Down to the bottom of the window, whatever is above it; the list scrolls inside, under its buttons.
  const fit = useFitHeight<HTMLElement>();
  return (
    <section ref={fit.ref} style={fit.height ? { height: fit.height } : undefined} className={`flex flex-col overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary ${LIST_HEIGHT}`} aria-label={title}>
      {actions && <div className="flex shrink-0 justify-end gap-3 border-b border-secondary px-4 py-3 sm:px-5">{actions}</div>}
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">{children}</div>
    </section>
  );
}

function RolesCard({ roles, onChanged }: { roles: Role[]; onChanged: () => void }) {
  // undefined: closed, null: adding, otherwise the role being edited.
  const [editing, setEditing] = useState<Role | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await accessApi.removeRole(deleting.id);
      onChanged();
    } catch (err) {
      setError(message(err, t("The role could not be deleted.")));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  return (
    <>
    <StatTiles
      items={[
        { label: t('Roles'), value: roles.length, icon: Shield01, tone: 'brand' },
        { label: t('Role assignments'), value: roles.reduce((n, r) => n + (r.users_count ?? 0), 0), icon: Users01, tone: 'success' },
        { label: t('Admins'), value: roles.find((r) => r.code === 'admin')?.users_count ?? 0, icon: Star01, tone: 'error' },
        { label: t('Roles that can build'), value: roles.filter((r) => r.features?.length).length, icon: Tool01, tone: 'warning' },
      ]}
    />
    <Card
      title={t("Roles")}
      description={t("Administrators may do everything. Open a role to see and set everything about it in one place.")}
      actions={
        <Button size="sm" color="secondary" iconLeading={Plus} onPress={() => setEditing(null)}>
          {t("New role")}
        </Button>
      }
    >
      {error && (
        <div className="px-4 pt-4 sm:px-5">
          <Alert>{error}</Alert>
        </div>
      )}
      <ul className="divide-y divide-secondary">
        {roles.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-primary_hover sm:px-5">
            <FeaturedIcon icon={Shield01} color={r.code === 'admin' ? 'brand' : 'gray'} theme="light" size="md" />
            <div className="min-w-0 flex-1">
              <Link to={`/admin/roles/${r.id}`} className="block truncate text-sm font-semibold text-primary hover:underline">
                {r.name}
              </Link>
              <p className="truncate text-xs text-tertiary">{r.description || r.code}</p>
            </div>
            <div className="hidden flex-wrap justify-end gap-1 sm:flex">
              {(r.features ?? []).map((f) => (
                <Badge key={f} type="pill-color" size="sm" color="indigo">
                  {t(f === 'build' ? 'Builds metas' : 'Builds apps')}
                </Badge>
              ))}
              <RoleBadge role={{ ...r, name: t('{n} people', { n: r.users_count ?? 0 }) }} link={false} />
            </div>
            <IconAction icon={Edit01} label={t('Edit {name}', { name: r.name })} onPress={() => setEditing(r)} />
            {r.code !== 'admin' && <IconAction icon={Trash01} danger label={t('Delete {name}', { name: r.name })} onPress={() => setDeleting(r)} />}
          </li>
        ))}
      </ul>

      {editing !== undefined && (
        <RoleModal
          role={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            onChanged();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('Delete {name}?', { name: deleting.name })}
          message={t("People lose this role, and its permissions on metas and statuses are removed. A meta left with no permissions is for admins only.")}
          confirmLabel={t("Delete role")}
          busy={busy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </Card>
    </>
  );
}

const FEATURE_LABELS: Record<Feature, { label: string; hint: string }> = {
  build: { label: 'Build metas', hint: 'Make new metas and change and use their own. Others use them once an admin gives them to a role. No system tables, SQL, scripts or external services.' },
  studio: { label: 'Use the studio', hint: 'Build their own apps and the screens inside them in the studio.' },
};

export function RoleModal({ role, onClose, onSaved }: { role: Role | null; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(role?.code ?? '');
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [features, setFeatures] = useState<Feature[]>(role?.features ?? []);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = (k: string) => fieldErrors[k]?.[0];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const input = { code, name, description: description || null, features: FEATURES.filter((f) => features.includes(f)) };
      if (role) await accessApi.updateRole(role.id, input);
      else await accessApi.createRole(input);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.errors) setFieldErrors(err.errors);
      else setError(message(err, t("The role could not be saved.")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={role ? t('Edit {name}', { name: role.name }) : t("New role")} onClose={onClose} size="sm">
      <form onSubmit={onSubmit} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
        {error && <Alert>{error}</Alert>}
        <Input label={t("Name")} isRequired value={name} onChange={setName} isInvalid={!!fe('name')} hint={fe('name')} />
        <Input
          label={t("Code")}
          isRequired
          value={code}
          onChange={setCode}
          isDisabled={role?.code === 'admin'}
          isInvalid={!!fe('code')}
          hint={fe('code') ?? t("Lowercase letters, numbers, - and _.")}
        />
        <TextArea label={t("Description")} value={description} onChange={setDescription} rows={3} />
        {role?.code !== 'admin' && (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-medium text-secondary">{t("Builder")}</legend>
            {FEATURES.map((f) => (
              <Checkbox
                key={f}
                label={t(FEATURE_LABELS[f].label)}
                hint={t(FEATURE_LABELS[f].hint)}
                isSelected={features.includes(f)}
                onChange={(on) => setFeatures((current) => (on ? [...current, f] : current.filter((x) => x !== f)))}
              />
            ))}
          </fieldset>
        )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t("Cancel")}
          </Button>
          <SaveButton size="xs" type="submit" isLoading={busy} showTextWhileLoading>
            {t("Save role")}
          </SaveButton>
        </div>
      </form>
    </Modal>
  );
}

function UsersCard({ roles, onChanged }: { roles: Role[]; onChanged: () => void }) {
  const { user: me, refreshAccess } = useAuth();
  const [users, setUsers] = useState<UserWithRoles[] | null>(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<UserWithRoles | null>(null);
  const [removing, setRemoving] = useState<UserWithRoles | null>(null);
  const [adding, setAdding] = useState(false);
  // After adding someone or resending their link: whether the email went, else the link to pass on.
  const [sent, setSent] = useState<{ name: string; email: string; link: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const single = useSingleEdition();

  async function resend(u: UserWithRoles) {
    try {
      const r = await accessApi.sendPasswordLink(u.id);
      setSent({ name: u.name, email: u.email, link: r.link });
    } catch {
      // The error dialog has told them.
    }
  }

  function added(u: UserWithRoles, link: string | null) {
    setUsers((list) => [...(list ?? []), u].sort((a, b) => a.name.localeCompare(b.name)));
    setAdding(false);
    setSent({ name: u.name, email: u.email, link });
    onChanged();
  }
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await customerApi.removeMember(removing.id);
      setUsers((list) => list?.filter((u) => u.id !== removing.id) ?? null);
      onChanged();
    } catch {
      // The error dialog has told them (e.g. the last admin).
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      accessApi.users(search).then(
        (r) => live && setUsers(r.data),
        (err) => live && setError(message(err, t("People could not be loaded."))),
      );
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [search]);

  function saved(updated: UserWithRoles) {
    setUsers((list) => list?.map((u) => (u.id === updated.id ? updated : u)) ?? null);
    setEditing(null);
    onChanged();
    if (updated.id === me?.id) refreshAccess();
  }

  const monthAgo = Date.now() - 30 * 86400000;
  return (
    <>
    <StatTiles
      items={[
        { label: t('People'), value: users?.length ?? null, icon: Users01, tone: 'brand' },
        { label: t('Admins'), value: users ? users.filter((u) => u.roles.some((x) => x.code === 'admin')).length : null, icon: Star01, tone: 'error' },
        { label: t('Without a role'), value: users ? users.filter((u) => u.roles.length === 0).length : null, icon: UserX01, tone: 'warning' },
        { label: t('Joined this month'), value: users ? users.filter((u) => u.created_at && Date.parse(u.created_at) > monthAgo).length : null, icon: UserPlus01, tone: 'success' },
      ]}
    />
    <Card
      title={t("People")}
      description={t("Everyone in this customer, and their roles.")}
      actions={
        <Button size="sm" iconLeading={UserPlus01} onPress={() => setAdding(true)}>
          {t('Add user')}
        </Button>
      }
    >
      <div className="sticky top-0 z-10 bg-primary px-4 pt-4 pb-2 sm:px-5">
        <Input aria-label={t("Search people")} placeholder={t("Search by name or email")} icon={SearchLg} value={search} onChange={setSearch} />
      </div>
      {error && (
        <div className="px-4 pt-4 sm:px-5">
          <Alert>{error}</Alert>
        </div>
      )}
      <ul className="divide-y divide-secondary">
        {users?.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-primary_hover sm:flex-nowrap sm:px-5">
            {/* Their workspace (the name): roles, and everything those let them do. */}
            <div className="min-w-0 sm:w-72 sm:shrink-0">
              <Person user={u} note={u.id === me?.id ? <span className="font-normal text-tertiary"> {t("(you)")}</span> : undefined} />
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap gap-1">
              {u.roles.length === 0 && (
                <Badge type="pill-color" size="sm" color="warning">
                  {t("No roles")}
                </Badge>
              )}
              {u.roles.map((r) => (
                <RoleBadge key={r.id} role={r} />
              ))}
            </div>
            {u.created_at && <span className="hidden text-xs text-tertiary lg:block">{t('Joined {date}', { date: new Date(u.created_at).toLocaleDateString() })}</span>}
            <Button size="sm" color="secondary" onPress={() => setEditing(u)}>
              {t("Roles")}
            </Button>
            {u.id !== me?.id && <IconAction icon={Mail01} label={t('Email {name} a link to set their password', { name: u.name })} onPress={() => resend(u)} />}
            {u.id !== me?.id && <IconAction icon={Trash01} label={t('Remove {name} from this customer', { name: u.name })} onPress={() => setRemoving(u)} />}
          </li>
        ))}
      </ul>
      {users?.length === 0 && <EmptyState art="userPlus" title={t("No one matches.")} text={single ? t('Try another name or email, or add someone.') : t("Try another name or email, or invite someone with a code.")} />}
      {users === null && !error && (
        <div aria-busy="true" aria-label={t('Loading')} className="space-y-3 p-4 sm:p-5 motion-safe:[&_.bone]:animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="bone size-8 shrink-0 rounded-full bg-secondary" />
              <div className="bone h-4 w-1/3 rounded bg-secondary" />
            </div>
          ))}
        </div>
      )}

      {editing && <UserRolesModal user={editing} roles={roles} onClose={() => setEditing(null)} onSaved={saved} />}
      {adding && <AddUserModal roles={roles} onClose={() => setAdding(false)} onAdded={added} />}
      {sent && (
        <Modal title={sent.link ? t('The email could not be sent') : t('Email sent')} description={sent.email} onClose={() => setSent(null)} size="sm">
          <div className="space-y-4">
            {sent.link ? (
              <>
                <p className="text-sm text-secondary">{t('Send {name} this link another way. It works for 7 days, once.', { name: sent.name })}</p>
                <Input aria-label={t('Set-password link')} value={sent.link} isReadOnly onFocus={(e) => (e.target as HTMLInputElement).select()} />
              </>
            ) : (
              <p className="text-sm text-secondary">{t('{name} has an email with a link to set their password. It works for 7 days.', { name: sent.name })}</p>
            )}
            <div className="flex justify-end gap-3 border-t border-secondary pt-4">
              {sent.link && (
                <Button size="xs" color="secondary" onPress={() => navigator.clipboard?.writeText(sent.link ?? '')}>
                  {t('Copy link')}
                </Button>
              )}
              <Button size="xs" onPress={() => setSent(null)}>
                {t('Done')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {removing && (
        <ConfirmDialog
          title={t('Remove {name}?', { name: removing.name })}
          message={t('They lose their roles here and can no longer open this customer. Their account stays; a new invite code brings them back.')}
          confirmLabel={t('Remove')}
          busy={busy}
          onConfirm={remove}
          onCancel={() => setRemoving(null)}
        />
      )}
    </Card>
    </>
  );
}

/**
 * A person's roles as lines, each with a bin; Add roles opens the grid of the rest to tick
 * several at once. Used by Add user and the Roles dialog.
 */
function RoleLines({ roles, picked, onChange, who }: { roles: Role[]; picked: number[]; onChange: (ids: number[]) => void; who: string }) {
  const [choosing, setChoosing] = useState(false);
  const given = picked.map((id) => roles.find((r) => r.id === id)).filter((r): r is Role => !!r);
  const others = roles.filter((r) => !picked.includes(r.id));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-secondary">{t('Roles')}</p>
        <Button size="xs" color="secondary" iconLeading={Plus} isDisabled={others.length === 0} onPress={() => setChoosing(true)}>
          {t('Add roles')}
        </Button>
      </div>
      {given.length === 0 ? (
        <p className="rounded-lg px-3 py-4 text-center text-sm text-tertiary ring-1 ring-secondary">{t('No roles yet. They can sign in but see nothing until they have one.')}</p>
      ) : (
        <ul className="divide-y divide-secondary overflow-hidden rounded-lg ring-1 ring-secondary">
          {given.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-primary">{r.name}</p>
                {r.description && <p className="truncate text-xs text-tertiary">{r.description}</p>}
              </div>
              <IconAction icon={Trash01} label={t('Remove {value}', { value: r.name })} onPress={() => onChange(picked.filter((id) => id !== r.id))} />
            </li>
          ))}
        </ul>
      )}
      {choosing && (
        <AddRolesDialog
          roles={others}
          description={t('Tick the roles {name} gets.', { name: who })}
          onAdd={(ids) => {
            onChange([...picked, ...ids.filter((id) => !picked.includes(id))]);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}

/** Add user: name, email and roles; the person gets an email to set their password. */
function AddUserModal({ roles, onClose, onAdded }: { roles: Role[]; onClose: () => void; onAdded: (u: UserWithRoles, link: string | null) => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  // The roles they get, in the order added; more come from the Add roles grid.
  const [picked, setPicked] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const r = await accessApi.addUser({ name, email, role_ids: picked });
      onAdded(r.user, r.link);
    } catch (err) {
      if (err instanceof ApiError && err.errors) setFieldErrors(err.errors);
      else setError(message(err, t('The person could not be added.')));
      setBusy(false);
    }
  }

  const fe = (field: string) => fieldErrors[field]?.[0];

  return (
    <Modal title={t('Add user')} description={t('They get an email with a link to set their password.')} onClose={onClose} size="md">
      <form onSubmit={save} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={t('Name')} isRequired autoFocus value={name} onChange={setName} isInvalid={!!fe('name')} hint={fe('name')} />
            <Input label={t('Email')} type="email" isRequired value={email} onChange={setEmail} isInvalid={!!fe('email')} hint={fe('email')} placeholder={t('you@company.com')} />
          </div>
          <RoleLines roles={roles} picked={picked} onChange={setPicked} who={name.trim() || t('this person')} />
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" size="xs" isLoading={busy} showTextWhileLoading>
            {t('Add and send email')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function UserRolesModal({
  user,
  roles,
  onClose,
  onSaved,
}: {
  user: UserWithRoles;
  roles: Role[];
  onClose: () => void;
  onSaved: (u: UserWithRoles) => void;
}) {
  const [picked, setPicked] = useState(() => user.roles.map((r) => r.id));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await accessApi.setUserRoles(user.id, picked));
    } catch (err) {
      setError(message(err, t("The roles could not be saved.")));
      setBusy(false);
    }
  }

  return (
    <Modal title={t('Roles for {name}', { name: user.name })} description={user.email} onClose={onClose} size="md">
      <div className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
        {error && <Alert>{error}</Alert>}
        <RoleLines roles={roles} picked={picked} onChange={setPicked} who={user.name} />
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t("Cancel")}
          </Button>
          <SaveButton size="xs" isLoading={busy} showTextWhileLoading onPress={save}>
            {t("Save roles")}
          </SaveButton>
        </div>
      </div>
    </Modal>
  );
}
