import { useCallback, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import CodeMirror, { EditorView, keymap, type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { javascriptLanguage, snippets } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { sql, MySQL, SQLDialect } from '@codemirror/lang-sql';
import { HighlightStyle, LanguageSupport, syntaxHighlighting, indentUnit, getIndentUnit } from '@codemirror/language';
import { completeFromList, ifNotIn, type Completion } from '@codemirror/autocomplete';
import { indentLess, indentMore } from '@codemirror/commands';
import { tags } from '@lezer/highlight';
import { countColumn, EditorSelection, Prec, type EditorState, type Extension, type Transaction } from '@codemirror/state';
import { Button as AriaButton } from 'react-aria-components';
import { Code02, LayoutLeft, Maximize01, Minimize01, Settings01 } from '@untitledui/icons';
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip';
import { Label } from '@/components/base/input/label';
import { HintText } from '@/components/base/input/hint-text';
import { Dropdown } from '@/components/base/dropdown/dropdown';
import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal';
import { Button } from '@/components/base/buttons/button';
import { SaveButton } from '@/components/SaveButton';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

/** The app's theme colours (light, dark and every theme meta) through its CSS variables. */
const appTheme = EditorView.theme({
  '&': { backgroundColor: 'transparent', color: 'var(--color-text-primary)', fontSize: '13px', height: '100%', borderRadius: '7px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { borderRadius: '7px', fontFamily: 'var(--font-mono, ui-monospace, monospace)', lineHeight: '20px' },
  '.cm-content': { padding: '10px 0', caretColor: 'var(--color-fg-primary)' },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': { borderTopLeftRadius: '7px', borderBottomLeftRadius: '7px', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-quaternary)', borderRight: '1px solid var(--color-border-secondary)' },
  '.cm-gutterElement': { padding: '0 8px 0 10px !important' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--color-bg-secondary) 60%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--color-bg-tertiary)', color: 'var(--color-text-secondary)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--color-fg-primary)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'color-mix(in srgb, var(--color-bg-brand-solid) 25%, transparent) !important' },
  '.cm-matchingBracket': { backgroundColor: 'color-mix(in srgb, var(--color-bg-brand-solid) 18%, transparent)', outline: 'none' },
  '.cm-placeholder': { color: 'var(--color-text-placeholder)' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--color-bg-tertiary)', border: 'none', color: 'var(--color-text-tertiary)' },
  '.cm-tooltip': { backgroundColor: 'var(--color-bg-primary)', border: '1px solid var(--color-border-secondary)', borderRadius: '8px', overflow: 'hidden', boxShadow: '0 4px 12px rgb(0 0 0 / 0.08)' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '2px 8px !important' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--color-bg-brand-solid)', color: 'white' },
  '.cm-completionDetail': { color: 'var(--color-text-tertiary)', fontStyle: 'normal', marginLeft: '8px' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionDetail': { color: 'rgb(255 255 255 / 0.8)' },
  '.cm-completionInfo': { padding: '6px 10px', maxWidth: '320px', color: 'var(--color-text-secondary)', fontSize: '12px' },
  '.cm-panels': { backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-primary)' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--color-bg-warning-primary) 80%, transparent)' },
});

/** The colours the old editor used: keywords brand, strings green, numbers amber, parameters red. */
const appHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: 'var(--color-text-brand-secondary)', fontWeight: '600' },
    { tag: [tags.string, tags.special(tags.string), tags.regexp], color: 'var(--color-text-success-primary)' },
    { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--color-text-warning-primary)' },
    { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--color-text-quaternary)', fontStyle: 'italic' },
    { tag: [tags.special(tags.name), tags.labelName], color: 'var(--color-text-error-primary)' },
    { tag: [tags.propertyName], color: 'var(--color-text-brand-primary)' },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--color-text-primary)', fontWeight: '500' },
    { tag: tags.invalid, color: 'var(--color-text-error-primary)' },
  ]),
);

const LINE_HEIGHT = 20;

/**
 * Tab: spaces at the cursor, up to the next indent stop (as most editors do); with text picked,
 * its lines move in. Shift+Tab moves the lines out.
 */
