import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Circle, Edit05, MessageChatCircle, Stars02, Users01, UsersPlus } from '@untitledui/icons';
import { Avatar } from '@/components/base/avatar/avatar';
import { chatApi, chatAvatarOwner, type ChatSummary, type Person } from '../lib/chatApi';
import { avatarUrl } from '../lib/avatarApi';
import { initials } from '../lib/initials';
import { useFilter } from 'react-aria';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { metaApi, type Meta } from '../lib/metaApi';
import { useScreens } from '../lib/screenApi';
import { MENU_ICONS, allowedMenu, menuLabel, screenParts, screenPath, screens, trail } from '../render/AppView';
import { loadDef, type MetaDef } from '../render/definitions';
import { AppImage } from './AppArt';
import { CommandPalette, useCommandKey, type PaletteHit } from './CommandPalette';
import { PaletteContext, type OpenMeta } from './commandPaletteContext';
import { messagesHref } from '../render/appContext';
import { ASSISTANT_HREF, askAssistant } from './assistant/AssistantChat';
import { t } from '@/i18n';
import { appHref } from '../lib/appLink';

/**
 * The one command palette, for every page: Ctrl/⌘ K opens it anywhere once signed in (with a
 * customer open), and the search pill and icons open it too. It finds apps and their screens,
 * chats and people, and offers to edit the metas showing on the page.
 */
export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const { user, customer } = useAuth();
  const signedIn = !!user && !!customer;
  const [isOpen, setOpen] = useState(false);
  const open = useCallback(() => {
    if (signedIn) setOpen(true);
  }, [signedIn]);
  useCommandKey(open);
  // The metas the page shows (AppView, RunMeta), for "Edit … in the meta editor".
  const [openMetas, setOpenMetas] = useState<OpenMeta[]>([]);
  const control = useMemo(() => ({ open, setOpenMetas }), [open]);

  return (
    <PaletteContext.Provider value={control}>
      {children}
      {isOpen && signedIn && <AppPalette openMetas={openMetas} onOpenChange={setOpen} />}
    </PaletteContext.Provider>
  );
}

/** An app's menu as loaded for the palette: its definition, or that it could not be loaded. */
type Menu = MetaDef | 'error';

/**
 * The apps, once loaded, and nothing else until asked: an app's chevron loads its menu and shows
 * its screens under it (pressed again, hides them). Typing finds apps by name or code, and the
 * screens of the apps already open by name or group.
 */
