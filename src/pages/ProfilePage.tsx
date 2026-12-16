import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { customerApi, type MyCustomer } from '../lib/customerApi';
import { ConfirmDialog, Modal } from '../components/Modal';
import { CustomerModal } from '../components/CustomerForms';
import { Badge } from '@/components/base/badges/badges';
import { ArrowLeft, CheckCircle, Monitor01, Moon01, Sun, Upload01 } from '@untitledui/icons';
import { useAuth, type User } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';
import { initials } from '../lib/initials';
import { avatarApi, avatarUrl } from '../lib/avatarApi';
import { languageApi, type Language } from '../lib/languageApi';
import { clearRenderCache, useMetaDef } from '../render/definitions';
import { AppView } from '../render/AppView';
import { NativeSelect } from '@/components/base/select/select-native';
import { PageHeader } from '../components/AppShell';
import { HomeLayout } from '../components/HomeHeader';
import { Alert } from '../components/ui';
import { Avatar } from '@/components/base/avatar/avatar';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { Toggle } from '@/components/base/toggle/toggle';
import { ButtonGroup, ButtonGroupItem } from '@/components/base/button-group/button-group';
import { cx } from '@/utils/cx';
import { useTheme } from '../components/ThemeProvider';
import type { UiSize } from '../lib/theme';
import { ThemeSwatch } from '../components/ThemeSwatch';
import { SettingRow } from './metas/SettingRow';
import { ChoiceCarousel } from '@/components/ChoiceCarousel';
import { DATE_FORMATS, TIME_FORMATS } from '../lib/dateFormat';
import { SideSections, type SideSection } from './metas/SideSections';
import { t } from '@/i18n';
import { SaveButton } from '@/components/SaveButton';
import { myAiKeyApi, type AiProvider, type MyAiKey } from '../lib/integrationsApi';
import { formatLocale } from '../lib/dateFormat';

/** The profile's sections, in menu order. Labels are translation keys, translated when shown. */
const SECTIONS: SideSection[] = [
  { id: 'general', label: 'Personal info', group: '', node: <DetailsCard /> },
  { id: 'customers', label: "Companies", group: 'Account', node: <CustomersCard /> },
  { id: 'password', label: 'Password', group: 'Account', node: <PasswordCard /> },
  { id: 'appearance', label: 'Appearance', group: 'Preferences', node: <AppearanceCard /> },
  { id: 'forms', label: 'Forms', group: 'Preferences', node: <FormsCard /> },
  { id: 'language', label: 'Language', group: 'Preferences', node: <LanguageCard /> },
  { id: 'assistant', label: 'AI assistant', group: 'Preferences', node: <AiKeyCard /> },
];

/**
 * The signed-in user's own account; inside, sections down the side as on a meta's page. Opened
 * from an app (?app=), it shows in that app's frame, its menu around it. Otherwise it is like
 * home: no sidebar or app menus, the top bar over the page.
 */
export default function ProfilePage() {
  const [search] = useSearchParams();
  const appId = Number(search.get('app')) || null;
  const { def, error } = useMetaDef(appId);

  // An app that can't be opened (gone, or not yours to view): the profile on its own instead.
  if (appId && !error) {
    if (!def) return <div className="min-h-screen" aria-busy="true" />;
    return (
      <AppView def={def}>
        <ProfileContent />
      </AppView>
    );
  }

  return (
    <HomeLayout>
      {/* Under the sticky top bar (h-16 + pt-3), so the side list never slides beneath it. */}
      <ProfileContent back={{ to: '/', label: t('Home') }} stickyTop="lg:top-24" />
    </HomeLayout>
  );
}

/** The page itself, whatever frame it is in: the way back (none inside an app: its menu is there), the title and the sections. */
function ProfileContent({ back, stickyTop }: { back?: { to: string; label: string }; stickyTop?: string }) {
  return (
    <>
      {back && (
        <Link to={back.to} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-tertiary hover:text-tertiary_hover">
          <ArrowLeft className="size-5 text-fg-quaternary" />
          {back.label}
        </Link>
      )}
      <PageHeader title={t("Profile")} subtitle={t("Your name, email and password.")} />
      <SideSections label={t('Profile sections')} stickyTop={stickyTop} sections={SECTIONS.map((s) => ({ ...s, label: t(s.label) }))} />
    </>
  );
}

