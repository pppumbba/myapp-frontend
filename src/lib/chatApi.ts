import { api } from './api';

export interface ChatMessage {
  id: number;
  chat_id: number;
  user_id: number | null;
  user_name: string | null;
  /** The sender's photo file (avatarUrl()); null: initials. */
  user_avatar?: string | null;
  /** system: a line the messenger wrote (joined, left, renamed); record: a shared grid row (data), the body its note. */
  kind: 'text' | 'system' | 'record';
  body: string;
  data?: SharedRecord | SocialMessageData | null;
  created_at: string;
}

/** A grid row shared into a chat: the values as the sender saw them, and where to open it (/app/{meta_id}?row={record_id}). */
export interface SharedRecord {
  meta_id: number;
  record_id: string;
  title: string;
  fields: { label: string; value: string }[];
}

/** A Facebook or Instagram message: Meta's id, and whether the person or the Page wrote it. */
export interface SocialMessageData {
  social: { platform: 'facebook' | 'instagram' | 'viber' | 'whatsapp'; mid: string; side: 'person' | 'page'; attachments?: { type: string; url: string | null }[] };
  from?: string;
}

export interface ChatSummary {
  id: number;
  /** social: a person writing to the company's Facebook Page or Instagram (the shared inbox). */
  type: 'direct' | 'group' | 'social';
  /** A direct chat is named after the other person. */
  name: string;
  /** A direct chat: the other person's photo file; a group has none. */
  avatar?: string | null;
  members: { id: number; name: string; avatar?: string | null }[];
  last: ChatMessage | null;
  unread: number;
  /** Names of the others typing now. */
  typing: string[];
  /** A social chat: where the person wrote from, whether it can be answered now, and until when (null: no limit known). */
  social?: { platform: 'facebook' | 'instagram' | 'viber' | 'whatsapp'; integration_id: number; picture: string | null; username: string | null; can_reply: boolean; reply_until: string | null } | null;
}

/** Whether a message is the company's side of a chat: one's own, or in a social chat any reply from the Page. */
export function isOwnSide(msg: ChatMessage, userId: number, social: boolean): boolean {
  if (!social) return msg.user_id === userId;
  return msg.user_id !== null || (msg.data as SocialMessageData | null | undefined)?.social?.side === 'page';
}

export interface OpenChat {
  chat_id: number;
  messages: ChatMessage[];
  /** Older messages exist before the first one given (only on the first load). */
  more: boolean;
  typing: string[];
  /** user id → the last message id they have read. */
  read: Record<string, number>;
}

export interface ChatPoll {
  unread: number;
  chats: ChatSummary[];
  open: OpenChat | null;
}

export interface Person {
  id: number;
  name: string;
  email: string;
  avatar?: string | null;
}

export const SHOW_CHAT = 'messenger:show';

/** What SHOW_CHAT opens the messenger on: a chat, its list of chats (null), the new group form, or the AI assistant. */
export type ShowChatTarget = number | null | 'group' | 'assistant';

/** Where chat changes are pushed from (Centrifugo), or url null when the server only answers polls. */
export interface ChatRealtime {
  url: string | null;
  token?: string;
  expires_at?: number;
}

const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });

/** The messenger's backend (ChatController). Clients poll; writes here show no toast and keep cached screens (see api.ts). */
export const chatApi = {
  poll: (open?: number | null, after = 0) => api<ChatPoll>(`/chats/poll${open ? `?open=${open}&after=${after}` : ''}`, { notify: false }),
  realtime: () => api<ChatRealtime>('/chats/realtime', { notify: false }),
  older: (chatId: number, before: number) => api<{ messages: ChatMessage[]; more: boolean }>(`/chats/${chatId}/messages?before=${before}`),
  direct: (userId: number) => post<ChatSummary>('/chats/direct', { user_id: userId }),
  group: (name: string, userIds: number[]) => post<ChatSummary>('/chats', { name, user_ids: userIds }),
  rename: (chatId: number, name: string) => api<ChatSummary>(`/chats/${chatId}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  add: (chatId: number, userIds: number[]) => post<ChatSummary>(`/chats/${chatId}/members`, { user_ids: userIds }),
  leave: (chatId: number) => api<{ left: boolean }>(`/chats/${chatId}/members/me`, { method: 'DELETE' }),
  /** An approved WhatsApp template into a WhatsApp conversation. */
  sendTemplate: (chatId: number, name: string, language: string, values: string[]) => post<{ id: number }>(`/chats/${chatId}/template`, { name, language, values }),
  send: (chatId: number, body: string, record?: SharedRecord) => post<ChatMessage>(`/chats/${chatId}/messages`, record ? { body, record } : { body }),
  read: (chatId: number, messageId: number) => api(`/chats/${chatId}/read`, { method: 'POST', body: JSON.stringify({ message_id: messageId }), notify: false }),
  typing: (chatId: number) => api(`/chats/${chatId}/typing`, { method: 'POST', notify: false }),
  /** The messenger opens on this chat (after sharing a record into it, from the command palette), its list (null) or the new group form. */
  show: (target: ShowChatTarget = null) => window.dispatchEvent(new CustomEvent<ShowChatTarget>(SHOW_CHAT, { detail: target })),
  people: (q: string) => api<Person[]>(`/chats/people?q=${encodeURIComponent(q)}`),
  search: (q: string) => api<ChatMessage[]>(`/chats/search?q=${encodeURIComponent(q)}`),
};

/**
 * Whose face a direct chat shows: the other member (by id, so the generated avatar matches theirs
 * everywhere else), with the chat's photo file, which is theirs.
 */
export const chatAvatarOwner = (chat: Pick<ChatSummary, 'avatar' | 'members' | 'name'>, meId?: number | null) => {
  const other = chat.members.find((m) => m.id !== meId);
  return { avatar: chat.avatar ?? other?.avatar ?? null, id: other?.id ?? null, name: chat.name };
};
