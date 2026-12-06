import { api } from './api';

/** One message of the AI command chat, as the page keeps it and sends it back. */
export interface AssistantMessage {
  role: 'user' | 'assistant';
  content: string;
  /** Buttons the assistant offered with this reply. */
  actions?: AssistantAction[];
}

/** A change the assistant prepared, and what became of it once the user acted on its card. */
export interface AssistantChange {
  type: 'change';
  label: string;
  /** One sentence: what confirming does. */
  summary: string;
  /** The request confirming sends, to the usual endpoint, as the user. */
  method: 'POST' | 'PUT' | 'DELETE';
  path: string;
  body: Record<string, unknown>;
  /** What the card lists: each field's label and value. */
  fields: { label: string; value: string }[];
  /** Deleting: the Confirm button is red. */
  danger?: boolean;
  state?: 'done' | 'cancelled' | 'failed';
  /** Why it failed, as the server said. */
  error?: string;
}

/** A button the assistant offers: go to a page, open a chat (an existing one, or a direct one with a person), or confirm a change. */
export type AssistantAction =
  | { type: 'navigate'; label: string; href: string }
  | { type: 'chat'; label: string; chat_id: number }
  | { type: 'direct_chat'; label: string; user_id: number }
  | AssistantChange;

/** A reply as text for the model: what it said, then what became of the changes it prepared. */
function asText(m: AssistantMessage): string {
  const outcomes = (m.actions ?? [])
    .filter((a): a is AssistantChange => a.type === 'change')
    .map((c) =>
      c.state === 'done' ? `[The user confirmed "${c.label}" and it was saved.]`
      : c.state === 'cancelled' ? `[The user cancelled "${c.label}".]`
      : c.state === 'failed' ? `[The user confirmed "${c.label}" but saving failed: ${c.error ?? 'unknown error'}.]`
      : `[The user has not acted on "${c.label}" yet.]`,
    );
  return [m.content, ...outcomes].join('\n\n');
}

/** The AI command chat's backend (AssistantController). The page shows its own errors (notify: false). */
export const assistantApi = {
  /** Sends the conversation so far (text only), the user's message last; answers the reply and its buttons. */
  chat: (messages: AssistantMessage[]) =>
    api<{ reply: string; actions: AssistantAction[] }>('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ messages: messages.map((m) => ({ role: m.role, content: m.role === 'assistant' ? asText(m) : m.content })) }),
      notify: false,
    }),

  /** Sends a confirmed change: the prepared request, as the user (the usual toast or error dialog shows). */
  confirm: (change: AssistantChange) =>
    api<unknown>(change.path, { method: change.method, ...(change.method === 'DELETE' ? {} : { body: JSON.stringify(change.body) }) }),
};
