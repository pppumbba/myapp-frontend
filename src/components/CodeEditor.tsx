import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import CodeMirror, { EditorView, keymap, type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { sql, MySQL, SQLDialect } from '@codemirror/lang-sql';
import { HighlightStyle, syntaxHighlighting, indentUnit } from '@codemirror/language';
import { completeFromList, type Completion } from '@codemirror/autocomplete';
import { indentWithTab } from '@codemirror/commands';
import { tags } from '@lezer/highlight';
import type { Extension } from '@codemirror/state';
import { Button as AriaButton } from 'react-aria-components';
import { Code02, Maximize01, Minimize01 } from '@untitledui/icons';
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip';
import { Label } from '@/components/base/input/label';
import { HintText } from '@/components/base/input/hint-text';
import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

/** The app's theme colours (light, dark and every theme meta) through its CSS variables. */
const appTheme = EditorView.theme({
  '&': { backgroundColor: 'transparent', color: 'var(--color-text-primary)', fontSize: '13px', height: '100%', borderRadius: '8px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { borderRadius: '8px', fontFamily: 'var(--font-mono, ui-monospace, monospace)', lineHeight: '20px' },
  '.cm-content': { padding: '10px 0', caretColor: 'var(--color-fg-primary)' },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': { borderTopLeftRadius: '8px', borderBottomLeftRadius: '8px', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-quaternary)', borderRight: '1px solid var(--color-border-secondary)' },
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

/** MySQL, with :named query parameters coloured as parameters. */
const AppSql = SQLDialect.define({ ...MySQL.spec, specialVar: '@?:' });

/** Words the code can use, offered as you type: a script's helpers, or a query's tables and columns. */
export type CodeName = string | { label: string; detail?: string; type?: string };

const toCompletion = (n: CodeName): Completion => (typeof n === 'string' ? { label: n, type: 'function' } : { type: 'variable', ...n });

/**
 * A code editor (CodeMirror): line numbers, colouring for JavaScript, SQL or JSON, completion of
 * known names, bracket matching, folding, search (Ctrl+F), Tab to indent and undo. The button in its
 * corner (or Ctrl+Shift+F) opens it full screen; Esc closes it again.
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
}: {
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
          : [javascript(), known.length ? javascriptLanguage.data.of({ autocomplete: completeFromList(known) }) : []];
    return [
      lang,
      appTheme,
      appHighlight,
      indentUnit.of('  '),
      // The gutter and the typing area fill the box from the start, not just the lines there are.
      EditorView.theme({ '.cm-content, .cm-gutter': { minHeight: `${rows * LINE_HEIGHT}px` } }),
      keymap.of([
        indentWithTab,
        { key: 'Mod-Shift-f', preventDefault: true, run: () => (setFullscreen((on) => !on), true) },
        // Full screen closes on Esc from here: open suggestions take Esc first (their keys come before these).
        { key: 'Escape', run: () => (fullRef.current ? (setFullscreen(false), true) : false) },
      ]),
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

  const editor = (
    <div
      className={cx('flex flex-col gap-1.5', full && 'h-full p-4 sm:p-6')}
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
            'rounded-lg bg-primary shadow-xs ring-1 ring-primary ring-inset focus-within:ring-2 focus-within:ring-brand',
            full && 'min-h-0 flex-1',
            isInvalid && 'ring-error_subtle focus-within:ring-error',
            isDisabled && 'bg-disabled_subtle opacity-70',
          )}
        >
          <CodeMirror
            ref={ref}
            value={value}
            onChange={onChange}
            extensions={extensions}
            placeholder={placeholder}
            editable={!isDisabled}
            theme="none"
            height={full ? '100%' : undefined}
            
            maxHeight={full ? undefined : small ? `${Math.max(rows, 3) * LINE_HEIGHT * 2}px` : '28rem'}
            className={cx(full && 'h-full')}
            basicSetup={{
              lineNumbers: !small,
              foldGutter: !small,
              highlightActiveLine: !small,
              highlightActiveLineGutter: !small,
              autocompletion: true,
              bracketMatching: true,
              closeBrackets: true,
              searchKeymap: true,
              tabSize: 2,
            }}
          />
        </div>
      </div>
      {hint && (
        <HintText isInvalid={isInvalid} className="text-sm">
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
          <CodeButton label={label} value={value} placeholder={placeholder} isInvalid={isInvalid} onPress={() => setFullscreen(true)} />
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
          <Dialog aria-label={label} className="h-full overflow-hidden">
            {editor}
          </Dialog>
        </Modal>
      </ModalOverlay>
      )}
    </>
  );
}

/** The card a button-mode editor shows: its name and the first lines of its code (or that it has none). */
function CodeButton({ label, value, placeholder, isInvalid, onPress }: { label: string; value: string; placeholder?: string; isInvalid?: boolean; onPress: () => void }) {
  const lines = value.split('\n').filter((l) => l.trim()).slice(0, 3);
  return (
    <AriaButton
      onPress={onPress}
      aria-label={t('Edit {name}', { name: label })}
      className={cx(
        'group flex w-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg bg-primary p-3 text-left shadow-xs ring-1 ring-secondary outline-focus-ring transition duration-100 ease-linear ring-inset hover:bg-primary_hover focus-visible:outline-2',
        isInvalid && 'ring-error_subtle',
      )}
    >
      <span className="flex items-center gap-2 text-sm font-medium text-secondary">
        <Code02 className="size-4 shrink-0 text-fg-quaternary" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {lines.length > 0 && <span className="size-1.5 shrink-0 rounded-full bg-brand-solid" aria-label={t('(has a script)')} />}
        <Maximize01 className="size-4 shrink-0 text-fg-quaternary group-hover:text-fg-quaternary_hover" />
      </span>
      {lines.length ? (
        <span className="block overflow-hidden font-mono text-xs leading-5 whitespace-pre text-tertiary">{lines.join('\n')}</span>
      ) : (
        <span className="text-xs text-placeholder">{placeholder ? t('Empty: press to write it.') : t('Empty')}</span>
      )}
    </AriaButton>
  );
}
