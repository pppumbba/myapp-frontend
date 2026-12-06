import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUpRight, CheckCircle, MessageChatCircle, Send01, Stars02, XCircle } from '@untitledui/icons';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/base/buttons/button';
import { cx } from '@/utils/cx';
import { ApiError } from '../../lib/api';
import { assistantApi, type AssistantAction, type AssistantChange, type AssistantMessage } from '../../lib/assistantApi';
import { chatApi } from '../../lib/chatApi';
import { Alert } from '../ui';
import { MarkdownText } from './MarkdownText';
import { t } from '@/i18n';

/** Where the conversation is kept for this tab: the assistant page and the messenger share it. */
const STORE = 'assistant.chat';

/** The assistant's place outside apps: its pinned chat on the messages page. */
export const ASSISTANT_HREF = '/messages?chat=assistant';

/** A question waiting for the assistant (handed over from the command palette inside an app). */
const PENDING = 'assistant.pending';
const ASK = 'assistant:ask';

/**
 * Hands a question to the assistant in the messenger: kept until a conversation takes it (one
 * already open takes it at once; one opening takes it when it mounts).
 */
export function askAssistant(question: string) {
  sessionStorage.setItem(PENDING, question);
  window.dispatchEvent(new Event(ASK));
}

/** What it can be asked, shown before the first message. */
const SUGGESTIONS = ['Which apps do I have?', 'Open purchase orders', 'How many purchase orders are waiting for approval?', 'Show my unread chats'];

const load = (): AssistantMessage[] => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

export type AssistantChat = ReturnType<typeof useAssistantChat>;

/**
 * The AI command chat's conversation: what was said (kept for the tab), sending a message,
 * trying again after a failure, starting over, and running a button the assistant offered.
 */
