import { useEffect, useState } from 'react';
import { Printer, ReceiptCheck } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { ebarimtApi, type EBarimtDraft, type EBarimtReceipt } from '../lib/ebarimtApi';
import { formatLocale } from '../lib/dateFormat';
import { Alert } from '../components/ui';
import { ConfirmDialog, Modal } from '../components/Modal';
import { QrCode } from '../components/QrCode';
import { SlidingButtonGroup } from '@/components/base/button-group/sliding-button-group';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

import { SkeletonList } from '@/components/Skeletons';
const money = (n: number) => `${n.toLocaleString(formatLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₮`;
const message = (err: unknown) => (err instanceof ApiError ? err.message : t('That did not work.'));

/**
 * A record's e-barimt receipt: what it will hold, to a person (optionally their ebarimt number)
 * or a company (its register number), cash or card; once issued, its QR, lottery and number to
 * print, and a return.
 */
export function EBarimtModal({ metaId, recordId, onClose }: { metaId: number; recordId: string; onClose: () => void }) {
  const [draft, setDraft] = useState<EBarimtDraft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<EBarimtReceipt[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [to, setTo] = useState<'person' | 'company'>('person');
  const [customer, setCustomer] = useState('');
  const [found, setFound] = useState<string | null>(null);
  const [consumer, setConsumer] = useState('');
  const [payment, setPayment] = useState<'CASH' | 'PAYMENT_CARD'>('CASH');
  const [busy, setBusy] = useState(false);
  const [returning, setReturning] = useState<EBarimtReceipt | null>(null);

  useEffect(() => {
    let stopped = false;
    ebarimtApi.show(metaId, recordId).then(
      (r) => {
        if (stopped) return;
        setDraft(r.draft);
        setProblem(r.problem);
        setReceipts(r.receipts);
        if (r.draft?.customer) {
          setTo('company');
          setCustomer(r.draft.customer);
        }
      },
      (err) => !stopped && setError(message(err)),
    );
    return () => {
      stopped = true;
    };
  }, [metaId, recordId]);

  async function lookUp() {
    setFound(null);
    setError(null);
    try {
      const c = await ebarimtApi.customer(metaId, customer.trim());
      setFound(c.name ? `${c.name} · ${c.tin}` : c.tin);
    } catch (err) {
      setError(message(err));
    }
  }

  async function issue() {
    setBusy(true);
    setError(null);
    try {
      const r = await ebarimtApi.issue(metaId, recordId, {
        payment_code: payment,
        ...(to === 'company' ? { customer: customer.trim() } : consumer.trim() ? { consumer_no: consumer.trim() } : {}),
      });
      setReceipts((list) => [r, ...(list ?? [])]);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  const current = receipts?.find((r) => r.status === 'issued') ?? null;
  const loading = receipts === null && !error;

  return (
    <Modal title={t('E-barimt')} description={t('A VAT receipt for this record, sent to the tax office.')} onClose={onClose} size="sm">
      <div className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          {loading && <SkeletonList rows={4} card={false} icon={false} />}
          {current ? (
            <IssuedReceipt receipt={current} />
          ) : (
            receipts && (
              <>
                {problem && <Alert>{problem}</Alert>}
                {draft && (
                  <>
                    <Totals draft={draft} />
                    <SlidingButtonGroup
                      aria-label={t('Receipt to')}
                      value={to}
                      options={[
                        { id: 'person', label: t('A person') },
                        { id: 'company', label: t('A company') },
                      ]}
                      onChange={(v) => setTo(v as 'person' | 'company')}
                    />
                    {to === 'company' ? (
                      <div className="space-y-1">
                        <div className="flex items-end gap-2">
                          <div className="flex-1">
                            <Input label={t('Register number or TIN')} value={customer} onChange={(v) => (setCustomer(v), setFound(null))} isRequired />
                          </div>
                          <Button size="sm" color="secondary" isDisabled={!customer.trim()} onPress={lookUp}>
                            {t('Look up')}
                          </Button>
                        </div>
                        {found && <p className="text-sm font-medium text-success-primary">{found}</p>}
                      </div>
                    ) : (
                      <Input label={t('Ebarimt number (optional)')} hint={t('The buyer’s ebarimt.mn number, so the receipt goes to their account.')} inputMode="numeric" value={consumer} onChange={setConsumer} />
                    )}
                    <SlidingButtonGroup
                      aria-label={t('Paid by')}
                      value={payment}
                      options={[
                        { id: 'CASH', label: t('Cash') },
                        { id: 'PAYMENT_CARD', label: t('Card or transfer') },
                      ]}
                      onChange={(v) => setPayment(v as 'CASH' | 'PAYMENT_CARD')}
                    />
                  </>
                )}
              </>
            )
          )}
          {receipts && receipts.some((r) => r !== current) && (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-secondary">{t('Earlier receipts')}</summary>
              <ul className="mt-2 divide-y divide-secondary">
                {receipts
                  .filter((r) => r !== current)
                  .map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="truncate text-tertiary tabular-nums">{r.receipt_id ?? r.error ?? '—'}</span>
                      <span className={cx('shrink-0 text-xs font-medium', r.status === 'failed' ? 'text-error-primary' : 'text-tertiary')}>
                        {r.status === 'returned' ? t('Returned') : r.status === 'failed' ? t('Refused') : r.status}
                      </span>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          {current ? (
            <>
              <Button size="xs" color="secondary-destructive" className="mr-auto" onPress={() => setReturning(current)}>
                {t('Return receipt')}
              </Button>
              <Button size="xs" color="secondary" iconLeading={Printer} onPress={() => printReceipt(current)}>
                {t('Print')}
              </Button>
              <Button size="xs" onPress={onClose}>
                {t('Done')}
              </Button>
            </>
          ) : (
            <>
              <Button size="xs" color="secondary" onPress={onClose}>
                {t('Close')}
              </Button>
              {draft && (
                <Button size="xs" iconLeading={ReceiptCheck} isLoading={busy} showTextWhileLoading isDisabled={to === 'company' && !customer.trim()} onPress={issue}>
                  {t('Issue receipt')}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      {returning && (
        <ConfirmDialog
          title={t('Return this receipt?')}
          message={t('The tax office cancels it. A new receipt can then be issued for this record.')}
          confirmLabel={t('Return receipt')}
          onConfirm={() =>
            ebarimtApi.returnReceipt(returning.id).then(
              (r) => {
                setReceipts((list) => (list ?? []).map((x) => (x.id === r.id ? r : x)));
                setReturning(null);
              },
              (err) => {
                setError(message(err));
                setReturning(null);
              },
            )
          }
          onCancel={() => setReturning(null)}
        />
      )}
    </Modal>
  );
}

function Totals({ draft }: { draft: EBarimtDraft }) {
  return (
    <div className="rounded-xl bg-secondary p-3 text-sm">
      <ul className="divide-y divide-secondary">
        {draft.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-3 py-1">
            <span className="min-w-0 truncate text-secondary">
              {item.name} <span className="text-tertiary">× {item.qty.toLocaleString(formatLocale())}</span>
            </span>
            <span className="shrink-0 text-primary tabular-nums">{money(item.total_amount)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-2 space-y-0.5 border-t border-secondary pt-2">
        <div className="flex justify-between font-semibold text-primary">
          <dt>{t('Total')}</dt>
          <dd className="tabular-nums">{money(draft.total_amount)}</dd>
        </div>
        <div className="flex justify-between text-tertiary">
          <dt>{t('VAT included')}</dt>
          <dd className="tabular-nums">{money(draft.total_vat)}</dd>
        </div>
        {draft.total_city_tax > 0 && (
          <div className="flex justify-between text-tertiary">
            <dt>{t('City tax included')}</dt>
            <dd className="tabular-nums">{money(draft.total_city_tax)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function IssuedReceipt({ receipt }: { receipt: EBarimtReceipt }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      {receipt.qr_data && <QrCode value={receipt.qr_data} size={200} label={t('E-barimt QR code')} />}
      <dl className="w-full space-y-1 text-sm">
        {receipt.lottery && (
          <div className="flex justify-between gap-3">
            <dt className="text-tertiary">{t('Lottery')}</dt>
            <dd className="font-semibold text-primary">{receipt.lottery}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt className="text-tertiary">{t('Receipt number')}</dt>
          <dd className="font-mono text-xs break-all text-primary">{receipt.receipt_id}</dd>
        </div>
        {receipt.customer_tin && (
          <div className="flex justify-between gap-3">
            <dt className="text-tertiary">{t('Customer')}</dt>
            <dd className="text-primary">{[receipt.customer_name, receipt.customer_tin].filter(Boolean).join(' · ')}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt className="text-tertiary">{t('Total')}</dt>
          <dd className="font-semibold text-primary tabular-nums">{money(receipt.total_amount)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-tertiary">{t('Issued')}</dt>
          <dd className="text-primary tabular-nums">{receipt.receipt_date}</dd>
        </div>
      </dl>
    </div>
  );
}

/** Prints the receipt on its own (a narrow page fit for a receipt printer), in a hidden frame. */
function printReceipt(r: EBarimtReceipt) {
  const svg = document.querySelector('svg[aria-label="' + t('E-barimt QR code') + '"]')?.outerHTML ?? '';
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
  const rows = r.items.map((i) => `<tr><td>${esc(i.name)} × ${esc(i.qty)}</td><td class="n">${esc(money(i.total_amount))}</td></tr>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>E-barimt</title><style>
    @page{size:80mm auto;margin:4mm}body{font:12px/1.4 system-ui,sans-serif;width:72mm;margin:0}table{width:100%;border-collapse:collapse}
    td{padding:2px 0;vertical-align:top}.n{text-align:right;white-space:nowrap}.t td{border-top:1px solid #000;font-weight:600}
    .c{text-align:center}svg{width:48mm;height:48mm}.id{font-family:monospace;font-size:10px;word-break:break-all}</style></head><body>
    <table>${rows}<tr class="t"><td>${esc(t('Total'))}</td><td class="n">${esc(money(r.total_amount))}</td></tr>
    <tr><td>${esc(t('VAT included'))}</td><td class="n">${esc(money(r.total_vat))}</td></tr>
    ${r.total_city_tax > 0 ? `<tr><td>${esc(t('City tax included'))}</td><td class="n">${esc(money(r.total_city_tax))}</td></tr>` : ''}</table>
    ${r.customer_tin ? `<p>${esc(t('Customer'))}: ${esc([r.customer_name, r.customer_tin].filter(Boolean).join(' · '))}</p>` : ''}
    <p class="c">${svg}</p>${r.lottery ? `<p class="c">${esc(t('Lottery'))}: <b>${esc(r.lottery)}</b></p>` : ''}
    <p class="c id">${esc(t('Receipt number'))}: ${esc(r.receipt_id)}<br>${esc(r.receipt_date)}</p></body></html>`;
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) return frame.remove();
  doc.open();
  doc.write(html);
  doc.close();
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 1000);
}
