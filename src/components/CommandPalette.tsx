import { shortcutKey } from '@/lib/shortcutKey';
import { useEffect, useState, type FC, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronRight, LinkExternal01, SearchLg } from '@untitledui/icons';
import { Autocomplete, Collection, Header, Input, ListBox, ListBoxItem, ListBoxSection, SearchField } from 'react-aria-components';
import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

/** Something the palette can open: an app, a screen. */
export interface PaletteHit {
  /** Unique in the list. */
  id: string;
  label: string;
  /** The line under the name (an app's code, a screen's group). */
  supportingText?: string;
  /** A picture before the name (an app's icon); else [icon]. */
  media?: ReactNode;
  icon?: FC<{ className?: string }>;
  /** Set in under the row above it (a screen under its app). */
  indent?: boolean;
  /** Where picking it leads, or [run] what it does instead (a command). */
  href?: string;
  run?: () => void;
  /** The heading it is listed under (Messenger, Apps…); rows of a group stay together, in order. */
  group?: string;
  /** Has rows of its own to show under it: a chevron on the right, pointing down while shown. */
  expanded?: boolean;
  /** A row to read, not pick (a note under an app). */
  disabled?: boolean;
  /** A row still loading: drawn as a skeleton, not picked. */
  skeleton?: boolean;
  /** Its [href] can also open in a new tab: a button on the right, or Ctrl/⌘ Enter. */
  newTab?: boolean;
}

/** Opens a palette row's page in a new browser tab. */
const openInNewTab = (href: string) => window.open(href, '_blank', 'noopener');

/** Ctrl/⌘ K, as the search triggers' hint says: calls [open] while mounted. */
export function useCommandKey(open: () => void) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && shortcutKey(e) === 'k') {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
}

/** The shortcut as this computer writes it. */
export const commandKeyHint = () => (navigator.platform.startsWith('Mac') ? '⌘K' : 'Ctrl K');

/**
 * A command palette: a dialog near the top of the screen with a search field over a list. The
 * owner works out the list for what is typed ([results]). Arrow keys move, Enter opens, Escape or
 * a click outside closes. A row with rows of its own opens and shuts them with its chevron, or →
 * and ← at the end of the search text. A row marked [newTab] opens in a new tab with its button
 * or Ctrl/⌘ Enter. It opens empty every time (it is unmounted while shut).
 */
export function CommandPalette({
  isOpen,
  onOpenChange,
  label,
  placeholder,
  results,
  loading,
  emptyText,
  onPick,
  onToggle,
  onQueryChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  placeholder: string;
  results: (query: string) => PaletteHit[];
  /** Whether what is typed still waits on the list loading: skeleton rows then show. */
  loading?: (query: string) => boolean;
  /** Shown with nothing typed and nothing to list; "No matches" covers a search that finds none. */
  emptyText: string;
  onPick: (hit: PaletteHit) => void;
  /** Shows or hides an expandable row's own rows. */
  onToggle?: (hit: PaletteHit) => void;
  /** Each change of the typed text, trimmed (for searches the owner runs on the server). */
  onQueryChange?: (query: string) => void;
}) {
  const [query, setQuery] = useState('');
  const hits = results(query.trim());
  const byId = new Map(hits.map((h) => [h.id, h]));
  // Under headings, in the order the groups first come (rows with no group: one group, no heading).
  const groups = [...new Set(hits.map((h) => h.group ?? ''))].map((name) => ({ id: `group-${name}`, name, hits: hits.filter((h) => (h.group ?? '') === name) }));
  const waiting = !!loading?.(query.trim());

  /** The highlighted row (the list keeps the focus in the field, so it is its active descendant). */
  const highlighted = (input: HTMLInputElement) => {
    const row = document.getElementById(input.getAttribute('aria-activedescendant') ?? '');
    return row?.dataset.key ? byId.get(row.dataset.key) : undefined;
  };

  const openNewTab = (href: string) => {
    onOpenChange(false);
    openInNewTab(href);
  };

  // Ctrl/⌘ Enter opens the highlighted row in a new tab. Caught on the way down, before the
  // list's own Enter opens it here.
  const onNewTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const input = e.target as HTMLInputElement;
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || input.tagName !== 'INPUT') return;
    const hit = highlighted(input);
    if (!hit?.newTab || !hit.href) return;
    e.preventDefault();
    e.stopPropagation();
    openNewTab(hit.href);
  };

  // → and ← open and shut the highlighted row, when the caret is at the end of the text.
  const onFieldKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || !onToggle) return;
    const input = e.target as HTMLInputElement;
    if (input.tagName !== 'INPUT' || input.selectionStart !== input.value.length) return;
    const hit = highlighted(input);
    if (hit?.expanded === undefined || hit.expanded === (e.key === 'ArrowRight')) return;
    e.preventDefault();
    onToggle(hit);
  };

  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={onOpenChange} isDismissable className="sm:items-start sm:pt-[12vh]">
      <Modal className="overflow-hidden sm:max-w-2xl">
        <Dialog aria-label={label} className="flex max-h-[min(36rem,72vh)] flex-col overflow-hidden">
          {/* No filter here: [results] has already chosen what to list. */}
          <Autocomplete
            inputValue={query}
            onInputChange={(text) => {
              setQuery(text);
              onQueryChange?.(text.trim());
            }}
          >
            <div className="contents" onKeyDownCapture={onNewTabKey}>
              <SearchField aria-label={label} autoFocus onKeyDown={onFieldKey} className="flex shrink-0 items-center gap-3 border-b border-secondary px-4">
                <SearchLg className="size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                <Input placeholder={placeholder} className="h-14 min-w-0 flex-1 bg-transparent text-md text-primary outline-hidden placeholder:text-placeholder [&::-webkit-search-cancel-button]:hidden" />
                <kbd className="pointer-events-none hidden shrink-0 rounded px-1.5 py-px text-xs font-medium text-quaternary ring-1 ring-secondary select-none ring-inset sm:block" aria-hidden="true">
                  Esc
                </kbd>
              </SearchField>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {waiting ? (
                <RowsSkeleton count={4} />
              ) : (
                <ListBox
                  aria-label={label}
                  items={groups}
                  className="outline-hidden"
                  onAction={(key) => {
                    const hit = byId.get(String(key));
                    if (!hit || hit.disabled || hit.skeleton) return;
                    onOpenChange(false);
                    onPick(hit);
                  }}
                  renderEmptyState={() => <p className="px-4 py-6 text-center text-sm text-tertiary">{query.trim() ? t('No matches') : emptyText}</p>}
                >
                  {(group) => (
                    <ListBoxSection id={group.id} className="not-first:mt-2">
                      {group.name && <Header className="px-2.5 pt-1 pb-1.5 text-xs font-semibold text-tertiary">{group.name}</Header>}
                      <Collection items={group.hits}>{(hit) => <PaletteRow hit={hit} onToggle={onToggle} onNewTab={openNewTab} />}</Collection>
                    </ListBoxSection>
                  )}
                </ListBox>
              )}
            </div>
          </Autocomplete>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** Rows still to come: a picture and two lines each, pulsing (still, with reduced motion). */
