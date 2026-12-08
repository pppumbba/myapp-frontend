import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, MessageChatCircle } from '@untitledui/icons';
import { Link, useSearchParams } from 'react-router-dom';
import { cx } from '@/utils/cx';
import { useAuth, type User } from '../auth/AuthContext';
import { useBreakpoint } from '../hooks/use-breakpoint';
import { api } from '../lib/api';
import { SHOW_CHAT, type ChatSummary, type ShowChatTarget } from '../lib/chatApi';
import { HomeLayout } from '../components/HomeHeader';
import { AssistantConversation, ChatList, Conversation, GroupForm, MessengerOnPage } from '../components/messenger/Messenger';
import { useMessenger } from '../components/messenger/useMessenger';
import { AppView } from '../render/AppView';
import { useMetaDef } from '../render/definitions';
import { t } from '@/i18n';

/**
 * The messenger as a page: the chats down the side and the open one beside them (on a phone, one
 * at a time). The same parts and polling as the chat box, which hides itself here; the open chat
 * is in the address (?chat=), so it can be linked to, reloaded and gone back from. As Profile:
 * opened from an app (?app=), it shows in that app's frame, its menu around it and no way back;
 * otherwise like home, the top bar over it.
 */
export default function MessagesPage() {
  const { user, updateUser } = useAuth();
  const [params] = useSearchParams();
  const appId = Number(params.get('app')) || null;
  const { def, error } = useMetaDef(appId);

  // An app that can't be opened (gone, or not yours to view): the page on its own instead.
  if (appId && !error) {
    return (
      <MessengerOnPage.Provider value>
        {def ? <AppView def={def}>{user && <MessagesFor user={user} updateUser={updateUser} inApp />}</AppView> : <div className="min-h-screen" aria-busy="true" />}
      </MessengerOnPage.Provider>
    );
  }
  return (
    <MessengerOnPage.Provider value>
      <HomeLayout>
        <Link to="/" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-tertiary hover:text-tertiary_hover">
          <ArrowLeft className="size-5 text-fg-quaternary" />
          {t('Home')}
        </Link>
        {user && <MessagesFor user={user} updateUser={updateUser} />}
      </HomeLayout>
    </MessengerOnPage.Provider>
  );
}

function MessagesFor({ user, updateUser, inApp = false }: { user: User; updateUser: (u: User) => void; /** In an app's frame: no top bar or back link above it, so it can be taller. */ inApp?: boolean }) {
  const [params, setParams] = useSearchParams();
  // The AI assistant, only while the server has an API key for it.
  const assistantOn = !!useAuth().access?.assistant;
  // ?chat= a chat's id, or "assistant" for the AI assistant's conversation.
  const assistant = assistantOn && params.get('chat') === 'assistant';
  const chatId = Number(params.get('chat')) || null;
  // The new group form, or adding people to a group (addTo), in place of the conversation.
  const [group, setGroup] = useState<{ addTo?: ChatSummary } | null>(null);
  const wide = useBreakpoint('lg');
  const sound = user.preferences?.chat_sound !== false;
  const m = useMessenger({ userId: user.id, visible: chatId !== null && !group, sound });
  const current = chatId ? m.chats?.find((c) => c.id === chatId) : undefined;

  // The address says which chat is open; the messenger follows it.
  const { openChat } = m;
  useEffect(() => {
    openChat(chatId);
  }, [chatId, openChat]);

  const show = useCallback(
    (id: number | 'assistant' | null) => {
      setGroup(null);
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (id) next.set('chat', String(id));
          else next.delete('chat');
          return next;
        },
        { replace: id === null },
      );
    },
    [setParams],
  );

  // The command palette and shared records open chats here too (the chat box is hidden).
  useEffect(() => {
    const onShow = (e: Event) => {
      const target = (e as CustomEvent<ShowChatTarget>).detail;
      if (target === 'group') {
        setGroup({});
      } else {
        show(typeof target === 'number' || target === 'assistant' ? target : null);
      }
    };
    window.addEventListener(SHOW_CHAT, onShow);
    return () => window.removeEventListener(SHOW_CHAT, onShow);
  }, [show]);

  async function toggleSound() {
    try {
      updateUser(await api<User>('/user/preferences', { method: 'PUT', body: JSON.stringify({ chat_sound: !sound }), notify: false }));
    } catch {
      // Left as it was; the button shows the saved state.
    }
  }

  // On a phone the list and the chat take turns; side by side, both show.
  const detailOpen = chatId !== null || assistant || group !== null;

  return (
    <div className={cx('grid min-h-[28rem]', inApp ? 'h-[calc(100dvh-5rem)]' : 'h-[calc(100dvh-9.5rem)]', 'overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary lg:grid-cols-[22rem_minmax(0,1fr)]')}>
      <aside aria-label={t('Chats')} className={cx('min-h-0 flex-col border-secondary lg:flex lg:border-r', detailOpen ? 'hidden' : 'flex')}>
        <ChatList
          chats={m.chats}
          userId={user.id}
          sound={sound}
          onSound={toggleSound}
          onOpen={show}
          onNewGroup={() => setGroup({})}
          onAssistant={assistantOn ? () => show('assistant') : undefined}
          onStarted={(chat) => {
            m.upsert(chat);
            show(chat.id);
          }}
        />
      </aside>

      <section aria-label={assistant ? t('Assistant') : (current?.name ?? t('Conversation'))} className={cx('min-h-0 flex-col lg:flex', detailOpen ? 'flex' : 'hidden')}>
        {group ? (
          <GroupForm
            addTo={group.addTo}
            onBack={() => setGroup(null)}
            onDone={(chat) => {
              m.upsert(chat);
              show(chat.id);
            }}
          />
        ) : assistant ? (
          // The list is beside it when wide: no way back needed.
          <AssistantConversation onBack={wide ? undefined : () => show(null)} />
        ) : chatId && m.open ? (
          <Conversation
            key={chatId}
            chat={current}
            open={m.open}
            userId={user.id}
            // The list is beside it when wide: no way back needed.
            onBack={wide ? undefined : () => show(null)}
            onSend={m.send}
            onTyping={m.typing}
            onOlder={m.loadOlder}
            onChanged={m.upsert}
            onAdd={(chat) => setGroup({ addTo: chat })}
            onLeft={(id) => {
              m.forget(id);
              show(null);
            }}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-secondary text-fg-brand-primary">
              <MessageChatCircle className="size-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-md font-semibold text-primary">{t('Pick a chat')}</p>
            <p className="mt-1 max-w-sm text-sm text-tertiary">{t('Choose one on the left, search for a person to start one, or make a group.')}</p>
          </div>
        )}
      </section>
    </div>
  );
}
