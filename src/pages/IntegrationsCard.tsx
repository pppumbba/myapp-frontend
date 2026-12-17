import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Bank, Brush01, CreditCard02, Edit01, Inbox01, LinkExternal01, Mail01, MessageChatCircle, MessageTextSquare01, Plus, PuzzlePiece01, ReceiptCheck, SearchLg, Send01, Stars02, Table, Trash01 } from '@untitledui/icons';
import type { FC, SVGProps } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from '../lib/notices';
import { ApiError } from '../lib/api';
import { integrationsApi, type Integration, type IntegrationProvider } from '../lib/integrationsApi';
import { formatLocale } from '../lib/dateFormat';
import { accessApi, type Role } from '../lib/accessApi';
import { Alert } from '../components/ui';
import { ConfirmDialog, Modal } from '../components/Modal';
import { Badge } from '@/components/base/badges/badges';
import { Dropdown } from '@/components/base/dropdown/dropdown';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { TextArea } from '@/components/base/textarea/textarea';
import { Toggle } from '@/components/base/toggle/toggle';
import { LIST_HEIGHT } from './AccessListPages';
import { useFitHeight } from '../components/AccessLooks';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

import { SkeletonCard } from '@/components/Skeletons';
const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** What each kind is for, in the order the Add list shows them. */
const KINDS: { kind: IntegrationProvider['kind']; label: string }[] = [
  { kind: 'chat', label: 'Chat' },
  { kind: 'sms', label: 'Text messages' },
  { kind: 'email', label: 'Email' },
  { kind: 'sheets', label: 'Spreadsheets' },
  { kind: 'ai', label: 'AI assistant' },
  { kind: 'bank', label: 'Banks' },
  { kind: 'payment', label: 'Payments' },
  { kind: 'receipt', label: 'Receipts' },
  { kind: 'inbox', label: 'Inbox' },
  { kind: 'design', label: 'Design' },
];

const KIND_ICONS: Record<string, FC<SVGProps<SVGSVGElement>>> = {
  chat: MessageChatCircle,
  sms: MessageTextSquare01,
  email: Mail01,
  sheets: Table,
  ai: Stars02,
  bank: Bank,
  payment: CreditCard02,
  receipt: ReceiptCheck,
  inbox: Inbox01,
  design: Brush01,
};

/** Each service's own logo (src/assets/integrations, named by provider key), taken from its own website. */
const LOGOS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../assets/integrations/*.{png,svg}', { eager: true, import: 'default' })).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]),
);

/** The service's logo, or for one without (own gateways, generic senders) its kind's icon on a tile. */
function KindTile({ kind, provider }: { kind?: string; provider?: string }) {
  const logo = provider ? LOGOS[provider] : undefined;
  if (logo) {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-secondary dark:ring-0" aria-hidden="true">
        <img src={logo} alt="" className="size-8 rounded-md object-contain" loading="lazy" />
      </span>
    );
  }
  const Icon = (kind && KIND_ICONS[kind]) || PuzzlePiece01;
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-primary_alt text-fg-brand-secondary ring-1 ring-secondary" aria-hidden="true">
      <Icon className="size-5" />
    </span>
  );
}

/** Kinds where every one switched on is used (not just the first). */
const MANY = new Set<IntegrationProvider['kind']>(['chat', 'bank', 'design']);

const when = (iso: string) => new Date(iso).toLocaleString(formatLocale());

/**
 * The company's integrations with outside services (backend: App\Support\Integrations). Each is
 * switched on or off, edited, tried with a real test message, or removed. Its own SMS gateway and
 * email sender take over from the platform's while switched on.
 */
