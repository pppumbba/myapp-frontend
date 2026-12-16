import { api } from './api';
import type { FileInfo } from './contentApi';

/**
 * Figma and Canva (backend: App\Support\DesignImports, DesignImportsController): connections,
 * a Figma file's frames, Canva's designs and brand templates, pictures kept from them (their
 * url stays the same when refreshed), a Figma frame as a drawing, and a Canva template filled
 * from a record.
 */
export interface DesignConnection {
  id: number;
  name: string;
  provider: 'figma' | 'canva';
  /** Canva: signed in (Connect to Canva on the Integrations page). */
  connected: boolean;
}

export interface FigmaFrame {
  id: string;
  name: string;
  page: string;
  width: number;
  height: number;
  /** Figma's own preview link (short-lived). */
  thumbnail: string | null;
}

export interface CanvaDesign {
  id: string;
  title: string;
  thumbnail: string | null;
  pages: number | null;
  edit_url: string | null;
}

export interface CanvaTemplate {
  id: string;
  title: string;
  thumbnail: string | null;
}

/** A picture kept from Figma or Canva. */
export interface DesignImport {
  id: number;
  uid: string;
  url: string;
  provider: 'figma' | 'canva';
  integration_id: number | null;
  source_key: string;
  source_node: string | null;
  source_url: string | null;
  name: string;
  format: 'png' | 'jpg' | 'pdf' | 'gif' | 'webp';
  scale: number | null;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  synced_at: string | null;
  last_error: string | null;
}

export interface DesignImportInput {
  integration_id: number;
  source_key: string;
  source_node?: string | null;
  source_url?: string | null;
  name: string;
  format: 'png' | 'jpg' | 'pdf';
  scale?: number | null;
}

/** A form's Canva template fill (json_config.canva). */
export interface CanvaSettings {
  integration_id?: number | null;
  template_id: string;
  template_name?: string | null;
  /** Template field → the form's field_path. */
  fields: Record<string, string>;
  format: 'pdf' | 'png' | 'jpg';
  /** The file field the result is kept in. */
  file_field: string;
  /** Names the design in Canva, after the template's name. */
  title_field?: string | null;
}

/** A design: picture, an address documents keep for it (refreshes show in PDFs too). */
export const designSrc = (picture: Pick<DesignImport, 'uid'>) => `design:${picture.uid}`;

export const designApi = {
  connections: () => api<DesignConnection[]>('/design/connections', { notify: false }),
  imports: (provider?: 'figma' | 'canva') => api<DesignImport[]>(`/design-imports${provider ? `?provider=${provider}` : ''}`),
  frames: (integrationId: number, link: string) =>
    api<{ file_key: string; node_id: string | null; name: string; frames: FigmaFrame[] }>('/design/figma/frames', {
      method: 'POST',
      body: JSON.stringify({ integration_id: integrationId, link }),
      notify: false,
    }),
  designs: (integrationId: number, query: string, continuation?: string | null) =>
    api<{ items: CanvaDesign[]; continuation: string | null }>(
      `/design/canva/${integrationId}/designs?${new URLSearchParams({ query, ...(continuation ? { continuation } : {}) })}`,
      { notify: false },
    ),
  templates: (integrationId: number, continuation?: string | null) =>
    api<{ items: CanvaTemplate[]; continuation: string | null }>(`/design/canva/${integrationId}/templates${continuation ? `?continuation=${encodeURIComponent(continuation)}` : ''}`, {
      notify: false,
    }),
  dataset: (integrationId: number, templateId: string) =>
    api<Record<string, 'text' | 'image'>>(`/design/canva/${integrationId}/templates/${encodeURIComponent(templateId)}/dataset`, { notify: false }),
  keep: (input: DesignImportInput) => api<DesignImport>('/design-imports', { method: 'POST', body: JSON.stringify(input), notify: false }),
  refresh: (id: number) => api<DesignImport>(`/design-imports/${id}/refresh`, { method: 'POST', notify: false }),
  remove: (id: number) => api<void>(`/design-imports/${id}`, { method: 'DELETE' }),
  drawing: (integrationId: number, link: string, nodeId?: string | null) =>
    api<{ drawing: unknown }>('/design/figma/drawing', { method: 'POST', body: JSON.stringify({ integration_id: integrationId, link, node_id: nodeId ?? null }), notify: false }),
  toFile: (metaId: number, paramId: number, designImportId: number) =>
    api<FileInfo>(`/metas/${metaId}/files/design`, { method: 'POST', body: JSON.stringify({ param_id: paramId, design_import_id: designImportId }), notify: false }),
  fill: (metaId: number, recordId: string | number) =>
    api<{ content: FileInfo; design_url: string | null }>(`/metas/${metaId}/records/${recordId}/canva`, { method: 'POST', notify: false }),
};