const tabKey = ({ state, dispatch }: { state: EditorState; dispatch: (tr: Transaction) => void }) => {
  if (state.readOnly) return false;
  if (state.selection.ranges.some((r) => !r.empty)) return indentMore({ state, dispatch });
  const unit = getIndentUnit(state);
  dispatch(
    state.update(
      state.changeByRange((range) => {
        const line = state.doc.lineAt(range.head);
        const column = countColumn(line.text.slice(0, range.head - line.from), state.tabSize);
        const spaces = ' '.repeat(unit - (column % unit));
        return { changes: { from: range.head, insert: spaces }, range: EditorSelection.cursor(range.head + spaces.length) };
      }),
      { scrollIntoView: true, userEvent: 'input' },
    ),
  );
  return true;
};

/** MySQL, with :named query parameters coloured as parameters. */
const AppSql = SQLDialect.define({ ...MySQL.spec, specialVar: '@?:' });

/** JavaScript's keywords, offered as you type (as javascript() does). */
const JS_KEYWORDS: Completion[] = 'break case const continue default delete export extends false finally in instanceof let new return static super switch this throw true typeof var yield'
  .split(' ')
  .map((label) => ({ label, type: 'keyword' }));
/** Where keywords aren't offered: in strings, comments and names being defined. */
const NO_COMPLETE_IN = ['TemplateString', 'String', 'RegExp', 'LineComment', 'BlockComment', 'VariableDefinition', 'TypeDefinition', 'Label', 'PropertyDefinition', 'PropertyName', 'PrivatePropertyDefinition', 'PrivatePropertyName', '.', '?.'];

/** Words the code can use, offered as you type: a script's helpers, or a query's tables and columns. */
export type CodeName = string | { label: string; detail?: string; type?: string; /** Said beside the suggestion, e.g. what a helper does. */ info?: string };

/** A field a script can name, listed beside the code in full screen. */
export interface CodeField {
  /** What goes in the code: its field_path. */
  name: string;
  label?: string;
  /** Its data type, shown small. */
  type?: string;
  hidden?: boolean;
  /** What a click puts in the code, when not 'name' (e.g. a helper's call). */
  insert?: string;
}

/** Fields under one heading: the form's own, or one detail's lines. */
export interface CodeFieldGroup {
  title: string;
  /** Said under the heading, e.g. how lines are reached. */
  note?: string;
  fields: CodeField[];
}

const toCompletion = (n: CodeName): Completion => (typeof n === 'string' ? { label: n, type: 'function' } : { type: 'variable', ...n });

/**
 * A code editor (CodeMirror): line numbers, colouring for JavaScript, SQL or JSON, completion of
 * known names, bracket matching, folding, search (Ctrl+F), Tab (spaces at the cursor; picked lines move in, Shift+Tab out) and undo. The button in its
 * corner (or Ctrl+Shift+F) opens it full screen; Esc closes it again. Typing doesn't change the
 * value: Save (or Ctrl+S) does, Discard goes back to it.
 */
