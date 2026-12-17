import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import { Input, type InputProps } from '@/components/base/input/input';

/** Thousands grouped with commas: "213265215" → "213,265,215". */
const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** What was typed, as a plain number string: digits, one point, a leading minus, at most `decimals` after the point. */
function clean(typed: string, decimals: number): string {
  const kept = typed.replace(/[^\d.-]/g, '');
  const negative = kept.startsWith('-');
  const [whole, ...rest] = kept.replace(/-/g, '').split('.');
  const point = decimals > 0 && rest.length > 0;
  return `${negative ? '-' : ''}${whole.replace(/^0+(?=\d)/, '')}${point ? `.${rest.join('').slice(0, decimals)}` : ''}`;
}

/** A plain number string grouped as it is typed (no decimals added): "1234.5" → "1,234.5". */
function grouped(raw: string): string {
  const negative = raw.startsWith('-');
  const [whole, fraction] = (negative ? raw.slice(1) : raw).split('.');
  return `${negative ? '-' : ''}${group(whole)}${fraction !== undefined ? `.${fraction}` : ''}`;
}

/** A stored value written out in full: "213265215" → "213,265,215.00"; empty stays empty. */
function written(value: string, decimals: number): string {
  if (value === '' || value === '-') return '';
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : value;
}

/** How many of a string's characters are part of the number (not commas). */
const significant = (s: string) => s.replace(/[^\d.-]/g, '').length;

export type DecimalInputProps = Omit<InputProps, 'type' | 'value' | 'onChange' | 'inputMode'> & {
  /** The stored value, a plain number string ("213265215.5"). */
  value: string;
  /** Called with the plain number string, without commas. */
  onChange: (value: string) => void;
  /** Places after the point: shown in full when the field is left, and the most that can be typed. */
  decimals?: number;
};

/**
 * A decimal field written the way money is: 213,265,215.00. Commas appear as you type (the caret
 * stays where it was among the digits); the decimals are filled in when you leave the field. The
 * value it gives back is the plain number ("213265215.5"), so saving, limits and scripts see
 * what they always did.
 */
export function DecimalInput({ value, onChange, decimals = 2, onFocus, onBlur, onKeyDown, ref, ...props }: DecimalInputProps) {
  const input = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);
  // While typed in: the text as typed, grouped.
  const [text, setText] = useState('');
  // Where the caret goes once the grouped text is drawn; edits counts keystrokes, so it is placed
  // even when the text comes out the same (a comma deleted and put back).
  const caret = useRef<number | null>(null);
  const [edits, setEdits] = useState(0);
  // The last key pressed in it: tells Backspace from Delete on a comma.
  const lastKey = useRef('');
  // The last value this field gave out, to tell it from a value set from outside (a script's fill()).
  const given = useRef(value);

  // A value set from outside while typing in it: show that one.
  useEffect(() => {
    if (focused && value !== given.current) {
      given.current = value;
      setText(grouped(clean(value, decimals)));
    }
  }, [value, focused, decimals]);

  useLayoutEffect(() => {
    const el = input.current;
    if (caret.current !== null && el && document.activeElement === el) el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [text, edits]);

  const change = (next: string) => {
    const el = input.current;
    let typed = next;
    let at = el?.selectionStart ?? typed.length;
    // Backspace or Delete on a comma: the comma would only come back, so the digit beyond it goes
    // (the one before it for Backspace, after it for Delete).
    if (typed.length === text.length - 1 && significant(typed) === significant(text) && text[at] === ',') {
      if (lastKey.current === 'Delete') typed = typed.slice(0, at) + typed.slice(at + 1);
      else if (at > 0) {
        typed = typed.slice(0, at - 1) + typed.slice(at);
        at -= 1;
      }
    }
    const raw = clean(typed, decimals);
    const shown = grouped(raw);
    // Put the caret after as many digits as were before it.
    const before = Math.min(significant(typed.slice(0, at)), significant(shown));
    let place = 0;
    for (let seen = 0; place < shown.length && seen < before; place++) if (shown[place] !== ',') seen++;
    caret.current = place;
    setText(shown);
    setEdits((n) => n + 1);
    given.current = raw;
    onChange(raw);
  };

  return (
    <Input
      {...props}
      ref={(el: HTMLInputElement | null) => {
        input.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) (ref as { current: HTMLInputElement | null }).current = el;
      }}
      type="text"
      inputMode="decimal"
      value={focused ? text : written(value, decimals)}
      onChange={change}
      onKeyDown={(e) => {
        lastKey.current = e.key;
        onKeyDown?.(e);
      }}
      onFocus={(e: FocusEvent<HTMLInputElement>) => {
        given.current = value;
        setText(grouped(clean(value, decimals)));
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e: FocusEvent<HTMLInputElement>) => {
        setFocused(false);
        onBlur?.(e);
      }}
    />
  );
}
