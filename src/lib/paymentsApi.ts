import { api } from './api';

/** A payment opened for a record (payment_requests; backend: RecordPayments). */
export interface PaymentRequest {
  id: number;
  meta_id: number;
  record_id: string;
  status: 'pending' | 'paid' | 'cancelled' | 'failed';
  amount: string;
  currency: string;
  description: string | null;
  provider: string;
  qr_image: string | null;
  qr_text: string | null;
  pay_url: string | null;
  app_links: { name: string; logo: string | null; link: string }[];
  paid_at: string | null;
  error: string | null;
  created_at: string;
}

/** A form's json_config.pay: which field is the amount and what marks the record paid. */
export interface PaySettings {
  integration_id?: number | null;
  amount_field: string;
  description_field?: string | null;
  set_field: string;
  set_value: string;
}

export const paymentsApi = {
  /** An invoice to pay the record; a pending one for the same amount is shown again. */
  open: (metaId: number, recordId: string) => api<PaymentRequest>(`/metas/${metaId}/records/${encodeURIComponent(recordId)}/payment`, { method: 'POST', notify: false }),
  /** Its status; the server asks the gateway while it is pending. */
  get: (id: number) => api<PaymentRequest>(`/payment-requests/${id}`, { notify: false }),
  cancel: (id: number) => api<PaymentRequest>(`/payment-requests/${id}/cancel`, { method: 'POST', notify: false }),
  /** Payment gateways switched on, for a form's settings. */
  gateways: () => api<{ id: number; name: string; provider: string }[]>('/integrations/payments'),
};
