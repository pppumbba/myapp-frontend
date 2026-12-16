import { api, ApiError } from './api';
import type { Page } from './dataApi';

/** A bank account a bank integration reads (bank_accounts). */
export interface BankAccount {
  id: number;
  /** Null: an account read from statement files. */
  integration_id: number | null;
  bank_name: string | null;
  account_number: string;
  iban: string | null;
  currency: string | null;
  name: string | null;
  is_active: boolean | number;
  read_until: string | null;
  last_read_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
}

/** Which column of a statement file is what: header texts, and the header row (0-based). */
export interface BankImportMap {
  header_row: number;
  date?: string;
  time?: string;
  description?: string;
  amount?: string;
  credit?: string;
  debit?: string;
  balance?: string;
  counterparty_name?: string;
  counterparty_account?: string;
  reference?: string;
}

export interface BankImportPreview {
  rows: string[][];
  header_row: number;
  headers: string[];
  map: BankImportMap;
  lines: Pick<BankLine, 'posted_at' | 'direction' | 'amount' | 'balance' | 'description' | 'counterparty_name' | 'counterparty_account'>[];
  total: number;
  skipped: number;
  problems: string[];
}

/** An existing account read from files, or a new one. */
export type BankImportAccount = { account_id: number } | { bank_name: string; account_number: string; currency: string; name?: string };

const form = (file: File, fields: Record<string, string | number | undefined>) => {
  const data = new FormData();
  data.append('file', file);
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== '') data.append(k, String(v));
  return data;
};

export interface BankIntegration {
  id: number;
  name: string;
  provider: string;
  is_active: boolean;
  last_error: string | null;
}

/** Incoming money whose reference is in the line and whose amount is the record's marks that record paid. */
export interface BankRule {
  id: number;
  name: string;
  meta_id: number;
  reference_field: string;
  amount_field: string;
  set_field: string;
  set_value: string;
  is_active: boolean | number;
}

export type BankRuleInput = Omit<BankRule, 'id' | 'is_active'> & { is_active?: boolean };

/** One statement line (bank_transactions). */
export interface BankLine {
  id: number;
  bank_account_id: number;
  account_number: string;
  posted_at: string | null;
  direction: 'in' | 'out';
  amount: string;
  currency: string | null;
  balance: string | null;
  description: string | null;
  counterparty_name: string | null;
  counterparty_account: string | null;
  matched_rule_id: number | null;
  matched_meta_id: number | null;
  matched_record_id: number | string | null;
  matched_at: string | null;
  matched_by: number | null;
}

export interface BankCandidate {
  id: number | string;
  reference: string | null;
  amount: string | null;
  suggested: boolean;
}

export interface BankLineFilters {
  account?: number | '';
  direction?: '' | 'in' | 'out';
  matched?: '' | 'yes' | 'no';
  search?: string;
  page?: number;
}

/** The server's message, or the fallback. */
export const bankMessage = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

const query = (f: BankLineFilters) =>
  new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString();

/** The Bank page (backend: BankController, App\Support\Banks, BankMatcher). Admins only. */
export const bankApi = {
  overview: () => api<{ integrations: BankIntegration[]; accounts: BankAccount[]; rules: BankRule[] }>('/bank'),
  lines: (filters: BankLineFilters) => api<Page<BankLine>>(`/bank/transactions?${query(filters)}`),
  read: (integrationId?: number) =>
    api<{ accounts: number; lines: number; failed: number; matched: number }>('/bank/read', { method: 'POST', body: JSON.stringify(integrationId ? { integration_id: integrationId } : {}), notify: false }),
  refreshAccounts: (integrationId: number) => api<{ count: number; accounts: BankAccount[] }>(`/bank/integrations/${integrationId}/accounts`, { method: 'POST', notify: false }),
  setAccount: (id: number, isActive: boolean) => api<BankAccount>(`/bank/accounts/${id}`, { method: 'PUT', body: JSON.stringify({ is_active: isActive }) }),
  columns: (metaId: number) => api<string[]>(`/bank/columns?meta_id=${metaId}`),
  createRule: (input: BankRuleInput) => api<BankRule>('/bank/rules', { method: 'POST', body: JSON.stringify(input), notify: false }),
  updateRule: (id: number, input: Partial<BankRuleInput>) => api<BankRule>(`/bank/rules/${id}`, { method: 'PUT', body: JSON.stringify(input), notify: false }),
  removeRule: (id: number) => api<void>(`/bank/rules/${id}`, { method: 'DELETE' }),
  candidates: (lineId: number, ruleId: number, search = '') =>
    api<BankCandidate[]>(`/bank/transactions/${lineId}/candidates?${new URLSearchParams({ rule_id: String(ruleId), search })}`, { notify: false }),
  match: (lineId: number, ruleId: number, recordId: number | string) =>
    api<BankLine>(`/bank/transactions/${lineId}/match`, { method: 'POST', body: JSON.stringify({ rule_id: ruleId, record_id: recordId }), notify: false }),
  importPreview: (file: File, accountId?: number, map?: BankImportMap) =>
    api<BankImportPreview>('/bank/import/preview', { method: 'POST', body: form(file, { account_id: accountId, map: map ? JSON.stringify(map) : undefined }), notify: false }),
  importFile: (file: File, map: BankImportMap, account: BankImportAccount) =>
    api<{ lines: number; new: number; skipped: number; matched: number; account: BankAccount }>('/bank/import', { method: 'POST', body: form(file, { map: JSON.stringify(map), ...account }), notify: false }),
  removeAccount: (id: number) => api<void>(`/bank/accounts/${id}`, { method: 'DELETE' }),
  unmatch: (lineId: number) => api<BankLine>(`/bank/transactions/${lineId}/unmatch`, { method: 'POST' }),
};
