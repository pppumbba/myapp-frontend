import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Edit01, Plus, Send01, Trash01 } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { integrationsApi, type Integration, type IntegrationProvider } from '../lib/integrationsApi';
import { formatLocale } from '../lib/dateFormat';
import { Alert, IconAction } from '../components/ui';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyArt } from '../components/EmptyArt';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { TextArea } from '@/components/base/textarea/textarea';
import { Toggle } from '@/components/base/toggle/toggle';
import { LIST_HEIGHT } from './AccessListPages';
import { useFitHeight } from '../components/AccessLooks';
import { t } from '@/i18n';

const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** What each kind is for, in the order the Add list shows them. */
const KINDS: { kind: IntegrationProvider['kind']; label: string }[] = [
  { kind: 'chat', label: 'Chat' },
  { kind: 'sms', label: 'Text messages' },
  { kind: 'email', label: 'Email' },
  { kind: 'sheets', label: 'Spreadsheets' },
  { kind: 'ai', label: 'AI assistant' },
  { kind: 'bank', label: 'Banks' },
];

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
  const [picking, setPicking] = useState(false);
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

  // Only one SMS gateway and one email sender are used at a time: the first switched on.
  const inUse = useMemo(() => {
    const used = new Set<number>();
    const seen = new Set<string>();
    for (const i of integrations ?? []) {
      const kind = byKey.get(i.provider)?.kind;
      if (!i.is_active || !kind || kind === 'chat' || kind === 'bank' || seen.has(kind)) continue;
      seen.add(kind);
      used.add(i.id);
    }
    return used;
  }, [integrations, byKey]);

  return (
    <section ref={fit.ref} style={fit.height ? { height: fit.height } : undefined} className={`flex flex-col overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary ${LIST_HEIGHT}`} aria-label={t('Integrations')}>
      <div className="flex shrink-0 justify-end border-b border-secondary px-4 py-3 sm:px-5">
        <Button size="sm" color="secondary" iconLeading={Plus} isDisabled={!providers.length} onPress={() => setPicking(true)}>
          {t('Add integration')}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-5">
        {error && (
          <div className="mb-3">
            <Alert>{error}</Alert>
          </div>
        )}
        {integrations?.length === 0 && (
          <div className="py-14 text-center">
            <EmptyArt kind="chat" className="mb-4" />
            <p className="text-md font-semibold text-primary">{t('No integrations yet')}</p>
            <p className="mt-1 text-sm text-tertiary">{t('Connect Telegram, Slack, your own SMS gateway, email sender, Google Sheets or your bank.')}</p>
          </div>
        )}
        <ul className="divide-y divide-secondary">
          {(integrations ?? []).map((i) => {
            const provider = byKey.get(i.provider);
            const otherInUse = provider && provider.kind !== 'chat' && provider.kind !== 'bank' && i.is_active && !inUse.has(i.id);
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium text-primary">
                    {i.name} {provider && i.name !== provider.label && <span className="font-normal text-tertiary">{provider.label}</span>}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-tertiary">
                    {provider && (
                      <Badge size="sm" type="pill-color" color="gray">
                        {t(KINDS.find((k) => k.kind === provider.kind)?.label ?? provider.kind)}
                      </Badge>
                    )}
                    {inUse.has(i.id) && (
                      <Badge size="sm" type="pill-color" color="brand">
                        {t('In use')}
                      </Badge>
                    )}
                    {otherInUse && <span>{t('Not used: another one of this kind is on')}</span>}
                    {i.settings.client_email && <span>{t('Share sheets with {email}', { email: i.settings.client_email })}</span>}
                    {i.last_error ? (
                      <span className="text-error-primary">{t('Failed {date}: {error}', { date: when(i.last_error_at ?? ''), error: i.last_error })}</span>
                    ) : (
                      i.last_used_at && <span>{t('Worked {date}', { date: when(i.last_used_at) })}</span>
                    )}
                  </div>
                </div>
                <Button size="sm" color="link-gray" iconLeading={Send01} isDisabled={busy || !provider} onPress={() => setTesting(i)}>
                  {t('Test')}
                </Button>
                <Toggle aria-label={t('{name} on', { name: i.name })} label={t('On')} size="sm" isDisabled={busy} isSelected={i.is_active} onChange={(on) => run(() => integrationsApi.update(i.id, { is_active: on }))} />
                {provider ? <IconAction icon={Edit01} label={t('Edit {name}', { name: i.name })} onPress={() => setEditing({ provider, integration: i })} /> : <span className="size-8" aria-hidden="true" />}
                <IconAction icon={Trash01} danger label={t('Remove {name}', { name: i.name })} onPress={() => setRemoving(i)} />
              </li>
            );
          })}
        </ul>
      </div>
      {picking && (
        <Modal title={t('Add integration')} description={t('Pick the service to connect.')} onClose={() => setPicking(false)} size="md">
          <div className="space-y-5">
            {KINDS.map(({ kind, label }) => {
              const list = providers.filter((p) => p.kind === kind);
              if (!list.length) return null;
              return (
                <div key={kind}>
                  <p className="mb-2 text-xs font-semibold tracking-wide text-tertiary uppercase">{t(label)}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {list.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => {
                          setPicking(false);
                          setEditing({ provider: p, integration: null });
                        }}
                        className="rounded-lg p-3 text-left ring-1 ring-secondary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2"
                      >
                        <p className="text-sm font-semibold text-primary">{p.label}</p>
                        <p className="mt-0.5 text-xs text-tertiary">{t(p.description)}</p>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Modal>
      )}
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
    <Modal title={t('Test {name}', { name: integration.name })} description={provider.kind === 'sheets' ? t('Checks the key with Google, and that it can open a spreadsheet.') : provider.kind === 'bank' ? t('Signs in to the bank and lists your accounts. Nothing is changed.') : t('Sends a real message, so you can see it arrive.')} onClose={onClose} size="sm">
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
            {provider.kind === 'sheets' || provider.kind === 'bank' ? t('Check') : t('Send test')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