export function CodeEditor({
  label,
  value,
  onChange,
  names = [],
  rows = 12,
  placeholder,
  hint,
  tooltip,
  isInvalid,
  isDisabled,
  isRequired,
  isOptional,
  asButton = false,
  hideLabel = false,
  language = 'js',
  fields,
}: {
  /** Shown on the left in full screen: a click puts the field's name, quoted, where the cursor is. */
  fields?: CodeFieldGroup[];
  /** What it colours: JavaScript (scripts, criteria, formulas), SQL (queries) or JSON (settings). */
  language?: 'js' | 'sql' | 'json';
  label: string;
  /** Keeps the label for screen readers only, when what is around it already names it. */
  hideLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  /** Words offered as you type, e.g. the helpers a script can call or a query's tables. */
  names?: CodeName[];
  /** Height in lines before it scrolls. */
  rows?: number;
  placeholder?: string;
  hint?: ReactNode;
  /** A help icon after the label, as on the other fields. */
  tooltip?: string;
  isInvalid?: boolean;
  isDisabled?: boolean;
  /** Marks the label, as on the other fields. */
  isRequired?: boolean;
  isOptional?: boolean;
  /** Shown as a card with the start of the code; pressing it opens the code full screen. */
  asButton?: boolean;
}) {
  const labelId = useId();
  const ref = useRef<ReactCodeMirrorRef>(null);
  const [full, setFull] = useState(false);
  const fullRef = useRef(full);
  fullRef.current = full;
  // Small fields (a formula, a criteria) stay plain: no line numbers, no full screen button.
  const small = rows <= 3;
  // Typing changes only a draft here; Save (or Ctrl+S) hands it to the form, Discard drops it.
  // A new value from outside (the form reset or loaded) replaces the draft unless it has changes.
  const [draft, setDraft] = useState(value);
  const [base, setBase] = useState(value);
  if (value !== base) {
    setBase(value);
    if (draft === base) setDraft(value);
  }
  const isDirty = draft !== value;
  const save = () => {
    if (isDirty) onChange(draft);
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  // CodeMirror rebuilds its whole setup when basicSetup or onChange is a new object/function:
  // keep both the same so typing doesn't reconfigure the editor.
  const handleChange = useCallback((v: string) => setDraft(v), []);
  const basicSetup = useMemo(
    () => ({
      lineNumbers: !small,
      foldGutter: !small,
      highlightActiveLine: !small,
      highlightActiveLineGutter: !small,
      autocompletion: true,
      bracketMatching: true,
      closeBrackets: true,
      searchKeymap: true,
      tabSize: 2,
    }),
    [small],
  );

  const setFullscreen = (on: boolean | ((was: boolean) => boolean)) => {
    setFull(on);
    // Opening or closing full screen keeps the cursor in the code.
    requestAnimationFrame(() => ref.current?.view?.focus());
  };

  const namesKey = JSON.stringify(names);
  const extensions = useMemo<Extension[]>(() => {
    const known = (JSON.parse(namesKey) as CodeName[]).map(toCompletion);
    const lang =
      language === 'sql'
        ? sql({
            dialect: AppSql,
            upperCaseKeywords: false,
            schema: Object.fromEntries(known.filter((c) => c.type !== 'function').map((c) => [c.label, []])),
          })
        : language === 'json'
          ? json()
          : // Not javascript(): it also offers every variable the code names, which only got in the way.
            new LanguageSupport(javascriptLanguage, [
              javascriptLanguage.data.of({ autocomplete: ifNotIn(NO_COMPLETE_IN, completeFromList([...snippets, ...JS_KEYWORDS])) }),
              known.length ? javascriptLanguage.data.of({ autocomplete: completeFromList(known) }) : [],
            ]);
    return [
      lang,
      appTheme,
      appHighlight,
      indentUnit.of('  '),
      // The gutter and the typing area fill the box from the start, not just the lines there are.
      EditorView.theme({ '.cm-content, .cm-gutter': { minHeight: `${rows * LINE_HEIGHT}px` } }),
      keymap.of([
        { key: 'Tab', run: tabKey, shift: indentLess },
        { key: 'Mod-Shift-f', preventDefault: true, run: () => (setFullscreen((on) => !on), true) },
        { key: 'Mod-s', preventDefault: true, run: () => (saveRef.current(), true) },
        // Full screen closes on Esc from here: open suggestions take Esc first (their keys come before these).
        { key: 'Escape', run: () => (fullRef.current ? (setFullscreen(false), true) : false) },
      ]),
      // Tab indents here: a dialog around (full screen, a modal) must not also move focus with it.
      // (First of all: the Tab key's own handler ends the event for the rest.)
      Prec.highest(
        EditorView.domEventHandlers({
          keydown: (e) => {
            if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) e.stopPropagation();
            return false;
          },
        }),
      ),
      EditorView.contentAttributes.of({ 'aria-labelledby': labelId, ...(isInvalid ? { 'aria-invalid': 'true' } : {}) }),
    ];
    // setFullscreen only sets state; the rest is all in the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, namesKey, labelId, isInvalid, rows]);

  const toggle = !small && (
    <Tooltip title={full ? t('Exit full screen (Esc)') : t('Full screen (Ctrl+Shift+F)')} placement="left">
      <TooltipTrigger
        aria-label={full ? t('Exit full screen') : t('Full screen')}
        onPress={() => setFullscreen((on) => !on)}
        className="absolute top-1.5 right-1.5 z-20 flex size-7 items-center justify-center rounded-md bg-primary text-fg-quaternary shadow-xs ring-1 ring-secondary outline-focus-ring transition duration-100 ease-linear hover:text-fg-quaternary_hover focus-visible:outline-2"
      >
        {full ? <Minimize01 className="size-4" /> : <Maximize01 className="size-4" />}
      </TooltipTrigger>
    </Tooltip>
  );

  const [look, setLook] = useListLook();
  const insert = (text: string) => {
    const view = ref.current?.view;
    if (!view) return;
    view.dispatch(view.state.replaceSelection(text));
    view.focus();
  };

  const editor = (
    <div
      className={cx('flex flex-col gap-1.5', full && 'h-full min-w-0 flex-1 p-4 sm:p-6', full && fields?.length && 'md:pl-3')}
      // Full screen: Esc anywhere else in it (the corner button) closes it; in the code the editor decides.
      onKeyDown={(e) => {
        if (full && e.key === 'Escape' && !(e.target as HTMLElement).closest('.cm-editor')) setFullscreen(false);
      }}
    >
      <Label id={labelId} tooltip={tooltip} isRequired={isRequired} isOptional={isOptional} className={cx(hideLabel && !full && 'sr-only', full && 'text-md font-semibold text-primary')}>
        {label}
      </Label>
      <div className={cx('relative', full && 'flex min-h-0 flex-1 flex-col')}>
        {toggle}
        <div
          className={cx(
            // p-px: the code sits inside the ring, so the line numbers don't cover its edge.
            'rounded-lg bg-primary p-px shadow-xs ring-1 ring-primary ring-inset',
            full && 'min-h-0 flex-1',
            isInvalid && 'ring-error_subtle',
            isDisabled && 'bg-disabled_subtle opacity-70',
          )}
        >
          <CodeMirror
            ref={ref}
            value={draft}
            onChange={handleChange}
            extensions={extensions}
            placeholder={placeholder}
            editable={!isDisabled}
            theme="none"
            height={full ? '100%' : undefined}
            
            maxHeight={full ? undefined : small ? `${Math.max(rows, 3) * LINE_HEIGHT * 2}px` : '28rem'}
            className={cx(full && 'h-full')}
            basicSetup={basicSetup}
            // Its own Tab moves the whole line in; ours (tabKey) puts spaces at the cursor.
            indentWithTab={false}
          />
        </div>
      </div>
      {(isDirty || full) && !isDisabled && (
        <div className="flex items-center justify-end gap-2">
          {isDirty && <span className="mr-auto text-xs text-warning-primary">{t('Unsaved changes')}</span>}
          {isDirty && (
            <Button size="xs" color="secondary" onPress={() => setDraft(value)}>
              {t('Discard')}
            </Button>
          )}
          <SaveButton size="xs" isDisabled={!isDirty} onPress={save}>
            {t('Save')}
          </SaveButton>
        </div>
      )}
      {/* Only errors: what the code is for is not repeated under every editor. */}
      {isInvalid && hint && (
        <HintText isInvalid className="text-sm">
          {hint}
        </HintText>
      )}
    </div>
  );

  // Full screen is a large modal over the page (and over a dialog it opens from): Esc or the
  // corner button closes just it.
  if (!full && !asButton) return editor;
  return (
    <>
      {asButton ? (
        <div className="flex flex-col gap-1.5">
          <CodeButton label={label} value={value} isDirty={isDirty} placeholder={placeholder} isInvalid={isInvalid} onPress={() => setFullscreen(true)} />
          {isInvalid && hint && <HintText isInvalid>{hint}</HintText>}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5" aria-hidden="true">
          <div className="h-24 rounded-lg bg-secondary ring-1 ring-secondary" />
        </div>
      )}
      {full && (
      <ModalOverlay isOpen isDismissable isKeyboardDismissDisabled onOpenChange={(open) => !open && setFullscreen(false)}>
        <Modal className="h-[calc(var(--visual-viewport-height)-var(--modal-pt)-var(--modal-pb))] sm:max-w-[min(96rem,100%)]">
          {/* Rounded like the modal, so the side list's corners don't stick out past its edge. */}
          <Dialog aria-label={label} className="h-full overflow-hidden rounded-xl">
            <div className="flex h-full w-full">
              {fields?.length ? (
                look.sidebar ? (
                  <FieldList groups={fields} onPick={insert} look={look} onLook={setLook} />
                ) : (
                  <div className="hidden shrink-0 border-r border-secondary bg-secondary_subtle px-2 pt-5 md:block">
                    <Tooltip title={t('Show sidebar')} placement="right">
                      <TooltipTrigger
                        aria-label={t('Show sidebar')}
                        onPress={() => setLook({ ...look, sidebar: true })}
                        className="flex size-8 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2"
                      >
                        <LayoutLeft className="size-4" />
                      </TooltipTrigger>
                    </Tooltip>
                  </div>
                )
              ) : null}
              {editor}
            </div>
          </Dialog>
        </Modal>
      </ModalOverlay>
      )}
    </>
  );
}

/** What the list beside the code shows (its settings menu); kept in this browser for every editor. */
interface ListLook {
  labels: boolean;
  types: boolean;
  helpers: boolean;
  fields: boolean;
  sidebar: boolean;
}
const LIST_LOOK_KEY = 'code-editor-list';
const DEFAULT_LOOK: ListLook = { labels: false, types: false, helpers: true, fields: true, sidebar: true };

function readLook(): ListLook {
  try {
    return { ...DEFAULT_LOOK, ...(JSON.parse(localStorage.getItem(LIST_LOOK_KEY) ?? '{}') as Partial<ListLook>) };
  } catch {
    return DEFAULT_LOOK;
  }
}

function useListLook() {
  const [look, setLook] = useState<ListLook>(readLook);
  const change = (next: ListLook) => {
    setLook(next);
    localStorage.setItem(LIST_LOOK_KEY, JSON.stringify(next));
  };
  return [look, change] as const;
}

/** A group of helpers (each puts a call in the code) rather than fields. */
const isHelpers = (g: CodeFieldGroup) => g.fields.length > 0 && g.fields.every((f) => f.insert);

/** The fields beside the code in full screen, with a search; a click puts one in the code. */
function FieldList({ groups, onPick, look, onLook }: { groups: CodeFieldGroup[]; onPick: (text: string) => void; look: ListLook; onLook: (look: ListLook) => void }) {
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = groups
    .filter((g) => (isHelpers(g) ? look.helpers : look.fields))
    .map((g) => ({ ...g, fields: needle ? g.fields.filter((f) => f.name.toLowerCase().includes(needle) || f.label?.toLowerCase().includes(needle)) : g.fields }))
    .filter((g) => g.fields.length);
  return (
    <aside aria-label={t('Fields')} className="hidden w-72 shrink-0 flex-col border-r border-secondary bg-secondary_subtle md:flex">
      <div className="flex flex-col gap-2 px-4 pt-6 pb-3">
        <p className="text-sm font-semibold text-primary">{t('Fields')}</p>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search')}
            aria-label={t('Search fields')}
            className="h-8 w-full min-w-0 flex-1 rounded-md bg-primary px-2.5 text-sm text-primary shadow-xs ring-1 ring-primary outline-none ring-inset placeholder:text-placeholder focus:ring-2 focus:ring-brand"
          />
          <Dropdown.Root>
            <Tooltip title={t('List settings')}>
              <TooltipTrigger
                aria-label={t('List settings')}
                className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-fg-quaternary shadow-xs ring-1 ring-primary outline-focus-ring transition duration-100 ease-linear ring-inset hover:text-fg-quaternary_hover focus-visible:outline-2"
              >
                <Settings01 className="size-4" />
              </TooltipTrigger>
            </Tooltip>
            <Dropdown.Popover placement="bottom end" className="w-56">
              <Dropdown.Menu
                aria-label={t('List settings')}
                selectionMode="multiple"
                selectedKeys={(Object.keys(look) as (keyof ListLook)[]).filter((k) => look[k])}
                onSelectionChange={(keys) => {
                  // Only the one item clicked flips: the menu going away (Show sidebar off) must not clear the rest.
                  if (keys === 'all') return;
                  const on = new Set([...keys].map(String));
                  const flipped = (Object.keys(look) as (keyof ListLook)[]).filter((k) => look[k] !== on.has(k));
                  if (flipped.length === 1) onLook({ ...look, [flipped[0]]: !look[flipped[0]] });
                }}
              >
                <Dropdown.Item id="labels" label={t('Show labels')} />
                <Dropdown.Item id="types" label={t('Show data types')} />
                <Dropdown.Item id="fields" label={t('Show fields')} />
                <Dropdown.Item id="helpers" label={t('Show helpers')} />
                <Dropdown.Item id="sidebar" label={t('Show sidebar')} />
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown.Root>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {shown.map((g) => (
          <section key={g.title} className="mb-3">
            <p className="px-2 pt-1 pb-1 text-xs font-semibold text-tertiary">{g.title}</p>
            <ul className="grid grid-cols-2 gap-1">
              {g.fields.map((f) => {
                // Helpers (f.insert) always show their call, one to a row; fields their name or label, as picked.
                const byLabel = look.labels && !f.insert && !!f.label;
                const text = f.insert ?? `'${f.name}'`;
                // The other name, its type and whether it's hidden (a helper: what it does), in the tooltip.
                const about = [byLabel ? f.name : f.label !== f.name ? f.label : '', look.types ? '' : f.type, f.hidden ? t('hidden') : ''].filter(Boolean).join(' · ');
                const type = look.types && !f.insert ? f.type : undefined;
                return (
                  <li key={f.name} className={f.insert ? 'col-span-2' : undefined}>
                    <button
                      type="button"
                      title={[t('Put {name} in the code', { name: text }), about].filter(Boolean).join('\n')}
                      onClick={() => onPick(text)}
                      className={cx(
                        'flex w-full min-w-0 items-baseline gap-1 rounded-md px-2 py-1 text-left text-xs text-primary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2',
                        f.hidden && 'text-tertiary',
                      )}
                    >
                      <span className={cx('min-w-0 flex-1 truncate', !byLabel && 'font-mono')}>{byLabel ? f.label : f.name}</span>
                      {type && <span className="shrink-0 text-[10px] text-quaternary">{type}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!shown.length && <p className="px-2 text-xs text-quaternary">{t('No fields match.')}</p>}
      </div>
    </aside>
  );
}

/** The button a button-mode editor shows: its name, and a dot when it has code. */
function CodeButton({ label, value, isDirty, isInvalid, onPress }: { label: string; value: string; isDirty?: boolean; placeholder?: string; isInvalid?: boolean; onPress: () => void }) {
  const hasCode = value.trim() !== '';
  return (
    <AriaButton
      onPress={onPress}
      aria-label={t('Edit {name}', { name: label })}
      className={cx(
        'flex h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg bg-primary px-3 text-left text-sm font-semibold text-secondary shadow-xs ring-1 ring-primary outline-focus-ring transition duration-100 ease-linear ring-inset hover:bg-primary_hover hover:text-secondary_hover focus-visible:outline-2',
        isInvalid && 'ring-error_subtle',
      )}
    >
      <Code02 className="size-4 shrink-0 text-fg-quaternary" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {isDirty ? (
        <span className="size-1.5 shrink-0 rounded-full bg-warning-solid" title={t('Unsaved changes')} aria-label={t('Unsaved changes')} />
      ) : (
        hasCode && <span className="size-1.5 shrink-0 rounded-full bg-brand-solid" aria-label={t('(has a script)')} />
      )}
    </AriaButton>
  );
}