function AppPalette({ openMetas, onOpenChange }: { openMetas: OpenMeta[]; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const { can, access } = useAuth();
  const { contains } = useFilter({ sensitivity: 'base' });

  const [apps, setApps] = useState<Meta[] | null>(null);
  useEffect(() => {
    let live = true;
    metaApi
      .list()
      .then((metas) => live && setApps(metas.filter((m) => m.type?.code === 'app')))
      .catch(() => live && setApps([]));
    return () => {
      live = false;
    };
  }, []);

  // Apps whose screens show, and the menus loaded so far (kept when an app is shut again).
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [menus, setMenus] = useState<Map<number, Menu>>(() => new Map());

  const toggle = (appId: number) => {
    const next = new Set(expanded);
    if (next.has(appId)) {
      next.delete(appId);
    } else {
      next.add(appId);
      if (!menus.has(appId)) {
        loadDef(appId).then(
          (def) => setMenus((m) => new Map(m).set(appId, def)),
          () => setMenus((m) => new Map(m).set(appId, 'error')),
        );
      }
    }
    setExpanded(next);
  };

  const screenList = useScreens();
  // Each loaded app's screens as rows: only those this user may open, linked as its menu links them.
  const screenRows = useMemo(() => {
    const paths = new Map((screenList ?? []).map((sc) => [sc.id, sc.path]));
    const rows = new Map<number, PaletteHit[]>();
    for (const [appId, def] of menus) {
      if (def === 'error') continue;
      const menu = allowedMenu(def.params, (id) => can(id, 'view'));
      const parts = screenParts(def.params);
      rows.set(
        appId,
        screens(menu).map((p) => ({
          id: `${appId}:${p.id}`,
          label: menuLabel(p),
          supportingText: (trail(menu, p.id) ?? []).slice(0, -1).map(menuLabel).join(' / ') || undefined,
          icon: (p.icon_cls && MENU_ICONS[p.icon_cls]) || Circle,
          indent: true,
          href: (p.ref_meta_id && paths.get(p.ref_meta_id)) || screenPath(def.meta, parts.get(p.id) ?? String(p.id)),
          newTab: true,
        })),
      );
    }
    return rows;
  }, [menus, screenList, can]);

  /** A note under an open app instead of screens (loading, failed, or none). */
  const note = (appId: number, key: string, label: string, extra: Partial<PaletteHit> = {}): PaletteHit => ({ id: `${appId}:${key}`, label, href: '', indent: true, disabled: true, ...extra });

  /** What shows under an open app: its screens (those matching, when some do), or a note. */
  const under = (app: Meta, query: string): PaletteHit[] => {
    const menu = menus.get(app.id);
    if (!menu) return [note(app.id, 'loading-1', '', { skeleton: true }), note(app.id, 'loading-2', '', { skeleton: true })];
    if (menu === 'error') return [note(app.id, 'error', t('Its screens could not be loaded.'))];
    const rows = screenRows.get(app.id) ?? [];
    if (!rows.length) return [note(app.id, 'none', t('This app has no screens yet'))];
    const matching = query ? rows.filter((r) => contains(r.label, query) || (!!r.supportingText && contains(r.supportingText, query))) : [];
    return matching.length ? matching : rows;
  };

  const appResults = (query: string): PaletteHit[] =>
    (apps ?? []).flatMap((app) => {
      const open = expanded.has(app.id);
      if (query) {
        const appMatches = contains(app.label_name || app.name, query) || contains(app.code ?? '', query);
        const screenMatches = open && (screenRows.get(app.id) ?? []).some((r) => contains(r.label, query) || (!!r.supportingText && contains(r.supportingText, query)));
        if (!appMatches && !screenMatches) return [];
      }
      const row: PaletteHit = {
        id: `app-${app.id}`,
        label: app.label_name || app.name,
        supportingText: app.code,
        media: <AppImage app={app} variant="icon" className="size-9 shrink-0 rounded-lg ring-1 ring-black/5" />,
        href: appHref(app),
        newTab: true,
        expanded: open,
      };
      return open ? [row, ...under(app, query)] : [row];
    });

  // The messages page opens inside the app on screen, as Profile does.
  const messenger = useMessengerResults(onOpenChange, openMetas.find((m) => m.app)?.id ?? null);
  const editing = useEditResults(openMetas);
  // The AI assistant: first with nothing typed; with something typed, last, asking it that.
  // Inside an app it opens in the messenger box, so the app stays on screen; elsewhere, its chat on the messages page.
  const inApp = openMetas.some((m) => m.app);
  const ask = (query: string): PaletteHit => ({
    id: 'assistant',
    label: query ? t('Ask the assistant: “{query}”', { query }) : t('Ask the assistant'),
    supportingText: t('Find, count, open and change things in your own words'),
    icon: Stars02,
    group: t('Assistant'),
    ...(inApp
      ? {
          run: () => {
            if (query) askAssistant(query);
            chatApi.show('assistant');
          },
        }
      : {
          run: () => {
            if (query) askAssistant(query);
            navigate(ASSISTANT_HREF);
          },
        }),
  });
  // Not offered while the server has no API key for it.
  const offered = !!access?.assistant;
  const results = (query: string): PaletteHit[] => [
    ...(query || !offered ? [] : [ask(query)]),
    ...editing(query),
    ...messenger.results(query),
    ...appResults(query).map((h) => ({ ...h, group: t('Apps') })),
    ...(query && offered ? [ask(query)] : []),
  ];

  return (
    <CommandPalette
      isOpen
      onOpenChange={onOpenChange}
      label={t('Search')}
      placeholder={t('Search apps, chats and people')}
      results={results}
      loading={() => !apps}
      emptyText={t('You have no apps yet.')}
      onPick={(hit) => (hit.run ? hit.run() : hit.href && navigate(hit.href))}
      onToggle={(hit) => toggle(Number(hit.id.replace('app-', '')))}
      onQueryChange={messenger.setQuery}
    />
  );
}

/** A meta showing on the page that this user may change, with its type's name. */
type EditableMeta = OpenMeta & { type?: string };

/**
 * "Edit … in the meta editor" for each meta showing on the page that this user may change (the
 * screen first, then its app): shown with nothing typed, and when the search matches its name or
 * "edit" / "meta". The metas load from the session cache on opening, to check who made them.
 */
function useEditResults(openMetas: OpenMeta[]) {
  const { designs } = useAuth();
  const { contains } = useFilter({ sensitivity: 'base' });
  const [editable, setEditable] = useState<EditableMeta[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all(openMetas.map((m) => loadDef(m.id).then((def): EditableMeta | null => (designs(def.meta) ? { ...m, type: def.meta.type?.name } : null), () => null))).then(
      (list) => live && setEditable(list.filter((m): m is EditableMeta => !!m)),
    );
    return () => {
      live = false;
    };
  }, [openMetas, designs]);

  const group = t('Meta editor');
  return (query: string): PaletteHit[] =>
    editable
      .filter((m) => !query || contains(m.label, query) || contains(t('Edit'), query) || contains('meta', query) || contains(group, query))
      .map((m) => ({
        id: `edit-${m.id}`,
        label: t('Edit {name}', { name: m.label }),
        supportingText: m.type ? t('{type} · open it in the meta editor', { type: m.type }) : t('Open it in the meta editor'),
        icon: Edit05,
        group,
        href: `/metas/${m.id}`,
        newTab: true,
      }));
}

