import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { LinkBroken01, RefreshCw01, SearchLg, Trash01, Upload01 } from '@untitledui/icons';
import { bankApi, bankMessage, type BankAccount, type BankCandidate, type BankIntegration, type BankLine, type BankLineFilters, type BankRule } from '../lib/bankApi';
import type { Page } from '../lib/dataApi';
import { metaApi, type Meta } from '../lib/metaApi';
import { formatLocale } from '../lib/dateFormat';
import { Alert, IconAction } from '../components/ui';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyArt } from '../components/EmptyArt';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { Toggle } from '@/components/base/toggle/toggle';
import { PaginationCardMinimal } from '@/components/application/pagination/pagination';
import { Tab, TabList, TabPanel, Tabs } from '@/components/application/tabs/tabs';
import { LIST_HEIGHT } from './AccessListPages';
import { useFitHeight } from '../components/AccessLooks';
import { BankRulesPanel } from './BankRulesPanel';
import { BankImportModal } from './BankImportModal';
import { t } from '@/i18n';

const when = (iso: string | null) => (iso ? new Date(iso.replace(' ', 'T')).toLocaleString(formatLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const money = (amount: string | null, currency?: string | null) =>
  amount === null ? '—' : `${Number(amount).toLocaleString(formatLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${currency ? ` ${currency}` : ''}`;

/**
 * The Bank page (backend: BankController): statement lines read from the company's bank
 * integrations once a day, the accounts read, and the rules that match incoming money to records.
 */
export function BankCard() {
  const fit = useFitHeight<HTMLElement>();
  const [integrations, setIntegrations] = useState<BankIntegration[] | null>(null);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [rules, setRules] = useState<BankRule[]>([]);
  const [metas, setMetas] = useState<Meta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  // Bumped after reading or matching, so the statement reloads.
  const [version, setVersion] = useState(0);

  const load = () =>
    bankApi.overview().then(
      (r) => {
        setIntegrations(r.integrations);
        setAccounts(r.accounts);
        setRules(r.rules);
      },
      (err) => setError(bankMessage(err, t('The bank page could not be loaded.'))),
    );
  useEffect(() => {
    void load();
    // Screens with a table of their own: the ones a rule can mark paid.
    metaApi.list().then((list) => setMetas(list.filter((m) => m.table_name)), () => setMetas([]));
  }, []);

  async function readNow() {
    setReading(true);
    setError(null);
    setNotice(null);
    try {
      const r = await bankApi.read();
      setNotice(t('{accounts} accounts read: {lines} new lines, {matched} matched.', r) + (r.failed ? ` ${t('{failed} could not be read; see Accounts.', r)}` : ''));
      await load();
      setVersion((v) => v + 1);
    } catch (err) {
      setError(bankMessage(err, t('That did not work.')));
    } finally {
      setReading(false);
    }
  }

  const noBank = integrations !== null && integrations.length === 0 && accounts.length === 0;
  const importButton = (
    <Button size="sm" color="secondary" iconLeading={Upload01} isDisabled={integrations === null} onPress={() => setImporting(true)}>
      {t('Import file')}
    </Button>
  );
  const imported = (text: string) => {
    setImporting(false);
    setError(null);
    setNotice(text);
    void load();
    setVersion((v) => v + 1);
  };

  return (
    <section ref={fit.ref} style={fit.height ? { height: fit.height } : undefined} className={`flex flex-col overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary ${LIST_HEIGHT}`} aria-label={t('Bank')}>
      {noBank ? (
        <div className="py-14 text-center">
          <EmptyArt kind="card" className="mb-4" />
          <p className="text-md font-semibold text-primary">{t('No bank connected yet')}</p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-tertiary">{t('Connect Khan Bank, Golomt Bank or TDB under Integrations with the Corporate Gateway access the bank gives you, or import the statement file from any bank’s internet banking.')}</p>
          <div className="mt-4 flex items-center justify-center gap-4">
            {importButton}
            <Link to="/admin/integrations" className="text-sm font-semibold text-brand-secondary hover:underline">
              {t('Go to Integrations')}
            </Link>
          </div>
        </div>
      ) : (
        <Tabs className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-secondary px-4 py-3 sm:px-5">
            <TabList type="button-gray" size="sm" aria-label={t('Bank')}>
              <Tab id="lines" label={t('Statement')} />
              <Tab id="accounts" label={t('Accounts')} />
              <Tab id="rules" label={t('Matching rules')} />
            </TabList>
            <div className="flex gap-2">
              {importButton}
              {!!integrations?.length && (
                <Button size="sm" color="secondary" iconLeading={RefreshCw01} isLoading={reading} showTextWhileLoading onPress={readNow}>
                  {t('Read now')}
                </Button>
              )}
            </div>
          </div>
          {(error || notice) && (
            <div className="shrink-0 px-4 pt-4 sm:px-5">
              {error ? (
                <Alert>{error}</Alert>
              ) : (
                <div role="status" className="rounded-xl bg-success-primary p-3 text-sm font-medium text-success-primary">
                  {notice}
                </div>
              )}
            </div>
          )}
          <TabPanel id="lines" className="flex min-h-0 flex-1 flex-col">
            <StatementPanel accounts={accounts} rules={rules} metas={metas} version={version} onChanged={() => setVersion((v) => v + 1)} />
          </TabPanel>
          <TabPanel id="accounts" className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-5">
            <AccountsPanel integrations={integrations ?? []} accounts={accounts} onChanged={load} />
          </TabPanel>
          <TabPanel id="rules" className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-5">
            <BankRulesPanel rules={rules} metas={metas} onChanged={load} />
          </TabPanel>
        </Tabs>
      )}
      {importing && <BankImportModal accounts={accounts} onClose={() => setImporting(false)} onImported={imported} />}
    </section>
  );
}

/** The statement lines, newest first, with filters; incoming lines can be matched to a record or unmatched. */
function StatementPanel({ accounts, rules, metas, version, onChanged }: { accounts: BankAccount[]; rules: BankRule[]; metas: Meta[]; version: number; onChanged: () => void }) {
  const [filters, setFilters] = useState<BankLineFilters>({ account: '', direction: '', matched: '', search: '' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<BankLine> | null>(null);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matching, setMatching] = useState<BankLine | null>(null);
  const [undoing, setUndoing] = useState<number | null>(null);

  // Typing settles before the search is sent.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => (f.search === search ? f : { ...f, search }));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = () => {
    setFetching(true);
    return bankApi
      .lines({ ...filters, page })
      .then(setResult, (err) => setError(bankMessage(err, t('The statement could not be loaded.'))))
      .finally(() => setFetching(false));
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, page, version]);

  const ruleName = useMemo(() => new Map(rules.map((r) => [r.id, r.name])), [rules]);
  const metaName = useMemo(() => new Map(metas.map((m) => [m.id, m.name])), [metas]);
  const set = (patch: BankLineFilters) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  async function undo(line: BankLine) {
    setUndoing(line.id);
    try {
      await bankApi.unmatch(line.id);
      onChanged();
    } catch {
      // The error dialog has said why.
    } finally {
      setUndoing(null);
    }
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-end gap-3 px-4 py-3 sm:px-5">
        <div className="w-56">
          <Input aria-label={t('Search')} placeholder={t('Search description, amount…')} size="sm" icon={SearchLg} value={search} onChange={setSearch} />
        </div>
        <div className="w-48">
          <NativeSelect
            aria-label={t('Account')}
            size="sm"
            value={String(filters.account ?? '')}
            onChange={(e) => set({ account: e.target.value ? Number(e.target.value) : '' })}
            options={[{ value: '', label: t('All accounts') }, ...accounts.map((a) => ({ value: String(a.id), label: `${a.account_number}${a.name ? ` · ${a.name}` : ''}` }))]}
          />
          </div>
        <div className="w-48">
          <NativeSelect
            aria-label={t('Direction')}
            size="sm"
            value={filters.direction ?? ''}
            onChange={(e) => set({ direction: e.target.value as BankLineFilters['direction'] })}
            options={[
              { value: '', label: t('In and out') },
              { value: 'in', label: t('Money in') },
              { value: 'out', label: t('Money out') },
            ]}
          />
          </div>
        <div className="w-48">
          <NativeSelect
            aria-label={t('Matched')}
            size="sm"
            value={filters.matched ?? ''}
            onChange={(e) => set({ matched: e.target.value as BankLineFilters['matched'] })}
            options={[
              { value: '', label: t('Matched or not') },
              { value: 'no', label: t('Not matched') },
              { value: 'yes', label: t('Matched') },
            ]}
          />
          </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 sm:px-5">
        {error && <Alert>{error}</Alert>}
        {result?.data.length === 0 && (
          <div className="py-14 text-center">
            <EmptyArt kind="receipt" className="mb-4" />
            <p className="text-md font-semibold text-primary">{t('No statement lines')}</p>
            <p className="mt-1 text-sm text-tertiary">{t('Lines are read every morning. Press Read now to read them at once.')}</p>
          </div>
        )}
        <ul className="divide-y divide-secondary">
          {(result?.data ?? []).map((line) => (
            <li key={line.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="w-36 shrink-0 text-xs text-tertiary tabular-nums">
                <p>{when(line.posted_at)}</p>
                <p className="truncate">{line.account_number}</p>
              </div>
              <div className="min-w-48 flex-1">
                <p className="text-sm text-primary">{line.description || '—'}</p>
                {(line.counterparty_name || line.counterparty_account) && <p className="mt-0.5 text-xs text-tertiary">{[line.counterparty_name, line.counterparty_account].filter(Boolean).join(' · ')}</p>}
              </div>
              <p className={`w-36 shrink-0 text-right text-sm font-semibold tabular-nums ${line.direction === 'in' ? 'text-success-primary' : 'text-primary'}`}>
                {line.direction === 'in' ? '+' : '−'}
                {money(line.amount, line.currency)}
              </p>
              <div className="flex w-64 shrink-0 items-center justify-end gap-2">
                {line.matched_record_id !== null ? (
                  <>
                    <Badge size="sm" type="pill-color" color="success">
                      {t('{screen} #{id}', { screen: metaName.get(line.matched_meta_id ?? 0) ?? ruleName.get(line.matched_rule_id ?? 0) ?? t('Record'), id: String(line.matched_record_id) })}
                    </Badge>
                    <Button size="sm" color="link-gray" iconLeading={LinkBroken01} isLoading={undoing === line.id} onPress={() => undo(line)}>
                      {t('Undo')}
                    </Button>
                  </>
                ) : (
                  line.direction === 'in' && (
                    <Button size="sm" color="link-color" isDisabled={!rules.length} onPress={() => setMatching(line)}>
                      {t('Match…')}
                    </Button>
                  )
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
      {result && result.last_page > 1 && (
        <div className="shrink-0">
          <PaginationCardMinimal page={result.current_page} total={Math.max(1, result.last_page)} onPageChange={(p) => setPage(Math.max(1, p))} onRefresh={() => void load()} refreshing={fetching} />
        </div>
      )}
      {matching && (
        <MatchModal
          line={matching}
          rules={rules}
          onClose={() => setMatching(null)}
          onMatched={() => {
            setMatching(null);
            onChanged();
          }}
        />
      )}
    </>
  );
}

/** Matches one incoming line by hand: pick a rule, then one of its open records (the ones it suggests first). */
function MatchModal({ line, rules, onClose, onMatched }: { line: BankLine; rules: BankRule[]; onClose: () => void; onMatched: () => void }) {
  const active = rules.filter((r) => r.is_active);
  const [ruleId, setRuleId] = useState<number>((active[0] ?? rules[0])?.id ?? 0);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<BankCandidate[] | null>(null);
  const [picked, setPicked] = useState<number | string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ruleId) return;
    let stale = false;
    const timer = setTimeout(() => {
      bankApi.candidates(line.id, ruleId, search.trim()).then(
        (rows) => {
          if (stale) return;
          setFound(rows);
          setError(null);
          setPicked((p) => (p !== null && rows.some((r) => r.id === p) ? p : (rows.find((r) => r.suggested)?.id ?? null)));
        },
        (err) => !stale && setError(bankMessage(err, t('That did not work.'))),
      );
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [line.id, ruleId, search]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (picked === null) return;
    setBusy(true);
    setError(null);
    try {
      await bankApi.match(line.id, ruleId, picked);
      onMatched();
    } catch (err) {
      setError(bankMessage(err, t('That did not work.')));
      setBusy(false);
    }
  }

  return (
    <Modal title={t('Match payment')} description={`${money(line.amount, line.currency)} · ${line.description ?? ''}`} onClose={onClose} size="md">
      <form onSubmit={save} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          <NativeSelect label={t('Rule')} value={String(ruleId)} onChange={(e) => setRuleId(Number(e.target.value))} options={rules.map((r) => ({ value: String(r.id), label: r.name }))} />
          <Input label={t('Find a record')} placeholder={t('Its reference')} icon={SearchLg} value={search} onChange={setSearch} hint={t('Without a search: the records of the same amount.')} />
          {found?.length === 0 && <p className="text-sm text-tertiary">{t('No open records found.')}</p>}
          <ul className="divide-y divide-secondary rounded-lg ring-1 ring-secondary" role="radiogroup" aria-label={t('Records')}>
            {(found ?? []).map((r) => (
              <li key={String(r.id)}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-primary_hover">
                  <input type="radio" name="record" className="accent-brand-solid" checked={picked === r.id} onChange={() => setPicked(r.id)} />
                  <span className="min-w-0 flex-1 truncate text-sm text-primary">{r.reference || `#${r.id}`}</span>
                  {r.suggested && (
                    <Badge size="sm" type="pill-color" color="brand">
                      {t('Suggested')}
                    </Badge>
                  )}
                  <span className="text-sm text-tertiary tabular-nums">{money(r.amount)}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="xs" type="submit" isLoading={busy} showTextWhileLoading isDisabled={picked === null}>
            {t('Match and mark paid')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Each bank integration's accounts: which are read, when they last were, and why one failed. */
function AccountsPanel({ integrations, accounts, onChanged }: { integrations: BankIntegration[]; accounts: BankAccount[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [removing, setRemoving] = useState<BankAccount | null>(null);
  const files = accounts.filter((a) => a.integration_id === null);

  async function refresh(id: number) {
    setBusy(id);
    setErrors((e) => ({ ...e, [id]: '' }));
    try {
      await bankApi.refreshAccounts(id);
      onChanged();
    } catch (err) {
      setErrors((e) => ({ ...e, [id]: bankMessage(err, t('That did not work.')) }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {integrations.map((i) => {
        const list = accounts.filter((a) => a.integration_id === i.id);
        return (
          <div key={i.id}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-primary">{i.name}</p>
              {!i.is_active && (
                <Badge size="sm" type="pill-color" color="gray">
                  {t('Off')}
                </Badge>
              )}
              <span className="flex-1" />
              <Button size="sm" color="link-gray" iconLeading={RefreshCw01} isLoading={busy === i.id} onPress={() => refresh(i.id)}>
                {t('Get accounts from the bank')}
              </Button>
            </div>
            {errors[i.id] && (
              <div className="mb-2">
                <Alert>{errors[i.id]}</Alert>
              </div>
            )}
            {list.length === 0 ? (
              <p className="text-sm text-tertiary">{t('No accounts yet. They come from the bank the first time it is read.')}</p>
            ) : (
              <ul className="divide-y divide-secondary rounded-lg ring-1 ring-secondary">
                {list.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5">
                    <div className="min-w-48 flex-1">
                      <p className="text-sm font-medium text-primary tabular-nums">
                        {a.account_number} <span className="font-normal text-tertiary">{[a.name, a.currency].filter(Boolean).join(' · ')}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-tertiary">
                        {a.last_error ? (
                          <span className="text-error-primary">{t('Failed {date}: {error}', { date: when(a.last_error_at), error: a.last_error })}</span>
                        ) : a.last_read_at ? (
                          t('Read {date}', { date: when(a.last_read_at) })
                        ) : (
                          t('Not read yet')
                        )}
                      </p>
                    </div>
                    <Toggle aria-label={t('Read {account}', { account: a.account_number })} label={t('Read')} size="sm" isSelected={!!a.is_active} onChange={(on) => bankApi.setAccount(a.id, on).then(onChanged)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {files.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-primary">{t('Statement files')}</p>
          <ul className="divide-y divide-secondary rounded-lg ring-1 ring-secondary">
            {files.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium text-primary tabular-nums">
                    {a.account_number} <span className="font-normal text-tertiary">{[a.bank_name, a.name, a.currency].filter(Boolean).join(' · ')}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-tertiary">{a.last_read_at ? t('Last file imported {date}', { date: when(a.last_read_at) }) : t('No file imported yet')}</p>
                </div>
                <IconAction icon={Trash01} danger label={t('Remove {name}', { name: a.account_number })} onPress={() => setRemoving(a)} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {removing && (
        <ConfirmDialog
          title={t('Remove account {number}?', { number: removing.account_number })}
          message={t('Its imported statement lines are deleted too. Records they paid stay paid.')}
          confirmLabel={t('Remove account')}
          onConfirm={() =>
            bankApi.removeAccount(removing.id).then(() => {
              setRemoving(null);
              onChanged();
            })
          }
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
