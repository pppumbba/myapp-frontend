import { useEffect, useRef, useState } from 'react';
import { Upload01 } from '@untitledui/icons';
import { bankApi, bankMessage, type BankAccount, type BankImportMap, type BankImportPreview } from '../lib/bankApi';
import { formatLocale } from '../lib/dateFormat';
import { Alert } from '../components/ui';
import { Modal } from '../components/Modal';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

/** The columns a statement file can have, in the order they are picked. */
const FIELDS: { key: Exclude<keyof BankImportMap, 'header_row'>; label: string }[] = [
  { key: 'date', label: 'Date' },
  { key: 'time', label: 'Time' },
  { key: 'description', label: 'Description' },
  { key: 'credit', label: 'Money in' },
  { key: 'debit', label: 'Money out' },
  { key: 'amount', label: 'Amount (minus = money out)' },
  { key: 'balance', label: 'Balance' },
  { key: 'counterparty_name', label: 'Counterparty name' },
  { key: 'counterparty_account', label: 'Counterparty account' },
  { key: 'reference', label: 'Bank reference' },
];

const NEW = 'new';

const money = (amount: string | null) => (amount === null ? '' : Number(amount).toLocaleString(formatLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * Imports a bank's Excel or CSV statement into an account without a bank connection: the
 * header row and columns are guessed (or taken from the account's last file), shown with the
 * lines they read, and can be changed before importing.
 */
export function BankImportModal({ accounts, onClose, onImported }: { accounts: BankAccount[]; onClose: () => void; onImported: (message: string) => void }) {
  const fileAccounts = accounts.filter((a) => a.integration_id === null);
  const [accountId, setAccountId] = useState<string>(fileAccounts[0] ? String(fileAccounts[0].id) : NEW);
  const [bankName, setBankName] = useState('');
  const [number, setNumber] = useState('');
  const [currency, setCurrency] = useState('MNT');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BankImportPreview | null>(null);
  const [map, setMap] = useState<BankImportMap | null>(null);
  const [busy, setBusy] = useState<'read' | 'import' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The latest preview wins; earlier answers are dropped.
  const asked = useRef(0);

  async function read(f: File, m: BankImportMap | null) {
    const ask = ++asked.current;
    setBusy('read');
    setError(null);
    try {
      const p = await bankApi.importPreview(f, accountId === NEW ? undefined : Number(accountId), m ?? undefined);
      if (ask !== asked.current) return;
      setPreview(p);
      setMap(p.map);
    } catch (err) {
      if (ask === asked.current) setError(bankMessage(err, t('The file could not be read.')));
    } finally {
      if (ask === asked.current) setBusy(null);
    }
  }

  // A different account may have its own remembered columns.
  useEffect(() => {
    if (file) void read(file, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  function pick(f: File) {
    setFile(f);
    setPreview(null);
    void read(f, null);
  }

  function change(patch: Partial<BankImportMap>) {
    if (!map || !file) return;
    const next = { ...map, ...patch };
    // Another header row has other headers: the columns are guessed again.
    const fresh = patch.header_row !== undefined ? { header_row: patch.header_row } : next;
    setMap(fresh);
    void read(file, patch.header_row !== undefined ? null : fresh);
  }

  async function save() {
    if (!file || !map) return;
    setBusy('import');
    setError(null);
    try {
      const account = accountId === NEW ? { bank_name: bankName.trim(), account_number: number.trim(), currency: currency.trim().toUpperCase() } : { account_id: Number(accountId) };
      const r = await bankApi.importFile(file, map, account);
      onImported(t('{new} new lines imported of {lines} in the file; {matched} matched. Rows skipped: {skipped}.', { new: r.new, lines: r.lines, skipped: r.skipped, matched: r.matched }));
    } catch (err) {
      setError(bankMessage(err, t('That did not work.')));
      setBusy(null);
    }
  }

  const headers = preview?.headers ?? [];
  const canImport = !!file && !!map && !!preview?.total && (accountId !== NEW || (bankName.trim() !== '' && number.trim() !== '' && currency.trim().length === 3));

  return (
    <Modal title={t('Import statement file')} description={t('For banks without a connection: the Excel (.xlsx) or CSV statement downloaded from internet banking.')} onClose={onClose} size="xl">
      <div className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <NativeSelect
              label={t('Account')}
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              options={[...fileAccounts.map((a) => ({ value: String(a.id), label: `${a.bank_name ?? ''} ${a.account_number}`.trim() })), { value: NEW, label: t('New account…') }]}
            />
          </div>
          {accountId === NEW && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label={t('Bank')} isRequired value={bankName} onChange={setBankName} placeholder={t('XacBank')} />
              <Input label={t('Account number')} isRequired value={number} onChange={setNumber} />
              <Input label={t('Currency')} isRequired value={currency} onChange={setCurrency} maxLength={3} />
            </div>
          )}

          <label
            className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-secondary p-6 text-center hover:border-brand hover:bg-brand-primary_alt"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) pick(f);
            }}
          >
            <Upload01 className="size-6 text-fg-quaternary" aria-hidden="true" />
            <span className="text-sm font-semibold text-primary">
              {busy === 'read' && file ? t('Reading {name}…', { name: file.name }) : file ? file.name : t('Drop an .xlsx or .csv file here, or click to choose one')}
            </span>
            <span className="text-xs text-tertiary">{t('Old .xls files: open in Excel and save as .xlsx first.')}</span>
            <input type="file" accept=".xlsx,.csv" className="sr-only" aria-label={t('Statement file')} onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
          </label>

          {preview && map && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <NativeSelect
                  label={t('Header row')}
                  value={String(map.header_row)}
                  onChange={(e) => change({ header_row: Number(e.target.value) })}
                  options={preview.rows.map((r, i) => ({ value: String(i), label: `${i + 1}: ${r.filter(Boolean).join(' · ').slice(0, 60) || t('(empty)')}` }))}
                />
                {FIELDS.map((f) => (
                  <NativeSelect
                    key={f.key}
                    label={t(f.label)}
                    value={map[f.key] ?? ''}
                    onChange={(e) => change({ [f.key]: e.target.value || undefined })}
                    options={[{ value: '', label: t('—') }, ...headers.filter(Boolean).map((h) => ({ value: h, label: h }))]}
                  />
                ))}
              </div>

              <p className={cx('text-sm', preview.total ? 'text-secondary' : 'text-error-primary')}>
                {preview.total
                  ? t('{total} lines found. Rows skipped (totals, blank or unreadable): {skipped}.', { total: preview.total, skipped: preview.skipped })
                  : t('No lines found yet: pick the date and amount columns.')}
                {preview.problems.length > 0 && <span className="block text-xs text-tertiary">{preview.problems.join(' · ')}</span>}
              </p>
              {preview.lines.length > 0 && (
                <div className="overflow-auto rounded-lg ring-1 ring-secondary">
                  <table className="min-w-full text-sm">
                    <thead className="bg-secondary text-left text-xs text-tertiary">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t('Date')}</th>
                        <th className="px-3 py-2 font-medium">{t('Description')}</th>
                        <th className="px-3 py-2 font-medium">{t('Counterparty')}</th>
                        <th className="px-3 py-2 text-right font-medium">{t('Amount')}</th>
                        <th className="px-3 py-2 text-right font-medium">{t('Balance')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-secondary">
                      {preview.lines.map((l, i) => (
                        // The preview's lines have no ids; they never move.
                        <tr key={i}>
                          <td className="px-3 py-1.5 whitespace-nowrap text-tertiary tabular-nums">{l.posted_at}</td>
                          <td className="max-w-72 truncate px-3 py-1.5 text-primary" title={l.description ?? ''}>
                            {l.description}
                          </td>
                          <td className="max-w-48 truncate px-3 py-1.5 text-tertiary">{[l.counterparty_name, l.counterparty_account].filter(Boolean).join(' · ')}</td>
                          <td className={cx('px-3 py-1.5 text-right whitespace-nowrap tabular-nums', l.direction === 'in' ? 'text-success-primary' : 'text-primary')}>
                            {l.direction === 'in' ? '+' : '−'}
                            {money(l.amount)}
                          </td>
                          <td className="px-3 py-1.5 text-right whitespace-nowrap text-tertiary tabular-nums">{money(l.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="xs" isLoading={busy === 'import'} showTextWhileLoading isDisabled={!canImport || busy !== null} onPress={save}>
            {preview?.total ? t('Import {count} lines', { count: preview.total }) : t('Import')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
