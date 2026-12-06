import { useEffect, useRef, type RefObject } from 'react';

export type GridShortcut = 'add' | 'delete';

/** What a grid does with a shortcut: true when it did something (else the next grid may). */
type Run = (kind: GridShortcut) => boolean;
type Entry = { el: RefObject<HTMLElement | null>; run: RefObject<Run | null> };

/** Every grid on screen, in the order they mounted: the last one is the newest (e.g. in a modal). */
const grids: Entry[] = [];

const typing = (el: Element | null) => !!el?.closest('input, textarea, select, [contenteditable="true"], [role="combobox"]');

/**
 * The grids a shortcut may go to, most likely first: inside an open dialog only its own grids;
 * the one holding the focus, then the newest on screen.
 */
function candidates(): Entry[] {
  const focused = document.activeElement;
  const dialog = focused?.closest('[role="dialog"], [role="alertdialog"]');
  const shown = grids.filter((e) => {
    const el = e.el.current;
    return el?.isConnected && el.getClientRects().length > 0 && (!dialog || dialog.contains(el));
  });
  const holding = shown.filter((e) => focused && e.el.current!.contains(focused));
  return [...holding, ...shown.filter((e) => !holding.includes(e)).reverse()];
}

function onKeyDown(e: KeyboardEvent) {
  if (e.repeat || e.defaultPrevented) return;
  // Alt+N, by the key's place: on a Mac Option+N types a character instead of n. Not Ctrl+N, which
  // browsers keep for a new window.
  const kind: GridShortcut | null =
    e.code === 'KeyN' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
      ? 'add'
      : e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !typing(document.activeElement)
        ? 'delete'
        : null;
  if (!kind) return;
  for (const entry of candidates()) {
    if (entry.run.current?.(kind)) {
      e.preventDefault();
      return;
    }
  }
}

/**
 * Alt+N (⌥N) opens the grid's first Add button, Delete asks to delete its selected row. With
 * several grids, the one holding the focus takes it, else the newest; not while typing in a field.
 * run is read when the key is pressed, and says whether it did anything.
 */
export function useGridShortcuts(el: RefObject<HTMLElement | null>, run: Run) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const entry: Entry = { el, run: latest };
    if (grids.length === 0) window.addEventListener('keydown', onKeyDown);
    grids.push(entry);
    return () => {
      grids.splice(grids.indexOf(entry), 1);
      if (grids.length === 0) window.removeEventListener('keydown', onKeyDown);
    };
  }, [el]);
}
