import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Maximize01, Minimize01 } from '@untitledui/icons';
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip';
import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

const KEYWORDS = new Set(
  'async await break case catch const continue default delete do else false for function if in instanceof let new null of return switch this throw true try typeof undefined var void while'.split(' '),
);

const SQL_KEYWORDS = new Set(
  (
    'select from where and or not null is in exists between like as on join left right inner outer cross full group by order having limit offset ' +
    'union all distinct case when then else end insert into values update set delete replace create alter drop table view index if asc desc ' +
    'with recursive interval true false coalesce ifnull nullif count sum min max avg cast concat date now curdate'
  ).split(' '),
);

type Token = { text: string; cls?: string };

// SQL: comments (-- and /* */), strings, :named parameters, numbers and words.
const SQL_TOKENS = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:''|[^'])*'?|"(?:\\.|[^"\\\n])*"?|`[^`]*`?)|(:[A-Za-z_]\w*)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w$]*)/g;

/** SQL split into coloured pieces: keywords, strings, numbers and :parameters stand out. */
function tokenizeSql(code: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of code.matchAll(SQL_TOKENS)) {
    if (m.index > last) out.push({ text: code.slice(last, m.index) });
    const [text, comment, string, param, number, word] = m;
    const cls = comment
      ? 'text-quaternary italic'
      : string
        ? 'text-success-primary'
        : param
          ? 'text-error-primary'
          : number
            ? 'text-warning-primary'
            : word && SQL_KEYWORDS.has(word.toLowerCase())
              ? 'text-brand-secondary font-semibold'
              : undefined;
    out.push({ text, cls });
    last = m.index + text.length;
  }
  if (last < code.length) out.push({ text: code.slice(last) });
  return out;
}

