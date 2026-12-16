import { api } from './api';

export interface EBarimtItem {
  name: string;
  qty: number;
  unit_price: number;
  total_amount: number;
  total_vat: number;
  total_city_tax: number;
}

export interface EBarimtDraft {
  items: EBarimtItem[];
  total_amount: number;
  total_vat: number;
  total_city_tax: number;
  tax_type: string;
  /** The customer's register number or TIN on the record, when the form has that field. */
  customer: string | null;
}

export interface EBarimtReceipt {
  id: number;
  type: 'B2C_RECEIPT' | 'B2B_RECEIPT' | string;
  status: 'pending' | 'issued' | 'returned' | 'failed';
  receipt_id: string | null;
  lottery: string | null;
  qr_data: string | null;
  receipt_date: string | null;
  customer_tin: string | null;
  customer_name: string | null;
  consumer_no: string | null;
  total_amount: number;
  total_vat: number;
  total_city_tax: number;
  payment_code: string;
  items: EBarimtItem[];
  error: string | null;
  returned_at: string | null;
  created_at: string;
}

/** A form's e-barimt settings (json_config.ebarimt; backend: EBarimtReceipts::settings). */
export interface EBarimtSettings {
  integration_id?: number | null;
  amount_field?: string | null;
  item_name?: string | null;
  lines?: { detail: string; name_field: string; qty_field?: string | null; price_field: string } | null;
  tax_type?: 'VAT_ABLE' | 'VAT_FREE' | 'VAT_ZERO' | 'NO_VAT';
  city_tax?: number;
  classification_code?: string;
  tax_product_code?: string | null;
  measure_unit?: string | null;
  customer_field?: string | null;
}

/** E-barimt receipts on record forms (backend: EBarimtController). */
export const ebarimtApi = {
  show: (metaId: number, recordId: string) =>
    api<{ draft: EBarimtDraft | null; problem: string | null; receipts: EBarimtReceipt[] }>(`/metas/${metaId}/records/${encodeURIComponent(recordId)}/ebarimt`, { notify: false }),
  issue: (metaId: number, recordId: string, input: { customer?: string; consumer_no?: string; payment_code: string }) =>
    api<EBarimtReceipt>(`/metas/${metaId}/records/${encodeURIComponent(recordId)}/ebarimt`, { method: 'POST', body: JSON.stringify(input), notify: false }),
  customer: (metaId: number, number: string) =>
    api<{ tin: string; name: string | null; vat_payer: boolean | null }>(`/metas/${metaId}/ebarimt/customer?${new URLSearchParams({ number })}`, { notify: false }),
  returnReceipt: (id: number) => api<EBarimtReceipt>(`/ebarimt-receipts/${id}/return`, { method: 'POST', notify: false }),
  connections: () => api<{ id: number; name: string; provider: string }[]>('/integrations/receipts'),
};
