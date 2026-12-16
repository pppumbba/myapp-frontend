import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Edit01, LinkExternal01, Plus, RefreshCw01, Trash01 } from '@untitledui/icons';
import { Link } from 'react-router-dom';
import { ApiError } from '../../lib/api';
import { sheetSyncsApi, type SheetSync, type SheetSyncInput } from '../../lib/integrationsApi';
import { formatLocale } from '../../lib/dateFormat';
import type { Meta } from '../../lib/metaApi';
import { Alert, IconAction } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { EmptyArt } from '../../components/EmptyArt';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { useAuth } from '../../auth/AuthContext';
import { t } from '@/i18n';

type SheetsIntegration = { id: number; name: string; email: string | null };

const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
const when = (iso: string) => new Date(iso).toLocaleString(formatLocale());

const MODES: { value: SheetSync['mode']; label: string; hint: string }[] = [
  { value: 'replace', label: 'Replace the tab', hint: 'The tab is cleared and the grid written afresh each time.' },
  { value: 'append', label: 'Add below', hint: 'Each time, the grid’s rows go below the ones already there.' },
];
const SCHEDULES: { value: string; label: string }[] = [
  { value: '', label: 'Only when sent by hand' },
  { value: 'hourly', label: 'Every hour' },
  { value: 'daily', label: 'Every day' },
];

/**
 * A grid's Google Sheets syncs: its rows, as Excel export gives them, sent to a tab of a
 * spreadsheet by hand or every hour or day (backend: SheetSyncsController). A sync reads the grid
 * as whoever set it up last.
 */