/** At most this many chats, and people, when searching. */
const CHATS_SHOWN = 6;
const PEOPLE_SHOWN = 5;

/**
 * The messenger's part of the palette. Its commands (open the messages, start a group) always,
 * matched by name once something is typed; then the chats whose name or members match, and from
 * two letters the people to start a direct chat with. Each opens the messenger box where it is.
 */
function useMessengerResults(onOpenChange: (open: boolean) => void, appId: number | null) {
  const { user } = useAuth();
  const { contains } = useFilter({ sensitivity: 'base' });

  const [chats, setChats] = useState<ChatSummary[]>([]);
  useEffect(() => {
    let live = true;
    chatApi.poll().then(
      (r) => live && setChats(r.chats),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  // People, asked of the server a moment after typing stops (from two letters on).
  const [peopleQuery, setPeopleQuery] = useState('');
  const [people, setPeople] = useState<{ q: string; list: Person[] }>({ q: '', list: [] });
  useEffect(() => {
    if (peopleQuery.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      chatApi.people(peopleQuery).then(
        (list) => live && setPeople({ q: peopleQuery, list }),
        () => undefined,
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [peopleQuery]);

  const group = t('Messenger');
  const commands: PaletteHit[] = [
    { id: 'chat-open', label: t('Open messages'), supportingText: t('Your chats and groups'), icon: MessageChatCircle, group, run: () => chatApi.show(null) },
    { id: 'chat-page', label: t('Messages page'), supportingText: t('Your chats on a page of their own'), icon: MessageChatCircle, group, href: messagesHref(appId) },
    { id: 'chat-group', label: t('New group chat'), supportingText: t('Pick people and give it a name'), icon: UsersPlus, group, run: () => chatApi.show('group') },
  ];

  const results = (query: string): PaletteHit[] => {
    if (!query) return commands;

    const shownCommands = commands.filter((c) => contains(c.label, query));
    const chatRows = chats
      .filter((c) => contains(c.name, query) || c.members.some((p) => contains(p.name, query)))
      .slice(0, CHATS_SHOWN)
      .map(
        (c): PaletteHit => ({
          id: `chat-${c.id}`,
          label: c.name,
          supportingText: c.unread ? t('{count} unread', { count: c.unread }) : c.type === 'group' ? t('{count} members', { count: c.members.length }) : t('Direct chat'),
          media: c.type === 'group' ? <Avatar size="sm" placeholderIcon={Users01} alt={c.name} /> : <Avatar size="sm" src={avatarUrl(chatAvatarOwner(c, user?.id))} initials={initials(c.name)} alt={c.name} />,
          group: t('Chats'),
          run: () => chatApi.show(c.id),
        }),
      );
    const personRows =
      query.length >= 2 && people.q === query
        ? people.list
            .filter((p) => p.id !== user?.id)
            .slice(0, PEOPLE_SHOWN)
            .map(
              (p): PaletteHit => ({
                id: `person-${p.id}`,
                label: p.name,
                supportingText: p.email,
                media: <Avatar size="sm" src={avatarUrl(p)} initials={initials(p.name)} alt={p.name} />,
                group: t('People'),
                // Their direct chat (made the first time), in the messenger box.
                run: () => {
                  onOpenChange(false);
                  chatApi.direct(p.id).then(
                    (chat) => chatApi.show(chat.id),
                    () => chatApi.show(null),
                  );
                },
              }),
            )
        : [];
    return [...shownCommands, ...chatRows, ...personRows];
  };

  return { results, setQuery: setPeopleQuery };
}
