import { shortcutKey } from '@/lib/shortcutKey';
import { useEffect, useRef, type RefObject } from 'react';

export type FormShortcut = 'save' | 'add';

type Entry = { form: RefObject<HTMLFormElement | null>; run: RefObject<((kind: FormShortcut) => void) | null> };

/** Every open form, in the order they opened: the last one is on top (e.g. in a modal). */
const forms: Entry[] = [];

/** The form a shortcut is for: the one holding the focus, else the newest one on screen. */
function target(): Entry | undefined {
  const focused = document.activeElement;
  const visible = forms.filter((e) => e.form.current?.isConnected && e.form.current.getClientRects().length > 0);
  return visible.find((e) => focused && e.form.current!.contains(focused)) ?? visible.at(-1);
}

function onKeyDown(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || shortcutKey(e) !== 's' || e.repeat) return;
  const entry = target();
  if (!entry) return;
  // Not the browser's Save page.
  e.preventDefault();
  const kind: FormShortcut = e.shiftKey ? 'add' : 'save';
  // Leave the field first, so one that keeps its value on blur (a date, a number) has it in the form.
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && entry.form.current?.contains(focused)) focused.blur();
  window.setTimeout(() => entry.run.current?.(kind), 0);
}

/**
 * Ctrl+S (⌘S) saves the form, Ctrl+Shift+S saves it and starts another. With several forms
 * open, the one holding the focus takes it, else the newest. run is read when the keys are pressed.
 */
export function useFormShortcuts(form: RefObject<HTMLFormElement | null>, run: (kind: FormShortcut) => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const entry: Entry = { form, run: latest };
    if (forms.length === 0) window.addEventListener('keydown', onKeyDown);
    forms.push(entry);
    return () => {
      forms.splice(forms.indexOf(entry), 1);
      if (forms.length === 0) window.removeEventListener('keydown', onKeyDown);
    };
  }, [form]);
}