export function SheetSyncsPanel({ meta }: { meta: Meta }) {
  const { isAdmin } = useAuth();
  const [integrations, setIntegrations] = useState<SheetsIntegration[] | null>(null);
  const [syncs, setSyncs] = useState<SheetSync[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<SheetSync | 'new' | null>(null);
  const [removing, setRemoving] = useState<SheetSync | null>(null);
  const [running, setRunning] = useState<number | null>(null);
  const [sent, setSent] = useState<{ id: number; text: string } | null>(null);

  const load = useCallback(
    () =>
      sheetSyncsApi.list(meta.id).then(
        (r) => {
          setIntegrations(r.integrations);
          setSyncs(r.syncs);
        },
        (err) => setError(message(err, t('The Google Sheets syncs could not be loaded.'))),
      ),
    [meta.id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function run(sync: SheetSync) {
    setRunning(sync.id);
    setSent(null);
    try {
      const r = await sheetSyncsApi.run(meta.id, sync.id);
      setSent({ id: sync.id, text: r.message });
    } catch {
      // The row shows the failure (last_error).
    } finally {
      setRunning(null);
      void load();
    }
  }

  const noIntegration = integrations !== null && integrations.length === 0;

  return (
    <section className="rounded-xl bg-primary shadow-md dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]" aria-label={t('Google Sheets')}>
      <div className="flex flex-col gap-3 border-b border-secondary px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-primary">{t('Google Sheets')}</h2>
          <p className="mt-0.5 max-w-prose text-sm text-tertiary">{t('Send the grid’s rows to a spreadsheet, by hand or every hour or day. It reads the grid as you see it.')}</p>
        </div>
        <Button size="sm" color="secondary" iconLeading={Plus} isDisabled={!integrations?.length} onPress={() => setEditing('new')}>
          {t('Add sync')}
        </Button>
      </div>
      <div className="px-4 py-4 sm:px-5">
        {error && (
          <div className="mb-3">
            <Alert>{error}</Alert>
          </div>
        )}
        {integrations === null && !error && <div aria-busy="true" className="h-10 animate-pulse rounded-lg bg-secondary motion-reduce:animate-none" />}
        {noIntegration && (
          <div className="py-8 text-center">
            <EmptyArt kind="table" size="sm" className="mb-3" />
            <p className="text-sm font-semibold text-primary">{t('Google Sheets isn’t connected')}</p>
            <p className="mt-1 text-sm text-tertiary">
              {isAdmin ? (
                <Link to="/admin/integrations" className="font-semibold text-brand-secondary hover:text-brand-secondary_hover">
                  {t('Connect it under Integrations')}
                </Link>
              ) : (
                t('An admin first connects it under User management → Integrations.')
              )}
            </p>
          </div>
        )}
        {!!integrations?.length && syncs.length === 0 && <p className="py-2 text-sm text-tertiary">{t('Not sent anywhere yet.')}</p>}
        <ul className="divide-y divide-secondary">
          {syncs.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-48 flex-1">
                <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                  {s.sheet_name}
                  <LinkExternal01 className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                  <span className="sr-only">{t('(opens Google Sheets)')}</span>
                </a>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-tertiary">
                  <Badge size="sm" type="pill-color" color="gray">
                    {t(MODES.find((m) => m.value === s.mode)?.label ?? s.mode)}
                  </Badge>
                  <Badge size="sm" type="pill-color" color={s.schedule ? 'brand' : 'gray'}>
                    {t(SCHEDULES.find((x) => x.value === (s.schedule ?? ''))?.label ?? '')}
                  </Badge>
                  {s.last_error ? (
                    <span className="text-error-primary">{t('Failed: {error}', { error: s.last_error })}</span>
                  ) : sent?.id === s.id ? (
                    <span className="text-success-primary">{sent.text}</span>
                  ) : (
                    s.last_synced_at && <span>{t('Sent {date}, {n} rows', { date: when(s.last_synced_at), n: s.last_rows ?? 0 })}</span>
                  )}
                </div>
              </div>
              <Button size="sm" color="link-gray" iconLeading={RefreshCw01} isLoading={running === s.id} showTextWhileLoading isDisabled={running !== null} onPress={() => run(s)}>
                {t('Send now')}
              </Button>
              <IconAction icon={Edit01} label={t('Edit sync to {name}', { name: s.sheet_name })} onPress={() => setEditing(s)} />
              <IconAction icon={Trash01} danger label={t('Remove sync to {name}', { name: s.sheet_name })} onPress={() => setRemoving(s)} />
            </li>
          ))}
        </ul>
      </div>
      {editing && integrations && (
        <SyncModal
          meta={meta}
          sync={editing === 'new' ? null : editing}
          integrations={integrations}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            void load().then(() => (editing === 'new' ? run(saved) : undefined));
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t('Stop sending to {name}?', { name: removing.sheet_name })}
          message={t('The spreadsheet keeps what was sent; nothing more goes to it.')}
          confirmLabel={t('Remove sync')}
          onConfirm={() =>
            sheetSyncsApi.remove(meta.id, removing.id).then(
              () => {
                setRemoving(null);
                void load();
              },
              (err) => {
                setRemoving(null);
                setError(message(err, t('That did not work.')));
              },
            )
          }
          onCancel={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

/** Adds or edits a sync: the spreadsheet's link, its tab, replace or add below, and how often. */
function SyncModal({ meta, sync, integrations, onClose, onSaved }: { meta: Meta; sync: SheetSync | null; integrations: SheetsIntegration[]; onClose: () => void; onSaved: (saved: SheetSync) => void }) {
  const [input, setInput] = useState<SheetSyncInput>(() => ({
    integration_id: sync?.integration_id ?? integrations[0].id,
    spreadsheet: sync?.url ?? '',
    sheet_name: sync?.sheet_name ?? (meta.label_name || meta.name).slice(0, 100),
    mode: sync?.mode ?? 'replace',
    schedule: sync?.schedule ?? null,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof SheetSyncInput>(k: K, v: SheetSyncInput[K]) => setInput((i) => ({ ...i, [k]: v }));
  const email = integrations.find((i) => i.id === input.integration_id)?.email;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(sync ? await sheetSyncsApi.update(meta.id, sync.id, input) : await sheetSyncsApi.create(meta.id, input));
    } catch (err) {
      setError(message(err, t('That did not work.')));
      setBusy(false);
    }
  }

  return (
    <Modal title={sync ? t('Edit sync') : t('Send to Google Sheets')} description={email ? t('Share the spreadsheet with {email} as an editor first.', { email }) : undefined} onClose={onClose} size="md">
      <form onSubmit={save} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          {integrations.length > 1 && (
            <NativeSelect label={t('Through')} value={String(input.integration_id)} onChange={(e) => set('integration_id', Number(e.target.value))} options={integrations.map((i) => ({ value: String(i.id), label: i.name }))} />
          )}
          <Input label={t('Spreadsheet link')} isRequired autoFocus value={input.spreadsheet} onChange={(v) => set('spreadsheet', v)} placeholder="https://docs.google.com/spreadsheets/d/…" />
          <Input label={t('Tab')} isRequired value={input.sheet_name} onChange={(v) => set('sheet_name', v)} hint={t('Made when the spreadsheet doesn’t have it.')} />
          <NativeSelect
            label={t('Each time')}
            value={input.mode}
            onChange={(e) => set('mode', e.target.value as SheetSync['mode'])}
            options={MODES.map((m) => ({ value: m.value, label: t(m.label) }))}
            hint={t(MODES.find((m) => m.value === input.mode)?.hint ?? '')}
          />
          <NativeSelect
            label={t('How often')}
            value={input.schedule ?? ''}
            onChange={(e) => set('schedule', (e.target.value || null) as SheetSync['schedule'])}
            options={SCHEDULES.map((s) => ({ value: s.value, label: t(s.label) }))}
            hint={t('Scheduled sends read the grid as you see it now.')}
          />
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="xs" type="submit" isLoading={busy} showTextWhileLoading>
            {sync ? t('Save') : t('Add and send')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
