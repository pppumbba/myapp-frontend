import { api } from './api';

/** One meta in a person's list, newest first; at is when it was starred, opened or shared. */
export interface LibraryEntry {
  meta_id: number;
  at: string;
  /** Shared with me only: who shared it. */
  by?: { id: number; name: string } | null;
}

/** One of the apps the user opens most: how many times, and when last. */
export interface FrequentApp {
  meta_id: number;
  count: number;
  at: string;
}

export interface MetaLibrary {
  starred: LibraryEntry[];
  recent: LibraryEntry[];
  shared: LibraryEntry[];
}

export interface SharePerson {
  id: number;
  name: string;
  email: string;
  avatar: string | null;
  is_admin?: boolean;
}

export interface MetaShares {
  shared: (SharePerson & { shared_at: string; by: string | null })[];
  /** Admins and builders it can be shared with. */
  people: SharePerson[];
}

/** The Meta studio's Starred, Recent and Shared with me lists, and sharing a meta. */
export const libraryApi = {
  get: () => api<MetaLibrary>('/metas/library'),
  star: (metaId: number) => api<void>(`/metas/${metaId}/star`, { method: 'PUT', notify: false }),
  unstar: (metaId: number) => api<void>(`/metas/${metaId}/star`, { method: 'DELETE', notify: false }),
  /** The meta was opened, for Recent. */
  viewed: (metaId: number) => api<void>(`/metas/${metaId}/viewed`, { method: 'POST', notify: false }),
  /** Opened as its users see it (/app/... or a link app's tile): counted for Frequently used apps. */
  opened: (metaId: number) => api<void>(`/metas/${metaId}/viewed`, { method: 'POST', body: JSON.stringify({ open: true }), notify: false }),
  /** The apps the user opens most, most opened first. */
  frequent: () => api<FrequentApp[]>('/apps/frequent'),
  shares: (metaId: number) => api<MetaShares>(`/metas/${metaId}/shares`),
  share: (metaId: number, userIds: number[]) => api<{ shared: number; added: number }>(`/metas/${metaId}/shares`, { method: 'PUT', body: JSON.stringify({ user_ids: userIds }) }),
};