export function IntegrationsCard() {
  // Down to the bottom of the window, like the other User management lists.
  const fit = useFitHeight<HTMLElement>();
  const [providers, setProviders] = useState<IntegrationProvider[]>([]);
  const [integrations, setIntegrations] = useState<Integration[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<IntegrationProvider['kind'] | null>(null);
  const [editing, setEditing] = useState<{ provider: IntegrationProvider; integration: Integration | null } | null>(null);
  const [testing, setTesting] = useState<Integration | null>(null);
  const [removing, setRemoving] = useState<Integration | null>(null);
  const [busy, setBusy] = useState(false);

  const byKey = useMemo(() => new Map(providers.map((p) => [p.key, p])), [providers]);
  const load = () =>
    integrationsApi.list().then(
      (r) => {
        setProviders(r.providers);
        setIntegrations(r.integrations);
      },
      (err) => setError(message(err, t('Integrations could not be loaded.'))),
    );
  useEffect(() => {
    void load();
  }, []);

  // Back from Canva's sign-in: say how it went, then drop it from the address.
  const [search, setSearch] = useSearchParams();
  useEffect(() => {
    const connected = search.get('connected');
    const failed = search.get('connect_error');
    if (!connected && !failed) return;
    if (connected) toast(t('Connected to Canva.'));
    else setError(failed);
    setSearch({}, { replace: true });
  }, [search, setSearch]);

  async function connect(i: Integration) {
    setBusy(true);
    setError(null);
    try {
      window.location.assign((await integrationsApi.connect(i.id)).url);
    } catch (err) {
      setError(message(err, t('That did not work.')));
      setBusy(false);
    }
  }

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
    } catch (err) {
      setError(message(err, t('That did not work.')));
    } finally {
      setBusy(false);
    }
  }

  // One of each group is used at a time, the first switched on: one email sender, one general SMS
  // gateway, and one of each Mongolian operator beside it (for that operator's numbers).
  const inUse = useMemo(() => {
    const used = new Set<number>();
    const seen = new Set<string>();
    for (const i of integrations ?? []) {
      const provider = byKey.get(i.provider);
      if (!i.is_active || !provider || MANY.has(provider.kind) || seen.has(provider.group)) continue;
      seen.add(provider.group);
      used.add(i.id);
    }
    return used;
  }, [integrations, byKey]);

  const q = query.trim().toLowerCase();
  const kindLabel = (kind: string) => t(KINDS.find((k) => k.kind === kind)?.label ?? kind);
  const shows = (p: IntegrationProvider | undefined, name = '') =>
    (!kind || p?.kind === kind) && (!q || [name, p?.label ?? '', p ? t(p.description) : '', p ? kindLabel(p.kind) : ''].some((x) => x.toLowerCase().includes(q)));
  const connected = (integrations ?? []).filter((i) => shows(byKey.get(i.provider), i.name));
  const available = KINDS.flatMap((k) => providers.filter((p) => p.kind === k.kind)).filter((p) => shows(p));
  const countOf = (key: string) => (integrations ?? []).filter((i) => i.provider === key).length;
  const kinds = KINDS.filter((k) => providers.some((p) => p.kind === k.kind));

  return (
    <section ref={fit.ref} style={fit.height ? { height: fit.height } : undefined} className={`flex flex-col overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] dark:ring-0 ${LIST_HEIGHT}`} aria-label={t('Integrations')}>
      <div className="flex shrink-0 flex-col gap-3 border-b border-secondary px-4 py-3 sm:px-5 lg:flex-row lg:items-center">
        <div className="w-full lg:w-64">
          <Input aria-label={t('Search integrations')} placeholder={t('Search integrations')} size="sm" icon={SearchLg} value={query} onChange={setQuery} />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Kind')}>
          {[{ kind: null, label: 'All' }, ...kinds].map((k) => (
            <button
              key={k.kind ?? 'all'}
              type="button"
              aria-pressed={kind === k.kind}
              onClick={() => setKind(k.kind)}
              className={cx(
                'rounded-md px-2 py-1 text-xs font-medium ring-1 outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
                kind === k.kind ? 'bg-brand-primary_alt text-brand-secondary ring-brand' : 'text-tertiary ring-secondary hover:bg-primary_hover',
              )}
            >
              {t(k.label)}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-6 overflow-auto px-4 py-4 sm:px-5">
        {error && <Alert>{error}</Alert>}
        {integrations === null ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
            {Array.from({ length: 6 }, (_, n) => (
              <SkeletonCard key={n} className="h-36" />
            ))}
          </div>
        ) : (
          <>
            {connected.length > 0 && (
              <div>
                <h3 className="mb-3 text-sm font-semibold text-secondary">{t('Connected')}</h3>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {connected.map((i) => {
                    const provider = byKey.get(i.provider);
                    const otherInUse = provider && !MANY.has(provider.kind) && i.is_active && !inUse.has(i.id);
                    return (
                      <li key={i.id} className="flex flex-col rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] dark:ring-0">
                        <div className="flex items-center gap-3">
                          <KindTile kind={provider?.kind} provider={i.provider} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-primary">{i.name}</p>
                            <p className="truncate text-xs text-tertiary">{!provider ? i.provider : i.name === provider.label ? kindLabel(provider.kind) : provider.label}</p>
                          </div>
                          <Toggle aria-label={t('{name} on', { name: i.name })} size="sm" isDisabled={busy} isSelected={i.is_active} onChange={(on) => run(() => integrationsApi.update(i.id, { is_active: on }))} />
                          <Dropdown.Root>
                            <Dropdown.DotsButton aria-label={t('Actions for {name}', { name: i.name })} />
                            <Dropdown.Popover className="w-52">
                              <Dropdown.Menu
                                disabledKeys={busy ? ['connect', 'test'] : []}
                                onAction={(key) => {
                                  if (key === 'connect') void connect(i);
                                  else if (key === 'test') setTesting(i);
                                  else if (key === 'edit' && provider) setEditing({ provider, integration: i });
                                  else if (key === 'remove') setRemoving(i);
                                }}
                              >
                                <Dropdown.Section aria-label={t('Actions')}>
                                  {i.provider === 'canva' ? <Dropdown.Item id="connect" icon={LinkExternal01} label={i.settings.connected_as ? t('Reconnect') : t('Connect to Canva')} /> : null}
                                  {provider ? <Dropdown.Item id="test" icon={Send01} label={t('Test')} /> : null}
                                  {provider ? <Dropdown.Item id="edit" icon={Edit01} label={t('Edit')} /> : null}
                                </Dropdown.Section>
                                <Dropdown.Separator />
                                <Dropdown.Section aria-label={t('Remove')}>
                                  <Dropdown.Item id="remove" icon={Trash01} label={t('Remove')} />
                                </Dropdown.Section>
                              </Dropdown.Menu>
                            </Dropdown.Popover>
                          </Dropdown.Root>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-tertiary">
                          {inUse.has(i.id) && (
                            <Badge size="sm" type="pill-color" color="brand">
                              {t('In use')}
                            </Badge>
                          )}
                          {!i.is_active && (
                            <Badge size="sm" type="pill-color" color="gray">
                              {t('Off')}
                            </Badge>
                          )}
                          {otherInUse && <span>{t('Not used: another one of this kind is on')}</span>}
                          {i.settings.client_email && <span className="break-all">{t('Share sheets with {email}', { email: i.settings.client_email })}</span>}
                          {i.provider === 'canva' && <span>{i.settings.connected_as ? t('Connected as {name}', { name: i.settings.connected_as }) : t('Not connected yet')}</span>}
                          {i.last_error ? (
                            <span className="line-clamp-2 text-error-primary">{t('Failed {date}: {error}', { date: when(i.last_error_at ?? ''), error: i.last_error })}</span>
                          ) : (
                            i.last_used_at && <span>{t('Worked {date}', { date: when(i.last_used_at) })}</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <div>
              <h3 className="mb-3 text-sm font-semibold text-secondary">{t('Add a service')}</h3>
              {available.length === 0 ? (
                <p className="py-10 text-center text-sm text-tertiary">{t('Nothing matches.')}</p>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {available.map((p) => {
                    const count = countOf(p.key);
                    return (
                      <li key={p.key} className="group flex flex-col rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)] dark:ring-0">
                        <div className="flex items-center gap-3">
                          <KindTile kind={p.kind} provider={p.key} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-primary">{p.label}</p>
                            <p className="truncate text-xs text-tertiary">{count > 0 ? t('{kind}, {n} connected', { kind: kindLabel(p.kind), n: count }) : kindLabel(p.kind)}</p>
                          </div>
                          {/* Shown on hover or keyboard focus; always on touch screens, which have no hover. */}
                          <Button
                            size="sm"
                            color="secondary"
                            iconLeading={Plus}
                            aria-label={t('Add {name}', { name: p.label })}
                            className="shrink-0 opacity-0 transition-opacity duration-100 ease-linear group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                            onPress={() => setEditing({ provider: p, integration: null })}
                          />
                        </div>
                        <p className="mt-3 line-clamp-3 text-sm text-tertiary">{t(p.description)}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
      {editing && (
        <IntegrationModal
          provider={editing.provider}
          integration={editing.integration}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            void load();
            // A new one: try it straight away.
            if (!editing.integration) setTesting(saved);
          }}
        />
      )}
      {testing && byKey.get(testing.provider) && (
        <TestModal integration={testing} provider={byKey.get(testing.provider)!} onClose={() => setTesting(null)} onTried={() => void load()} />
      )}
      {removing && (
        <ConfirmDialog
          title={t('Remove {name}?', { name: removing.name })}
          message={t('Its keys are deleted. Anything set to use it stops sending until another one is set up.')}
          confirmLabel={t('Remove integration')}
          busy={busy}
          onConfirm={() => run(() => integrationsApi.remove(removing.id)).then(() => setRemoving(null))}
          onCancel={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

/** Adds or edits one integration: its name and the provider's fields. Saved secrets show as filled in and are kept unless typed over. */
function IntegrationModal({ provider, integration, onClose, onSaved }: { provider: IntegrationProvider; integration: Integration | null; onClose: () => void; onSaved: (saved: Integration) => void }) {
  const [name, setName] = useState(integration?.name ?? provider.label);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(provider.fields.filter((f) => f.type !== 'secret').map((f) => [f.key, integration?.settings[f.key] ?? f.default ?? ''])),
  );
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  // Roles, only for a connection that asks for one.
  const [roles, setRoles] = useState<Role[] | null>(null);
  const wantsRole = provider.fields.some((f) => f.type === 'role');
  useEffect(() => {
    if (wantsRole) accessApi.roles().then(setRoles, () => setRoles([]));
  }, [wantsRole]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const input = { name, settings: values, secrets: Object.fromEntries(Object.entries(secrets).filter(([, v]) => v.trim() !== '')) };
      onSaved(integration ? await integrationsApi.update(integration.id, input) : await integrationsApi.create({ ...input, provider: provider.key }));
    } catch (err) {
      setError(message(err, t('That did not work.')));
      setBusy(false);
    }
  }

  return (
    <Modal title={integration ? t('Edit {name}', { name: integration.name }) : provider.label} description={t(provider.description)} onClose={onClose} size="md">
      <form onSubmit={save} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          <Input label={t('Name')} isRequired value={name} onChange={setName} hint={t('Shown in this list and where it is picked.')} />
          {provider.fields.map((f) => {
            const help = f.help ? t(f.help) : undefined;
            if (f.type === 'secret') {
              const saved = !!integration?.secrets_set[f.key];
              return (
                <Input
                  key={f.key}
                  label={t(f.label)}
                  type="password"
                  autoComplete="new-password"
                  isRequired={f.required && !saved}
                  value={secrets[f.key] ?? ''}
                  onChange={(v) => setSecrets((s) => ({ ...s, [f.key]: v }))}
                  placeholder={saved ? t('Saved — type to replace') : f.placeholder}
                  hint={help}
                />
              );
            }
            const set = (v: string) => setValues((s) => ({ ...s, [f.key]: v }));
            if (f.type === 'select') {
              return <NativeSelect key={f.key} label={t(f.label)} value={values[f.key] ?? ''} onChange={(e) => set(e.target.value)} options={(f.options ?? []).map((o) => ({ value: o, label: o }))} hint={help} />;
            }
            if (f.type === 'role') {
              return <NativeSelect key={f.key} label={t(f.label)} value={values[f.key] ?? ''} onChange={(e) => set(e.target.value)} options={[{ value: '', label: t('—') }, ...(roles ?? []).map((r) => ({ value: String(r.id), label: r.name }))]} hint={help} />;
            }
            if (f.type === 'readonly') {
              return <Input key={f.key} label={t(f.label)} isReadOnly value={values[f.key] || t('Filled in when saved')} hint={help} />;
            }
            if (f.type === 'textarea') {
              return <TextArea key={f.key} label={t(f.label)} value={values[f.key] ?? ''} onChange={set} placeholder={f.placeholder} hint={help} rows={3} />;
            }
            return <Input key={f.key} label={t(f.label)} type={f.type === 'number' ? 'number' : 'text'} isRequired={f.required} value={values[f.key] ?? ''} onChange={set} placeholder={f.placeholder} hint={help} />;
          })}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="xs" type="submit" isLoading={busy} showTextWhileLoading>
            {integration ? t('Save') : t('Add')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Sends a real test message through the integration and says how it went, in the service's own words. */
function TestModal({ integration, provider, onClose, onTried }: { integration: Integration; provider: IntegrationProvider; onClose: () => void; onTried: () => void }) {
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      setResult({ ok: true, text: (await integrationsApi.test(integration.id, to.trim())).message });
    } catch (err) {
      setResult({ ok: false, text: message(err, t('That did not work.')) });
    } finally {
      setBusy(false);
      onTried();
    }
  }

  return (
    <Modal title={t('Test {name}', { name: integration.name })} description={provider.kind === 'sheets' ? t('Checks the key with Google, and that it can open a spreadsheet.') : provider.kind === 'bank' ? t('Signs in to the bank and lists your accounts. Nothing is changed.') : provider.kind === 'payment' ? t('Signs in to the payment gateway. No invoice is made.') : provider.kind === 'receipt' ? t('Asks PosAPI whether it runs and your company approved it. No receipt is issued.') : provider.kind === 'inbox' ? t('Checks the Page token with Meta. No message is sent.') : provider.kind === 'design' ? t('Signs in to check the connection. Nothing is changed.') : t('Sends a real message, so you can see it arrive.')} onClose={onClose} size="sm">
      <form onSubmit={send} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {provider.test_to && <Input label={t(provider.test_to.label)} autoFocus isRequired={provider.test_to.required} value={to} onChange={setTo} placeholder={provider.test_to.placeholder ? t(provider.test_to.placeholder) : undefined} />}
          {result &&
            (result.ok ? (
              <div role="status" className="rounded-xl bg-success-primary p-4 text-sm font-medium text-success-primary">
                {result.text}
              </div>
            ) : (
              <Alert>{result.text}</Alert>
            ))}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Close')}
          </Button>
          <Button size="xs" type="submit" iconLeading={Send01} isLoading={busy} showTextWhileLoading isDisabled={!!provider.test_to?.required && !to.trim()}>
            {provider.kind === 'sheets' || provider.kind === 'bank' || provider.kind === 'payment' || provider.kind === 'receipt' || provider.kind === 'inbox' || provider.kind === 'design' ? t('Check') : t('Send test')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