// Comments, strings, numbers and words, in that order; anything else is left plain.
const TOKENS = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?|`(?:\\.|[^`\\])*`?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;

/** JavaScript split into coloured pieces. `names` (e.g. the helpers a script gets) stand out. */
function tokenize(code: string, names: Set<string>): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of code.matchAll(TOKENS)) {
    if (m.index > last) out.push({ text: code.slice(last, m.index) });
    const [text, comment, string, number, word] = m;
    const cls = comment
      ? 'text-quaternary italic'
      : string
        ? 'text-success-primary'
        : number
          ? 'text-warning-primary'
          : word && KEYWORDS.has(word)
            ? 'text-brand-secondary font-semibold'
            : word && names.has(word)
              ? 'text-error-primary'
              : undefined;
    out.push({ text, cls });
    last = m.index + text.length;
  }
  if (last < code.length) out.push({ text: code.slice(last) });
  return out;
}

/** Inserts text at the cursor, keeping the browser's undo history where it can. */
function insert(el: HTMLTextAreaElement, text: string) {
  el.focus();
  if (!document.execCommand?.('insertText', false, text)) el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
}

/**
 * A small code editor: line numbers, JavaScript (or SQL) colouring, Tab to indent (Shift+Tab to
 * outdent the selected lines) and Enter keeping the indent. It is a plain textarea over a
 * coloured copy of the text, so typing, selecting, undo and screen readers work as usual.
 * The button in its corner (or Ctrl+Shift+F) opens it full screen; Esc closes it again.
 */
export function CodeEditor({
  label,
  value,
  onChange,
  names = [],
  rows = 12,
  placeholder,
  hint,
  isInvalid,
  hideLabel = false,
  language = 'js',
}: {
  /** What it colours: JavaScript (scripts) or SQL (query strings). */
  language?: 'js' | 'sql';
  label: string;
  /** Keeps the label for screen readers only, when what is around it already names it. */
  hideLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  /** Words to colour as known names, e.g. the helpers a script can call. */
  names?: string[];
  /** Height in lines before it grows. */
  rows?: number;
  placeholder?: string;
  hint?: ReactNode;
  isInvalid?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const lineCount = Math.max(value.split('\n').length, rows);
  const known = new Set(names);
  const [full, setFull] = useState(false);

  // Opening or closing full screen keeps the cursor in the code.
  const setFullscreen = (on: boolean | ((was: boolean) => boolean)) => {
    setFull(on);
    requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }));
  };

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    const { selectionStart: start, selectionEnd: end } = el;

    if (e.key.toLowerCase() === 'f' && e.shiftKey && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      return setFullscreen((on) => !on);
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      if (!e.shiftKey && start === end) return insert(el, '  ');
      // Indent or outdent every selected line.
      const block = value.slice(lineStart, end);
      const changed = block
        .split('\n')
        .map((l) => (e.shiftKey ? l.replace(/^ {1,2}/, '') : `  ${l}`))
        .join('\n');
      el.setSelectionRange(lineStart, end);
      insert(el, changed);
      el.setSelectionRange(lineStart, lineStart + changed.length);
      return;
    }

    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const indent = /^\s*/.exec(value.slice(lineStart, start))?.[0] ?? '';
      const opens = /[{([]\s*$/.test(value.slice(lineStart, start));
      insert(el, `\n${indent}${opens ? '  ' : ''}`);
    }
  }

  const toggle = (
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
    >
      <label htmlFor={id} className={cx('text-sm font-medium text-secondary', hideLabel && !full && 'sr-only', full && 'text-md font-semibold text-primary')}>
        {label}
      </label>
      <div className={cx('relative', full && 'flex min-h-0 flex-1 flex-col')}>
      {toggle}
      <div
        className={cx(
          full ? 'flex min-h-0 flex-1 overflow-auto' : 'flex max-h-[28rem] overflow-auto',
          'rounded-lg bg-primary font-mono text-[13px] leading-5 shadow-xs ring-1 ring-primary ring-inset focus-within:ring-2 focus-within:ring-brand',
          isInvalid && 'ring-error_subtle focus-within:ring-error',
        )}
      >
        <div aria-hidden="true" className="sticky left-0 z-10 shrink-0 border-r border-secondary bg-secondary px-2 py-2.5 text-right text-quaternary select-none">
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <div className="relative grid min-w-0 flex-1">
          <pre aria-hidden="true" className="col-start-1 row-start-1 m-0 min-h-full px-3 py-2.5 whitespace-pre text-primary">
            {value ? (
              (language === 'sql' ? tokenizeSql(value) : tokenize(value, known)).map((piece, i) =>
                piece.cls ? (
                  <span key={i} className={piece.cls}>
                    {piece.text}
                  </span>
                ) : (
                  piece.text
                ),
              )
            ) : (
              <span className="text-placeholder">{placeholder}</span>
            )}
            {'\n '}
          </pre>
          <textarea
            id={id}
            ref={ref}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            wrap="off"
            aria-invalid={isInvalid || undefined}
            className="col-start-1 row-start-1 resize-none overflow-hidden bg-transparent px-3 py-2.5 whitespace-pre text-transparent caret-fg-primary outline-hidden selection:bg-brand-solid/25"
          />
        </div>
      </div>
      </div>
      {hint && <div className={cx('text-sm', isInvalid ? 'text-error-primary' : 'text-tertiary')}>{hint}</div>}
    </div>
  );

  // Full screen is a large modal over the page (and over a dialog it opens from): Esc or the
  // corner button closes just it.
  if (!full) return editor;
  return (
    <>
      <div className="flex flex-col gap-1.5" aria-hidden="true">
        <div className="h-24 rounded-lg bg-secondary ring-1 ring-secondary" />
      </div>
      <ModalOverlay isOpen isDismissable onOpenChange={(open) => !open && setFullscreen(false)}>
        <Modal className="h-[calc(var(--visual-viewport-height)-var(--modal-pt)-var(--modal-pb))] sm:max-w-[min(96rem,100%)]">
          <Dialog aria-label={label} className="h-full overflow-hidden">
            {editor}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
}
