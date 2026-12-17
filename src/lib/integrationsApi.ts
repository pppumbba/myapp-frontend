import { api } from './api';

/** What an admin fills in for a kind of integration (backend: App\Support\Integrations\Provider::fields). */
export interface IntegrationField {
  key: string;
  label: string;
  /** secret: written, never read back (only whether it is filled in). */
  /** role: a role of the company, picked by name; readonly: worked out by the server (shown to copy). */
  type: 'text' | 'secret' | 'textarea' | 'number' | 'select' | 'role' | 'readonly';
  required?: boolean;
  options?: string[];
  default?: string;
  help?: string;
  placeholder?: string;
}

/** A kind of integration a company can switch on. */
export interface IntegrationProvider {
  key: string;
  kind: 'chat' | 'sms' | 'email' | 'sheets' | 'ai' | 'bank' | 'payment' | 'receipt' | 'inbox' | 'design';
  /** Integrations of one group take turns (the first switched on is used): its kind's, or a Mongolian operator's own. */
  group: string;
  label: string;
  description: string;
  fields: IntegrationField[];
  /** What a test sends to (a chat, a phone number, an address), or null when it needs nothing. */
  test_to: { label: string; placeholder?: string; required?: boolean } | null;
}

/** One of the company's integrations. Its secrets never come back, only whether each is filled in. */
export interface Integration {
  id: number;
  provider: string;
  name: string;
  is_active: boolean;
  settings: Record<string, string | null>;
  secrets_set: Record<string, boolean>;
  last_used_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
}

export interface IntegrationInput {
  provider?: string;
  name?: string;
  is_active?: boolean;
  settings?: Record<string, string>;
  /** Only the ones typed in: an empty secret keeps the stored one. */
  secrets?: Record<string, string>;
}

/** A chat integration that is switched on, as builders see it (no settings). */
export interface ChatIntegration {
  id: number;
  name: string;
  provider: string;
}

/** An approved WhatsApp template, read live from Meta (backend: WhatsApp::templates). */
export interface WhatsAppTemplate {
  name: string;
  language: string;
  category: string;
  body: string;
  /** Its body's variables in order: '1', '2' … or names. */
  variables: string[];
}

/** The template's body with its variables filled in (an empty one stays as {{n}}). */
export function renderTemplate(template: WhatsAppTemplate, values: string[]): string {
  return template.body.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (all, name: string) => {
    const value = values[template.variables.indexOf(name)]?.trim();
    return value ? value : all;
  });
}

export const integrationsApi = {
  /** For builders: where a notification can also post. */
  chats: () => api<ChatIntegration[]>('/integrations/chats'),
  /** For builders: the WhatsApp connections a notification can send a template through. */
  whatsapp: () => api<{ id: number; name: string }[]>('/integrations/whatsapp'),
  /** Approved templates of a WhatsApp connection (builders, or people answering it). */
  templates: (id: number) => api<WhatsAppTemplate[]>(`/integrations/${id}/templates`, { notify: false }),
  list: () => api<{ providers: IntegrationProvider[]; integrations: Integration[] }>('/integrations'),
  create: (input: IntegrationInput) => api<Integration>('/integrations', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: number, input: IntegrationInput) => api<Integration>(`/integrations/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  remove: (id: number) => api<void>(`/integrations/${id}`, { method: 'DELETE' }),
  /** Tries it for real. A failure is the service's own message (shown on the page, not as an error dialog). */
  test: (id: number, to?: string) =>
    api<{ message: string; integration: Integration }>(`/integrations/${id}/test`, { method: 'POST', body: JSON.stringify({ to: to || null }), notify: false }),
  /** Canva: where to sign in; Canva sends the browser back to Integrations (?connected= or ?connect_error=). */
  connect: (id: number) => api<{ url: string }>(`/integrations/${id}/connect`, { method: 'POST', notify: false }),
};

/** A grid sent to a Google Sheet (backend: sheet_syncs, App\Support\SheetSyncs). */
export interface SheetSync {
  id: number;
  meta_id: number;
  integration_id: number;
  spreadsheet_id: string;
  sheet_name: string;
  mode: 'replace' | 'append';
  schedule: 'hourly' | 'daily' | null;
  last_synced_at: string | null;
  last_rows: number | null;
  last_error: string | null;
  url: string;
}

export interface SheetSyncInput {
  integration_id: number;
  /** The spreadsheet's link (or id). */
  spreadsheet: string;
  sheet_name: string;
  mode: SheetSync['mode'];
  schedule: SheetSync['schedule'];
}

export const sheetSyncsApi = {
  list: (metaId: number) => api<{ integrations: { id: number; name: string; email: string | null }[]; syncs: SheetSync[] }>(`/metas/${metaId}/sheet-syncs`),
  create: (metaId: number, input: SheetSyncInput) => api<SheetSync>(`/metas/${metaId}/sheet-syncs`, { method: 'POST', body: JSON.stringify(input) }),
  update: (metaId: number, id: number, input: SheetSyncInput) => api<SheetSync>(`/metas/${metaId}/sheet-syncs/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  remove: (metaId: number, id: number) => api<void>(`/metas/${metaId}/sheet-syncs/${id}`, { method: 'DELETE' }),
  /** Sends it now. A failure is Google's or the grid's own message (shown on the row, not as an error dialog). */
  run: (metaId: number, id: number) => api<{ message: string; sync: SheetSync }>(`/metas/${metaId}/sheet-syncs/${id}/run`, { method: 'POST', notify: false }),
};

/** The signed-in person's own AI key for the assistant (backend: MyAiKeyController). The key is never sent back, only its last four characters. */
export type AiProvider = 'claude' | 'openai_compatible';

export interface MyAiKey {
  mine: { provider: AiProvider; base_url: string | null; model: string | null; last4: string | null; last_used_at: string | null; last_error: string | null } | null;
  /** Whose key and which AI the assistant uses for them; null: none, so the assistant is off. */
  uses: { source: 'user' | 'company' | 'platform'; provider: AiProvider; model: string | null } | null;
}

export interface MyAiKeyInput {
  provider: AiProvider;
  /** Empty keeps the saved key of the same provider. */
  api_key: string;
  base_url?: string;
  model?: string;
}

export const myAiKeyApi = {
  get: () => api<MyAiKey>('/user/ai'),
  /** Checked with the AI's server first: a refused key or a bad address comes back as a field error. */
  save: (input: MyAiKeyInput) => api<MyAiKey>('/user/ai', { method: 'PUT', body: JSON.stringify(input) }),
  remove: () => api<void>('/user/ai', { method: 'DELETE' }),
};