/** One section, as a meta's panels: title and description, its own buttons top right, then the rows. */
function Panel({ title, description, actions, children }: { title: string; description: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary" aria-label={title}>
      <div className="flex flex-col gap-3 border-b border-secondary px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-primary">{title}</h2>
          <p className="mt-0.5 max-w-prose text-sm text-tertiary">{description}</p>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
      </div>
      <div className="px-4 py-5 sm:px-5">{children}</div>
    </section>
  );
}

function Saved({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-success-primary">
      <CheckCircle className="size-4" aria-hidden="true" />
      {children}
    </p>
  );
}

/** Runs a save, sorting the API's answer into field errors, a general error, or done. */
function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [done, setDone] = useState(false);

  async function run(save: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    setDone(false);
    try {
      await save();
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.errors) setFieldErrors(err.errors);
      else setError(err instanceof ApiError ? err.message : t("This could not be saved. Check that the API is running."));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, done, run, fe: (field: string) => fieldErrors[field]?.[0], reset: () => setDone(false) };
}

function DetailsCard() {
  const { user, updateUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const save = useSave();
  const changed = name !== user?.name || email !== user?.email;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.run(async () => {
      updateUser(await api<User>('/user', { method: 'PUT', body: JSON.stringify({ name, email }) }));
    });
  }

  return (
    <form onSubmit={onSubmit}>
      <Panel
        title={t("Personal info")}
        description={t("Your name, photo and login email.")}
        actions={
          <SaveButton size="sm" type="submit" isLoading={save.busy} showTextWhileLoading isDisabled={!changed}>
            {changed ? t("Save changes") : t("Saved")}
          </SaveButton>
        }
      >
        {save.error && (
          <div className="mb-4">
            <Alert>{save.error}</Alert>
          </div>
        )}
        <div className="divide-y divide-secondary">
          <SettingRow title={t('Photo')} hint={t("PNG, JPG, WebP or GIF, up to 5 MB.")}>
            <PhotoField />
          </SettingRow>
          <SettingRow title={t("Name")}>
            <Input
              aria-label={t("Name")}
              size="sm"
              isRequired
              value={name}
              onChange={(v) => {
                setName(v);
                save.reset();
              }}
              isInvalid={!!save.fe('name')}
              hint={save.fe('name')}
              autoComplete="name"
            />
          </SettingRow>
          <SettingRow title={t("Email")} hint={t("The email you log in with.")}>
            <Input
              aria-label={t("Email")}
              size="sm"
              type="email"
              isRequired
              value={email}
              onChange={(v) => {
                setEmail(v);
                save.reset();
              }}
              isInvalid={!!save.fe('email')}
              hint={save.fe('email')}
              autoComplete="email"
            />
          </SettingRow>
        </div>
      </Panel>
    </form>
  );
}

