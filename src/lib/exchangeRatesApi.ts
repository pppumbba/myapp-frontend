import { api } from './api';

export interface RateCell {
  id: number;
  rate: number;
  source: 'mongolbank' | 'manual' | string;
}

export interface RatesTable {
  from: string;
  to: string;
  currencies: string[];
  all_currencies: string[];
  days: { date: string; rates: Record<string, RateCell> }[];
  last_read: string | null;
}

/** Exchange rates: MNT per one unit (backend: ExchangeRatesController). */
export const exchangeRatesApi = {
  table: (from: string, to: string, currencies: string[]) =>
    api<RatesTable>(`/exchange-rates?${new URLSearchParams({ from, to, currencies: currencies.join(',') })}`),
  /** The rate on a date, or the latest before it; MNT is 1. */
  rate: (currency: string, date?: string) =>
    api<{ rate: number; date: string; source: string }>(`/exchange-rates/rate?${new URLSearchParams({ currency, ...(date ? { date } : {}) })}`, { notify: false }),
  add: (input: { rate_date: string; currency: string; rate: number }) => api<RateCell>('/exchange-rates', { method: 'POST', body: JSON.stringify(input), notify: false }),
  remove: (id: number) => api<void>(`/exchange-rates/${id}`, { method: 'DELETE' }),
  fetch: () => api<{ count: number }>('/exchange-rates/fetch', { method: 'POST', notify: false }),
};
