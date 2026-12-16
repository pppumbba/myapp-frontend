import { useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw01 } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { exchangeRatesApi, type RateCell, type RatesTable } from '../lib/exchangeRatesApi';
import { formatLocale } from '../lib/dateFormat';
import { Alert } from '../components/ui';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyArt } from '../components/EmptyArt';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { LIST_HEIGHT } from './AccessListPages';
import { useFitHeight } from '../components/AccessLooks';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

const DEFAULT_CURRENCIES = ['USD', 'EUR', 'CNY', 'RUB', 'JPY', 'KRW'];
const message = (err: unknown) => (err instanceof ApiError ? err.message : t('That did not work.'));
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const number = (n: number) => n.toLocaleString(formatLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 6 });

/**
 * Exchange rates (/admin/exchange-rates): MNT per one unit, a column per currency picked and a row
 * per day. Mongolbank's are read every day; a rate typed by hand wins on its day.
 */
export function ExchangeRatesCard() {
  const fit = useFitHeight<HTMLElement>();
  // Under an admin-only route: whoever sees it keeps the rates.
  const isAdmin = true;
  const [from, setFrom] = useState(day(-30));
  const [to, setTo] = useState(day(0));
  const [currencies, setCurrencies] = useState<string[]>(DEFAULT_CURRENCIES);
  const [table, setTable] = useState<RatesTable | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [adding, setAdding] = useState<{ date: string; currency: string } | null>(null);
  const [removing, setRemoving] = useState<RateCell | null>(null);

  const load = () => exchangeRatesApi.table(from, to, currencies).then(setTable, (err) => setError(message(err)));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, currencies]);

  async function readNow() {
    setFetching(true);
    setError(null);
    try {
      const r = await exchangeRatesApi.fetch();
      setNotice(t('Mongolbank’s rates read: {count} kept.', r));
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setFetching(false);
    }
  }

  const toggle = (c: string) => setCurrencies((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

  return (
    <section ref={fit.ref} style={fit.height ? { height: fit.height } : undefined} className={`flex flex-col overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary ${LIST_HEIGHT}`} aria-label={t('Exchange rates')}>
      <div className="flex shrink-0 flex-wrap items-end gap-3 border-b border-secondary px-4 py-3 sm:px-5">
        <div className="w-40">
          <Input label={t('From')} type="date" size="sm" value={from} onChange={setFrom} />
        </div>
        <div className="w-40">
          <Input label={t('To')} type="date" size="sm" value={to} onChange={setTo} />
        </div>
        <span className="flex-1" />
        {isAdmin && (
          <>
            <Button size="sm" color="secondary" iconLeading={Plus} onPress={() => setAdding({ date: day(0), currency: currencies[0] ?? 'USD' })}>
              {t('Add rate')}
            </Button>
            <Button size="sm" color="secondary" iconLeading={RefreshCw01} isLoading={fetching} showTextWhileLoading onPress={readNow}>
              {t('Read from Mongolbank')}
            </Button>
          </>
        )}
      </div>
      {table && table.all_currencies.length > 0 && (
        <div className="flex shrink-0 flex-wrap gap-1.5 px-4 pt-3 sm:px-5" role="group" aria-label={t('Currencies shown')}>
          {table.all_currencies.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={currencies.includes(c)}
              onClick={() => toggle(c)}
              className={cx(
                'rounded-md px-2 py-1 text-xs font-medium ring-1 outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2',
                currencies.includes(c) ? 'bg-brand-primary_alt text-brand-secondary ring-brand' : 'text-tertiary ring-secondary hover:bg-primary_hover',
              )}
            >
              {c}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto px-4 py-3 sm:px-5">
        {error && (
          <div className="mb-3">
            <Alert>{error}</Alert>
          </div>
        )}
        {notice && (
          <div role="status" className="mb-3 rounded-xl bg-success-primary p-3 text-sm font-medium text-success-primary">
            {notice}
          </div>
        )}
        {table?.days.length === 0 ? (
          <div className="py-14 text-center">
            <EmptyArt kind="line" className="mb-4" />
            <p className="text-md font-semibold text-primary">{t('No rates for these days')}</p>
            <p className="mt-1 text-sm text-tertiary">{t('Mongolbank’s rates are read every day at 09:00 and 18:00.')}</p>
          </div>
        ) : (
          table && (
            <table className="min-w-full text-sm">
              <thead className="sticky top-0 bg-primary text-left text-xs text-tertiary">
                <tr>
                  <th className="border-b border-secondary py-2 pr-4 font-medium">{t('Date')}</th>
                  {table.currencies.map((c) => (
                    <th key={c} className="border-b border-secondary px-3 py-2 text-right font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary">
                {table.days.map((d) => (
                  <tr key={d.date}>
                    <td className="py-1.5 pr-4 whitespace-nowrap text-tertiary tabular-nums">{d.date}</td>
                    {table.currencies.map((c) => {
                      const cell = d.rates[c];
                      const manual = cell?.source === 'manual';
                      return (
                        <td key={c} className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">
                          {cell ? (
                            <button
                              type="button"
                              disabled={!isAdmin}
                              title={manual ? t('Typed by hand') : t('Mongolbank')}
                              onClick={() => (manual ? setRemoving(cell) : setAdding({ date: d.date, currency: c }))}
                              className={cx('rounded px-1 outline-focus-ring focus-visible:outline-2 enabled:hover:bg-primary_hover', manual ? 'font-semibold text-brand-secondary' : 'text-primary')}
                            >
                              {number(cell.rate)}
                            </button>
                          ) : (
                            <span className="text-quaternary">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
        <details className="mt-6 text-sm text-tertiary">
          <summary className="cursor-pointer font-medium text-secondary">{t('Using rates in scripts and queries')}</summary>
          <div className="mt-2 space-y-2">
            <p>{t('In a form script: await rate(currency, date) gives MNT per unit on that day, or the last day before it.')}</p>
            <pre className="overflow-auto rounded-lg bg-secondary p-3 text-xs text-primary">{`set('amount_mnt', round(get('amount') * (await rate(get('currency'), get('invoice_date'))), 2));`}</pre>
            <p>{t('In a query, the rate on a record’s date (a rate typed by hand first):')}</p>
            <pre className="overflow-auto rounded-lg bg-secondary p-3 text-xs text-primary">{`(SELECT r.rate FROM exchange_rates r
  WHERE r.currency = o.currency AND r.rate_date <= o.invoice_date
  ORDER BY r.rate_date DESC, r.source = 'manual' DESC LIMIT 1) AS rate`}</pre>
            <p>{t('Mongolbank: a day’s rate is valid for accounting on the next day.')}</p>
          </div>
        </details>
      </div>
      {adding && (
        <AddRateModal
          start={adding}
          onClose={() => setAdding(null)}
          onSaved={() => {
            setAdding(null);
            void load();
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t('Remove this rate typed by hand?')}
          message={t('Mongolbank’s rate for that day is used again.')}
          confirmLabel={t('Remove rate')}
          onConfirm={() =>
            exchangeRatesApi.remove(removing.id).then(() => {
              setRemoving(null);
              void load();
            })
          }
          onCancel={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

/** A rate typed by hand for a day: it wins over Mongolbank's on that day. */
function AddRateModal({ start, onClose, onSaved }: { start: { date: string; currency: string }; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(start.date);
  const [currency, setCurrency] = useState(start.currency);
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await exchangeRatesApi.add({ rate_date: date, currency: currency.trim().toUpperCase(), rate: Number(rate.replace(/[\s,]/g, '')) });
      onSaved();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={t('Add rate')} description={t('Typed by hand, it is used instead of Mongolbank’s on that day.')} onClose={onClose} size="sm">
      <form onSubmit={save} className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          <Input label={t('Date')} type="date" isRequired value={date} onChange={setDate} />
          <Input label={t('Currency')} isRequired value={currency} onChange={setCurrency} maxLength={3} />
          <Input label={t('MNT per unit')} isRequired inputMode="decimal" value={rate} onChange={setRate} autoFocus />
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          <Button size="xs" color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <Button size="xs" type="submit" isLoading={busy} showTextWhileLoading isDisabled={!date || currency.trim().length !== 3 || !(Number(rate.replace(/[\s,]/g, '')) > 0)}>
            {t('Save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