/** The profile picture: Upload/Replace and Remove, saved at once. Initials show without one. */
function PhotoField() {
  const { user, updateUser } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(work: () => Promise<User>) {
    setBusy(true);
    setError(null);
    try {
      updateUser(await work());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The photo could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  function pick(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (file) void change(() => avatarApi.upload(file));
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-4">
        <Avatar size="xl" src={avatarUrl(user)} initials={initials(user?.name)} alt={user?.name} />
        <div className="flex gap-1.5">
          <Button size="sm" color="secondary" iconLeading={Upload01} isLoading={busy} showTextWhileLoading onPress={() => input.current?.click()}>
            {user?.avatar ? t('Replace') : t('Upload')}
          </Button>
          {user?.avatar && (
            <Button size="sm" color="tertiary" isDisabled={busy} onPress={() => void change(avatarApi.remove)}>
              {t('Remove')}
            </Button>
          )}
        </div>
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" aria-label={t('Photo file')} onChange={(e) => pick(e.target.files?.[0])} />
      {error && <p className="text-sm text-error-primary">{error}</p>}
    </div>
  );
}

function CustomersCard() {
  const { customer, customers, setCustomers } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState<MyCustomer | null>(null);
  const [renaming, setRenaming] = useState<MyCustomer | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    if (!leaving) return;
    setBusy(true);
    setError(null);
    try {
      const { customers: left } = await customerApi.leave(leaving.id);
      setCustomers(left);
      setLeaving(null);
      // Leaving the one this login works in: pick, make or join another.
      if (leaving.id === customer?.id) navigate('/start', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Something went wrong. Try again.'));
      setLeaving(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title={t("Companies")}
      description={t("Companies you belong to.")}
      actions={
        <Button size="sm" color="secondary" onPress={() => setAdding(true)}>
          {t("New or join a company")}
        </Button>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <ul className="divide-y divide-secondary rounded-lg ring-1 ring-secondary">
        {customers.map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-primary">
              {c.name}
              {c.id === customer?.id && <span className="font-normal text-tertiary"> {t('(open now)')}</span>}
            </span>
            {c.is_admin && (
              <Badge type="pill-color" size="sm" color="brand">
                {t('Admin')}
              </Badge>
            )}
            {c.is_admin && (
              <Button size="sm" color="secondary" onPress={() => setRenaming(c)}>
                {t('Rename')}
              </Button>
            )}
            <Button size="sm" color="secondary-destructive" onPress={() => setLeaving(c)}>
              {t('Leave')}
            </Button>
          </li>
        ))}
      </ul>
      {adding && (
        <CustomerModal
          onClose={() => setAdding(false)}
          onOpened={() => {
            setAdding(false);
            navigate('/', { replace: true });
          }}
        />
      )}
      {renaming && (
        <RenameCustomerModal
          customer={renaming}
          onClose={() => setRenaming(null)}
          onRenamed={(list) => {
            setCustomers(list);
            setRenaming(null);
          }}
        />
      )}
      {leaving && (
        <ConfirmDialog
          title={t('Leave {name}?', { name: leaving.name })}
          message={t("You lose access. Rejoining needs a new invite code.")}
          confirmLabel={t('Leave')}
          busy={busy}
          onConfirm={leave}
          onCancel={() => setLeaving(null)}
        />
      )}
    </Panel>
  );
}

/** A customer's admins rename it; everyone in it sees the new name from their next load. */
function RenameCustomerModal({ customer, onClose, onRenamed }: { customer: MyCustomer; onClose: () => void; onRenamed: (customers: MyCustomer[]) => void }) {
  const [name, setName] = useState(customer.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { customers } = await customerApi.rename(customer.id, name.trim());
      onRenamed(customers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t('Rename {name}', { name: customer.name })} onClose={onClose} size="sm">
      <form onSubmit={onSubmit} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          <Input label={t('Name')} isRequired autoFocus value={name} onChange={setName} maxLength={120} />
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="sm" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="sm" type="submit" isLoading={busy} isDisabled={!name.trim() || name.trim() === customer.name} showTextWhileLoading>
            {t('Save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function PasswordCard() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const save = useSave();
  const mismatch = confirm !== '' && next !== confirm;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (mismatch) return;
    save.run(async () => {
      await api('/user/password', {
        method: 'PUT',
        body: JSON.stringify({ current_password: current, password: next, password_confirmation: confirm }),
      });
      setCurrent('');
      setNext('');
      setConfirm('');
    });
  }

  return (
    <form onSubmit={onSubmit}>
      <Panel
        title={t("Password")}
        description={t("Changing it signs you out on other devices.")}
        actions={
          <>
            {save.done && <Saved>{t("Password changed")}</Saved>}
            <Button size="sm" type="submit" isLoading={save.busy} showTextWhileLoading isDisabled={!current || !next || !confirm || mismatch}>
              {t("Change password")}
            </Button>
          </>
        }
      >
        {save.error && (
          <div className="mb-4">
            <Alert>{save.error}</Alert>
          </div>
        )}
        <div className="divide-y divide-secondary">
          <SettingRow title={t("Current password")}>
            <Input
              aria-label={t("Current password")}
              size="sm"
              type="password"
              isRequired
              value={current}
              onChange={setCurrent}
              isInvalid={!!save.fe('current_password')}
              hint={save.fe('current_password')}
              autoComplete="current-password"
            />
          </SettingRow>
          {/* The new one and its confirmation side by side (one above the other on a phone). */}
          <SettingRow title={t("New password")} hint={t("At least 8 characters.")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                aria-label={t("New password")}
                placeholder={t("New password")}
                size="sm"
                type="password"
                isRequired
                value={next}
                onChange={setNext}
                isInvalid={!!save.fe('password')}
                hint={save.fe('password')}
                autoComplete="new-password"
              />
              <Input
                aria-label={t("Confirm new password")}
                placeholder={t("Confirm new password")}
                size="sm"
                type="password"
                isRequired
                value={confirm}
                onChange={setConfirm}
                isInvalid={mismatch}
                hint={mismatch ? t("The passwords don't match.") : undefined}
                autoComplete="new-password"
              />
            </div>
          </SettingRow>
        </div>
      </Panel>
    </form>
  );
}

/** Light, dark or as the system is, the size and the theme: each saved as soon as it is picked. */
function AppearanceCard() {
  const { list, mode, themeId, size, choose, dark } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = themeId ?? list?.default_id ?? null;
  const forced = list?.themes.find((item) => item.id === picked)?.theme.mode;

  async function pick(nextMode: 'light' | 'dark' | null, nextTheme: number | null, nextSize: UiSize = size) {
    setBusy(true);
    setError(null);
    try {
      await choose(nextMode, nextTheme, nextSize);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("This could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t("Appearance")} description={t("How the app looks for you.")}>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <SettingRow title={t("Light or dark")}>
          <ButtonGroup
            size="sm"
            aria-label={t("Light or dark")}
            selectionMode="single"
            disallowEmptySelection
            isDisabled={busy}
            selectedKeys={[mode ?? 'system']}
            onSelectionChange={(keys) => {
              const k = [...keys][0];
              void pick(k === 'light' || k === 'dark' ? k : null, themeId);
            }}
          >
            <ButtonGroupItem id="system" iconLeading={Monitor01}>{t("System")}</ButtonGroupItem>
            <ButtonGroupItem id="light" iconLeading={Sun}>{t("Light")}</ButtonGroupItem>
            <ButtonGroupItem id="dark" iconLeading={Moon01}>{t("Dark")}</ButtonGroupItem>
          </ButtonGroup>
          {forced && forced !== 'any' && <p className="text-sm text-tertiary">{t('Your theme is always {mode}.', { mode: t(forced) })}</p>}
        </SettingRow>

        <SettingRow title={t("Text size")} hint={t("Scales text, buttons and spacing.")}>
          <ButtonGroup
            size="sm"
            aria-label={t("Text size")}
            selectionMode="single"
            disallowEmptySelection
            isDisabled={busy}
            selectedKeys={[size]}
            onSelectionChange={(keys) => {
              const k = [...keys][0];
              if (k === 'sm' || k === 'md' || k === 'lg') void pick(mode, themeId, k);
            }}
          >
            <ButtonGroupItem id="sm">{t("Small")}</ButtonGroupItem>
            <ButtonGroupItem id="md">{t("Medium")}</ButtonGroupItem>
            <ButtonGroupItem id="lg">{t("Large")}</ButtonGroupItem>
          </ButtonGroup>
        </SettingRow>

        <SettingRow title={t("Theme")} hint={t("Some apps use their own theme.")} wide>
          {!list ? (
            <div className="h-24 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />
          ) : list.themes.length === 0 ? (
            <p className="text-sm text-tertiary">{t("There are no themes yet. An admin can add them as Theme metas.")}</p>
          ) : (
            <ChoiceCarousel label={t("Theme")}>
              {list.themes.map((item) => {
                const on = picked === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={busy}
                    onClick={() => !on && pick(mode, item.id === list.default_id ? null : item.id)}
                    className={cx(
                      'w-38 shrink-0 rounded-xl p-1.5 text-left ring-1 outline-focus-ring focus-visible:outline-2 disabled:opacity-60',
                      on ? 'ring-2 ring-brand' : 'ring-secondary hover:bg-primary_hover',
                    )}
                  >
                    <ThemeSwatch theme={item.theme} dark={dark} />
                    <span className="flex items-center gap-1 px-1 pt-1.5 text-sm font-medium text-primary">
                      <span className="flex-1 truncate">{item.name}</span>
                      {on && <CheckCircle className="size-4 shrink-0 text-fg-brand-primary" aria-hidden="true" />}
                    </span>
                    <span className="block px-1 pb-0.5 text-xs text-tertiary">
                      {item.id === list.default_id ? t("Default") : item.theme.mode === 'dark' ? t("Always dark") : item.theme.mode === 'light' ? t("Always light") : ' '}
                    </span>
                  </button>
                );
              })}
            </ChoiceCarousel>
          )}
        </SettingRow>
      </div>
    </Panel>
  );
}

/** How forms behave for this user (users.preferences), saved as soon as it is switched. */
function FormsCard() {
  const { user, updateUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function set(formSavedNotice: boolean) {
    await save({ form_saved_notice: formSavedNotice });
  }

  async function save(prefs: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      updateUser(await api<User>('/user/preferences', { method: 'PUT', body: JSON.stringify(prefs) }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("This could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t("Forms")} description={t("What a form shows after it is saved.")}>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <SettingRow
          title={t("Show a saved message in the form")}
          hint={t("A green note at the top after each save.")}
        >
          <Toggle
            aria-label={t("Show a saved message in the form")}
            label={user?.preferences?.form_saved_notice ? t('On') : t('Off')}
            isSelected={!!user?.preferences?.form_saved_notice}
            isDisabled={busy}
            onChange={(v) => void set(v)}
          />
        </SettingRow>
        <SettingRow title={t('Date format')} hint={t('How every date field writes dates.')}>
          <NativeSelect
            aria-label={t('Date format')}
            value={user?.preferences?.date_format ?? 'auto'}
            disabled={busy}
            onChange={(e) => void save({ date_format: e.target.value })}
            options={DATE_FORMATS.map((f) => ({ value: f, label: f === 'auto' ? t('Browser default') : f }))}
          />
        </SettingRow>
        <SettingRow title={t('Time format')} hint={t('How every time field writes times.')}>
          <NativeSelect
            aria-label={t('Time format')}
            value={user?.preferences?.time_format ?? 'auto'}
            disabled={busy}
            onChange={(e) => void save({ time_format: e.target.value })}
            options={TIME_FORMATS.map((f) => ({ value: f, label: f === 'auto' ? t('Browser default') : f === '24h' ? t('24-hour (14:30)') : t('12-hour (2:30 PM)') }))}
          />
        </SettingRow>
      </div>
    </Panel>
  );
}

/** The language screens show names and labels in; saved as soon as it is picked. */
function LanguageCard() {
  const { user, updateUser } = useAuth();
  const [languages, setLanguages] = useState<Language[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    languageApi.list().then(
      (r) => {
        setLanguages(r.languages.filter((l) => l.is_active));
        setCurrent(r.current);
      },
      () => setLanguages([]),
    );
  }, []);

  async function pick(value: string) {
    if (!user) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const saved = await languageApi.mine(value || null);
      updateUser({ ...user, locale: saved.locale });
      const now = await languageApi.list();
      setCurrent(now.current);
      document.documentElement.lang = now.current;
      // Screens load their definitions again, in the new language.
      clearRenderCache();
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("This could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  const browser = languages?.find((l) => l.code === current)?.name;
  return (
    <Panel title={t("Language")} description={t("Language for screens, fields and buttons.")}>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        <SettingRow title={t("Language")} hint={t("The app's own menus and buttons follow it too.")}>
          {!languages ? (
            <div className="h-10 animate-pulse rounded-lg bg-secondary motion-reduce:animate-none" />
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-full sm:w-72">
                <NativeSelect
                  aria-label={t("Language")}
                  size="sm"
                  disabled={busy}
                  value={user?.locale ?? ''}
                  onChange={(e) => void pick(e.target.value)}
                  options={[
                    { value: '', label: !user?.locale && browser ? t('As my browser is ({language})', { language: browser }) : t('As my browser is') },
                    ...languages.map((l) => ({ value: l.code, label: l.name })),
                  ]}
                />
              </div>
              {done && <Saved>{t("Saved")}</Saved>}
            </div>
          )}
        </SettingRow>
      </div>
    </Panel>
  );
}

const KEY_SOURCES: Record<NonNullable<MyAiKey["uses"]>["source"], string> = {
  user: "Your own key",
  company: "Your company’s key",
  platform: "The app’s key",
};

const AI_PROVIDERS: { value: AiProvider; label: string }[] = [
  { value: "claude", label: "Claude" },
  {
    value: "openai_compatible",
    label: "OpenAI-compatible (OpenAI, Mistral, OpenRouter, Gemini…)",
  },
];

/**
 * The person's own AI key for the assistant: Claude, or any OpenAI-compatible server with its
 * model. Kept with them in every company and used before the company's key. Checked with the AI's
 * server before it is kept; only its last four characters are ever shown.
 */
function AiKeyCard() {
  const { refreshAccess } = useAuth();
  const [state, setState] = useState<MyAiKey | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [provider, setProvider] = useState<AiProvider>("claude");
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("");
  const [removing, setRemoving] = useState(false);
  const save = useSave();

  function show(next: MyAiKey) {
    setState(next);
    if (next.mine) {
      setProvider(next.mine.provider);
      if (next.mine.base_url) setBaseUrl(next.mine.base_url);
      setModel(next.mine.model ?? "");
    }
  }

  useEffect(() => {
    myAiKeyApi
      .get()
      .then(show, (err) =>
        setLoadError(
          err instanceof ApiError ? err.message : t("That did not work."),
        ),
      );
  }, []);

  const mine = state?.mine;
  const compatible = provider === "openai_compatible";
  // A saved key of the same kind can stay: only the address or model changes.
  const keepsKey = mine?.provider === provider;
  const changed =
    !!key.trim() ||
    (compatible &&
      (!keepsKey ||
        baseUrl !== (mine?.base_url ?? "") ||
        model !== (mine?.model ?? "")));
  const ready =
    changed &&
    (key.trim() !== "" || keepsKey || compatible) &&
    (!compatible || (baseUrl.trim() !== "" && model.trim() !== ""));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void save.run(async () => {
      show(
        await myAiKeyApi.save({
          provider,
          api_key: key.trim(),
          ...(compatible
            ? { base_url: baseUrl.trim(), model: model.trim() }
            : {}),
        }),
      );
      setKey("");
      await refreshAccess();
    });
  }

  async function remove() {
    await myAiKeyApi.remove();
    setRemoving(false);
    setKey("");
    show(await myAiKeyApi.get());
    await refreshAccess();
  }

  const uses = state?.uses;
  const usesLabel = uses
    ? `${t(KEY_SOURCES[uses.source])} · ${uses.provider === "claude" ? "Claude" : (uses.model ?? t("OpenAI-compatible"))}`
    : t("No key: the assistant is off for you.");
  return (
    <form onSubmit={onSubmit}>
      <Panel
        title={t("AI assistant")}
        description={t(
          "Use your own AI key: Claude, or any OpenAI-compatible service. Without one, the assistant uses your company’s key.",
        )}
        actions={
          <>
            {save.done && <Saved>{t("Key saved")}</Saved>}
            <SaveButton
              size="sm"
              type="submit"
              isDisabled={!ready}
              isLoading={save.busy}
              showTextWhileLoading
            >
              {mine ? t("Save changes") : t("Save key")}
            </SaveButton>
          </>
        }
      >
        {(loadError || save.error) && (
          <div className="mb-4">
            <Alert>{loadError ?? save.error}</Alert>
          </div>
        )}
        <div className="divide-y divide-secondary">
          <SettingRow
            title={t("The assistant uses")}
            hint={t("Your own key first, then your company’s.")}
          >
            {state === null ? (
              <div
                aria-busy="true"
                className="h-6 w-40 animate-pulse rounded-md bg-secondary motion-reduce:animate-none"
              />
            ) : (
              <p className="text-sm font-medium text-primary">{usesLabel}</p>
            )}
          </SettingRow>
          {mine && (
            <SettingRow title={t("Your key")}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm text-secondary">
                  {mine.last4 ? `…${mine.last4}` : t("No key needed")}
                </span>
                <Button
                  size="sm"
                  color="link-destructive"
                  onPress={() => setRemoving(true)}
                >
                  {t("Remove")}
                </Button>
              </div>
              {mine.last_error ? (
                <p className="mt-1 text-xs text-error-primary">
                  {mine.last_error}
                </p>
              ) : (
                mine.last_used_at && (
                  <p className="mt-1 text-xs text-tertiary">
                    {t("Last worked {date}", {
                      date: new Date(mine.last_used_at).toLocaleString(
                        formatLocale(),
                      ),
                    })}
                  </p>
                )
              )}
            </SettingRow>
          )}
          <SettingRow title={t("AI")}>
            <NativeSelect
              aria-label={t("AI")}
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value as AiProvider);
                save.reset();
              }}
              options={AI_PROVIDERS.map((p) => ({
                value: p.value,
                label: t(p.label),
              }))}
            />
          </SettingRow>
          {compatible && (
            <>
              <SettingRow
                title={t("Server address")}
                hint={t(
                  "A public https address, e.g. https://api.openai.com/v1, https://api.mistral.ai/v1, https://openrouter.ai/api/v1.",
                )}
              >
                <Input
                  aria-label={t("Server address")}
                  name="ai-server-address"
                  autoComplete="off"
                  value={baseUrl}
                  onChange={(v) => {
                    setBaseUrl(v);
                    save.reset();
                  }}
                  placeholder="https://api.openai.com/v1"
                  isInvalid={!!save.fe("base_url")}
                  hint={save.fe("base_url")}
                />
              </SettingRow>
              <SettingRow
                title={t("Model")}
                hint={t(
                  "The model’s name on that server. It must support tool (function) calling.",
                )}
              >
                <Input
                  aria-label={t("Model")}
                  name="ai-model"
                  autoComplete="off"
                  value={model}
                  onChange={(v) => {
                    setModel(v);
                    save.reset();
                  }}
                  placeholder="gpt-…"
                  isInvalid={!!save.fe("model")}
                  hint={save.fe("model")}
                />
              </SettingRow>
            </>
          )}
          <SettingRow
            title={keepsKey ? t("New key") : t("API key")}
            hint={
              compatible
                ? t("From your AI service’s account. Usage is billed to it.")
                : t(
                    "Make one at console.anthropic.com → API keys. Usage is billed to that account.",
                  )
            }
          >
            <Input
              aria-label={t("API key")}
              type="password"
              // Not a login: keeps the browser from filling the email into the fields above.
              autoComplete="new-password"
              value={key}
              onChange={(v) => {
                setKey(v);
                save.reset();
              }}
              placeholder={
                keepsKey
                  ? t("Saved — type to replace")
                  : compatible
                    ? "sk-…"
                    : "sk-ant-…"
              }
              isInvalid={!!save.fe("api_key")}
              hint={save.fe("api_key")}
            />
          </SettingRow>
        </div>
      </Panel>
      {removing && (
        <ConfirmDialog
          title={t("Remove your API key?")}
          message={t(
            "The assistant goes back to your company’s key, if it has one.",
          )}
          confirmLabel={t("Remove key")}
          onConfirm={remove}
          onCancel={() => setRemoving(false)}
        />
      )}
    </form>
  );
}