function RowsSkeleton({ count }: { count: number }) {
  return (
    <div aria-busy="true" data-skeleton="" aria-label={t('Loading')} className="motion-safe:[&_.bone]:animate-pulse">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2.5 py-2">
          <div className="bone size-9 shrink-0 rounded-lg bg-secondary" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="bone h-3.5 rounded bg-secondary" style={{ width: `${[45, 60, 38, 52][i % 4]}%` }} />
            <div className="bone h-3 rounded bg-secondary" style={{ width: `${[25, 32, 20, 28][i % 4]}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Keeps a press on a row's own button from starting the row's press (only its click counts). */
const ownTarget = {
  onPointerDown: (e: { stopPropagation: () => void }) => e.stopPropagation(),
  onPointerUp: (e: { stopPropagation: () => void }) => e.stopPropagation(),
};

/**
 * One row: the picture or icon, the name and the line under it, an open-in-new-tab button on the
 * highlighted row when it can, and a chevron when it has rows of its own. A screen sits in under
 * its app; a loading row is a skeleton.
 */
function PaletteRow({ hit, onToggle, onNewTab }: { hit: PaletteHit; onToggle?: (hit: PaletteHit) => void; onNewTab: (href: string) => void }) {
  const Icon = hit.icon;
  const inert = hit.disabled || hit.skeleton;
  return (
    <ListBoxItem
      id={hit.id}
      textValue={hit.skeleton ? t('Loading') : [hit.label, hit.supportingText].filter(Boolean).join(' ')}
      isDisabled={inert}
      className={({ isFocused, isHovered, isFocusVisible }) =>
        cx(
          'group flex items-center gap-3 rounded-lg px-2.5 py-2 outline-hidden select-none',
          hit.indent && 'ml-7 py-1.5',
          inert ? 'cursor-default' : 'cursor-pointer',
          !inert && (isFocused || isHovered) && 'bg-primary_hover',
          isFocusVisible && 'ring-2 ring-focus-ring ring-inset',
        )
      }
    >
      {hit.skeleton ? (
        <span aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-3 motion-safe:[&_.bone]:animate-pulse">
          <span className="bone size-4 shrink-0 rounded bg-secondary" />
          <span className="bone h-3.5 w-2/5 rounded bg-secondary" />
        </span>
      ) : (
        <>
          {hit.media ?? (Icon && <Icon className={cx('shrink-0 text-fg-quaternary', hit.indent ? 'size-4' : 'size-5')} aria-hidden="true" />)}
          <span className="min-w-0 flex-1">
            <span className={cx('block truncate text-sm', hit.disabled ? 'text-tertiary' : 'font-medium text-primary')}>{hit.label}</span>
            {hit.supportingText && <span className="block truncate text-xs text-tertiary">{hit.supportingText}</span>}
          </span>
        </>
      )}
      {hit.newTab && hit.href && !inert && (
        // Shown on the highlighted row (always on touch screens); Ctrl/⌘ Enter does the same.
        <span
          aria-hidden="true"
          title={t('Open in a new tab')}
          {...ownTarget}
          onClick={(e) => {
            e.stopPropagation();
            onNewTab(hit.href!);
          }}
          className="-mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-fg-quaternary opacity-0 transition duration-100 ease-linear group-hover:opacity-100 group-data-[focused]:opacity-100 hover:bg-secondary hover:text-fg-quaternary_hover pointer-coarse:opacity-100"
        >
          <LinkExternal01 className="size-4" />
        </span>
      )}
      {hit.expanded !== undefined && onToggle && (
        // Its own target: pressing it shows or hides the rows under it, and never opens the app.
        <span
          aria-hidden="true"
          title={hit.expanded ? t('Hide screens') : t('Show screens')}
          {...ownTarget}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(hit);
          }}
          className="-mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-fg-quaternary transition duration-100 ease-linear hover:bg-secondary hover:text-fg-quaternary_hover"
        >
          <ChevronRight className={cx('size-5 transition-transform duration-150 motion-reduce:transition-none', hit.expanded && 'rotate-90')} />
        </span>
      )}
    </ListBoxItem>
  );
}