export function useAssistantChat() {
  const navigate = useNavigate();
  const [messages, setMessages] = useState<AssistantMessage[]>(load);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sessionStorage.setItem(STORE, JSON.stringify(messages));
  }, [messages]);

  // A question handed over (askAssistant): taken now, and whenever another arrives.
  const sendRef = useRef<(text: string) => void>(() => undefined);
  useEffect(() => {
    const take = () => {
      const question = sessionStorage.getItem(PENDING);
      if (!question) return;
      sessionStorage.removeItem(PENDING);
      sendRef.current(question);
    };
    take();
    window.addEventListener(ASK, take);
    return () => window.removeEventListener(ASK, take);
  }, []);

  async function send(text: string, history = messages) {
    const content = text.trim();
    if (!content || busy) return;
    const next: AssistantMessage[] = [...history, { role: 'user', content }];
    setMessages(next);
    setError(null);
    setBusy(true);
    try {
      const { reply, actions } = await assistantApi.chat(next);
      setMessages([...next, { role: 'assistant', content: reply || t('Done.'), actions }]);
    } catch (err) {
      // The message stays, so Try again sends the same conversation.
      setError(err instanceof ApiError ? err.message : t('The assistant could not be reached. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  sendRef.current = (text) => void send(text);

  /** Updates one prepared change (in the message at messageIndex) with what became of it. */
  function settle(messageIndex: number, change: AssistantChange, patch: Partial<AssistantChange>) {
    setMessages((all) => all.map((m, i) => (i === messageIndex ? { ...m, actions: m.actions?.map((a) => (a === change ? { ...a, ...patch } : a)) } : m)));
  }

  /** Confirm on a change's card: sends it as the user; the usual toast or error dialog says how it went. */
  async function confirm(messageIndex: number, change: AssistantChange) {
    try {
      await assistantApi.confirm(change);
      settle(messageIndex, change, { state: 'done', error: undefined });
    } catch (err) {
      settle(messageIndex, change, { state: 'failed', error: err instanceof ApiError ? err.message : t('It could not be saved.') });
    }
  }

  function cancel(messageIndex: number, change: AssistantChange) {
    settle(messageIndex, change, { state: 'cancelled' });
  }

  /** The last message failed to get an answer: send the conversation again as it is. */
  function retry() {
    const last = messages[messages.length - 1];
    if (last?.role === 'user') void send(last.content, messages.slice(0, -1));
  }

  function startOver() {
    setMessages([]);
    setError(null);
  }

  /** A button it offered: go to a page, or open a chat in the messenger (changes have their own card). */
  function run(action: AssistantAction) {
    if (action.type === 'change') return;
    if (action.type === 'navigate') navigate(action.href);
    else if (action.type === 'chat') chatApi.show(action.chat_id);
    else
      chatApi.direct(action.user_id).then(
        (chat) => chatApi.show(chat.id),
        () => chatApi.show(null),
      );
  }

  return { messages, busy, error, send, retry, startOver, run, confirm, cancel };
}

/**
 * The conversation itself: the messages (or, before the first, what it can be asked), the
 * thinking skeleton, a failure with Try again, and the message box (Enter sends, Shift+Enter
 * makes a new line). It fills the height it is given and scrolls inside. compact: the size of the
 * messenger's chat box.
 */
export function AssistantThread({ chat, compact = false, autoFocus = true }: { chat: AssistantChat; compact?: boolean; autoFocus?: boolean }) {
  const { messages, busy, error, send, retry, run, confirm, cancel } = chat;
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages, busy, error]);

  // Back in the box once an answer arrives (the button was disabled while it worked).
  useEffect(() => {
    if (!busy) inputRef.current?.focus({ preventScroll: true });
  }, [busy]);

  function submit(text = draft) {
    if (!text.trim() || busy) return;
    setDraft('');
    void send(text);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <>
      <div className={cx('min-h-0 flex-1 overflow-y-auto', compact ? 'space-y-4 px-3 py-3' : 'space-y-5 px-4 py-5 sm:px-6')} aria-live="polite">
        {messages.length === 0 && !busy ? (
          <div className={cx('flex flex-col items-center text-center', compact ? 'px-1 py-6' : 'px-2 py-10')}>
            <span className={cx('flex items-center justify-center rounded-full bg-brand-secondary text-fg-brand-primary', compact ? 'size-10' : 'size-12')}>
              <Stars02 className={compact ? 'size-5' : 'size-6'} aria-hidden="true" />
            </span>
            <p className="mt-3 text-md font-semibold text-primary">{t('What can I help with?')}</p>
            <p className="mt-1 max-w-md text-sm text-tertiary">{t('Find an app or screen, count or look up records, open a chat, or add and change records. Every change waits for you to confirm it.')}</p>
            <div className={cx('flex flex-wrap justify-center gap-2', compact ? 'mt-4' : 'mt-5')}>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => submit(t(s))}
                  className={cx(
                    'rounded-full bg-primary font-medium text-secondary ring-1 ring-secondary outline-focus-ring transition duration-100 ease-linear ring-inset hover:bg-primary_hover focus-visible:outline-2',
                    compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
                  )}
                >
                  {t(s)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) => <Bubble key={i} message={m} onAction={run} onConfirm={(c) => confirm(i, c)} onCancel={(c) => cancel(i, c)} />)
        )}
        {busy && <Thinking />}
        {error && (
          <div className="space-y-2">
            <Alert>{error}</Alert>
            <Button size="sm" color="secondary" onPress={retry}>
              {t('Try again')}
            </Button>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className={cx('flex shrink-0 items-end gap-2 border-t border-secondary bg-primary', compact ? 'p-2.5' : 'p-3 sm:px-4')}>
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          placeholder={t('Ask or tell it what to open…')}
          aria-label={t('Message to the assistant')}
          maxLength={8000}
          autoFocus={autoFocus}
          className="max-h-40 min-h-10 flex-1 resize-none rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-hidden ring-inset placeholder:text-placeholder focus:ring-2 focus:ring-brand"
          style={{ fieldSizing: 'content' } as CSSProperties}
        />
        <Button type="submit" size={compact ? 'sm' : 'md'} iconLeading={Send01} isDisabled={!draft.trim() || busy} aria-label={t('Send')} />
      </form>
    </>
  );
}

/** One message: yours on the right, the assistant's on the left with its change cards and buttons under it. */
function Bubble({
  message,
  onAction,
  onConfirm,
  onCancel,
}: {
  message: AssistantMessage;
  onAction: (action: AssistantAction) => void;
  onConfirm: (change: AssistantChange) => Promise<void>;
  onCancel: (change: AssistantChange) => void;
}) {
  const buttons = (message.actions ?? []).filter((a) => a.type !== 'change');
  const changes = (message.actions ?? []).filter((a): a is AssistantChange => a.type === 'change');
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-solid px-3.5 py-2 text-sm whitespace-pre-wrap text-white">{message.content}</p>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-secondary text-fg-brand-primary" aria-hidden="true">
        <Stars02 className="size-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <MarkdownText text={message.content} />
        {changes.map((c, k) => (
          <ChangeCard key={k} change={c} onConfirm={() => onConfirm(c)} onCancel={() => onCancel(c)} />
        ))}
        {!!buttons.length && (
          <div className="flex flex-wrap gap-2">
            {buttons.map((a, k) => (
              <Button key={k} size="sm" color="secondary" iconLeading={a.type === 'navigate' ? ArrowUpRight : MessageChatCircle} onPress={() => onAction(a)}>
                {a.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A change the assistant prepared: what it does, the fields it sets, and Confirm / Cancel. Nothing
 * is saved before Confirm; afterwards the card says it was saved or cancelled, or why it failed
 * (then it can be confirmed again).
 */
function ChangeCard({ change, onConfirm, onCancel }: { change: AssistantChange; onConfirm: () => Promise<void>; onCancel: () => void }) {
  const [saving, setSaving] = useState(false);
  const open = !change.state || change.state === 'failed';

  async function press() {
    setSaving(true);
    try {
      await onConfirm();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label={change.label} className={cx('rounded-xl bg-primary p-3 ring-1 ring-inset', change.danger ? 'ring-error_subtle' : 'ring-secondary')}>
      <p className="text-sm font-semibold text-primary">{change.label}</p>
      {change.summary && <p className="mt-0.5 text-sm text-tertiary">{change.summary}</p>}
      {change.fields.length > 0 && (
        <dl className="mt-2.5 divide-y divide-secondary rounded-lg bg-secondary px-3 text-sm">
          {change.fields.map((f, k) => (
            <div key={k} className="flex gap-3 py-1.5">
              <dt className="w-2/5 shrink-0 truncate text-tertiary">{f.label}</dt>
              <dd className="min-w-0 flex-1 break-words text-primary">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {change.state === 'failed' && <p className="mt-2 text-sm text-error-primary">{change.error}</p>}
      {open ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" color={change.danger ? 'primary-destructive' : 'primary'} isLoading={saving} showTextWhileLoading onPress={() => void press()}>
            {change.state === 'failed' ? t('Try again') : t('Confirm')}
          </Button>
          <Button size="sm" color="secondary" isDisabled={saving} onPress={onCancel}>
            {t('Cancel')}
          </Button>
        </div>
      ) : (
        <p role="status" className={cx('mt-2.5 flex items-center gap-1.5 text-sm font-medium', change.state === 'done' ? 'text-success-primary' : 'text-tertiary')}>
          {change.state === 'done' ? <CheckCircle className="size-4" aria-hidden="true" /> : <XCircle className="size-4" aria-hidden="true" />}
          {change.state === 'done' ? t('Saved') : t('Cancelled')}
        </p>
      )}
    </section>
  );
}

/** While it works: its mark and a pulsing line, as the app's other skeletons. */
function Thinking() {
  return (
    <div className="flex gap-3" aria-busy="true" aria-label={t('The assistant is thinking')}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-secondary text-fg-brand-primary">
        <Stars02 className="size-4 motion-safe:animate-pulse" aria-hidden="true" />
      </span>
      <div className="flex-1 space-y-2 pt-1.5 motion-safe:[&_.bone]:animate-pulse">
        <div className="bone h-3.5 w-3/5 rounded bg-secondary" />
        <div className="bone h-3.5 w-2/5 rounded bg-secondary" />
      </div>
    </div>
  );
}
