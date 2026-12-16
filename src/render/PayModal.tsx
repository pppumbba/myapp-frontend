import { useEffect, useState } from 'react';
import { CheckCircle, LinkExternal01 } from '@untitledui/icons';
import { ApiError } from '../lib/api';
import { paymentsApi, type PaymentRequest } from '../lib/paymentsApi';
import { formatLocale } from '../lib/dateFormat';
import { Alert } from '../components/ui';
import { Modal } from '../components/Modal';
import { QrCode } from '../components/QrCode';
import { Button } from '@/components/base/buttons/button';
import { t } from '@/i18n';

/** How often a pending payment is looked at while the window is open. */
const POLL_MS = 3000;

const money = (amount: string, currency: string) => `${Number(amount).toLocaleString(formatLocale(), { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${currency === 'MNT' ? '₮' : currency}`;

/**
 * Takes a payment for a record: the gateway's QR to scan (and, on a phone, its bank apps), watched
 * until it is paid. The record is marked paid on the server; onPaid lets the form show it.
 */
export function PayModal({ metaId, recordId, onClose, onPaid }: { metaId: number; recordId: string; onClose: () => void; onPaid: () => void }) {
  const [payment, setPayment] = useState<PaymentRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let stopped = false;
    paymentsApi.open(metaId, recordId).then(
      (p) => !stopped && setPayment(p),
      (err) => !stopped && setError(err instanceof ApiError ? err.message : t('The payment could not be opened.')),
    );
    return () => {
      stopped = true;
    };
  }, [metaId, recordId]);

  // Looked at every few seconds until paid; the server asks the gateway.
  const pendingId = payment?.status === 'pending' ? payment.id : null;
  useEffect(() => {
    if (!pendingId) return;
    let stopped = false;
    const timer = setInterval(() => {
      paymentsApi.get(pendingId).then(
        (p) => {
          if (stopped) return;
          setPayment(p);
          if (p.status === 'paid') onPaid();
        },
        () => undefined,
      );
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [pendingId, onPaid]);

  async function cancel() {
    if (!payment) return;
    setCancelling(true);
    try {
      await paymentsApi.cancel(payment.id);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('That did not work.'));
      setCancelling(false);
    }
  }

  const paid = payment?.status === 'paid';

  return (
    <Modal title={t('Take payment')} description={payment?.description ?? undefined} onClose={onClose} size="sm">
      <div className="modal-split space-y-4">
        <div className="modal-scroll space-y-4">
          {error && <Alert>{error}</Alert>}
          {!payment && !error && <div className="mx-auto size-56 animate-pulse rounded-xl bg-secondary" aria-label={t('Loading')} />}
          {payment && (
            <div className="text-center">
              <p className="text-display-xs font-semibold text-primary tabular-nums">{money(payment.amount, payment.currency)}</p>
              {paid ? (
                <div role="status" className="mt-4 flex flex-col items-center gap-2 rounded-xl bg-success-primary p-6 text-success-primary">
                  <CheckCircle className="size-10" aria-hidden="true" />
                  <p className="text-md font-semibold">{t('Paid')}</p>
                  <p className="text-sm">{t('The record is marked paid.')}</p>
                </div>
              ) : payment.status === 'pending' ? (
                <>
                  {payment.qr_image ? (
                    <img src={payment.qr_image} alt={t('QR code to pay')} className="mx-auto mt-3 size-56 rounded-lg bg-white p-2 ring-1 ring-secondary" />
                  ) : (
                    // Gateways with a payment page (Golomt, MonPay): its address as a QR, to open on a phone.
                    payment.qr_text && (
                      <div className="mx-auto mt-3 w-fit rounded-lg bg-white p-2 ring-1 ring-secondary">
                        <QrCode value={payment.qr_text} size={208} label={t('QR code to pay')} />
                      </div>
                    )
                  )}
                  <p className="mt-2 text-sm text-tertiary">
                    {payment.qr_image ? t('Scan with any bank’s app. This window updates when it is paid.') : t('Scan with a phone to open the payment page, or use the link below. This window updates when it is paid.')}
                  </p>
                  {payment.error && <p className="mt-1 text-xs text-error-primary">{payment.error}</p>}
                  {payment.app_links.length > 0 && (
                    // Bank apps open from these links on a phone.
                    <div className="mt-4 grid grid-cols-4 gap-2 sm:hidden">
                      {payment.app_links.map((l) => (
                        <a key={l.link} href={l.link} className="flex flex-col items-center gap-1 rounded-lg p-2 text-xs text-secondary ring-1 ring-secondary">
                          {l.logo && <img src={l.logo} alt="" className="size-8 rounded-md" />}
                          <span className="line-clamp-2">{l.name}</span>
                        </a>
                      ))}
                    </div>
                  )}
                  {payment.pay_url && (
                    <a href={payment.pay_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-secondary hover:underline">
                      {t('Payment link')} <LinkExternal01 className="size-4" aria-hidden="true" />
                    </a>
                  )}
                </>
              ) : (
                <Alert>{payment.error ?? t('This payment is no longer open.')}</Alert>
              )}
            </div>
          )}
        </div>
        <div className="modal-footer flex justify-end gap-3 border-t border-secondary pt-4">
          {payment?.status === 'pending' && (
            <Button size="xs" color="secondary-destructive" className="mr-auto" isLoading={cancelling} onPress={cancel}>
              {t('Cancel invoice')}
            </Button>
          )}
          <Button size="xs" color={paid ? 'primary' : 'secondary'} onPress={onClose}>
            {paid ? t('Done') : t('Close')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
