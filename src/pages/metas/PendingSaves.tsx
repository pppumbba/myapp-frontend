import { createContext, useContext, useEffect, useId, useRef } from 'react';

/** What a held change does, for the page to tell: parts added, changed and deleted. */
export type PendingCounts = { added?: number; changed?: number; deleted?: number };

/** A change held for the page's Save button: how to save it, what was typed (to show again) and what it does (none given: one change). */
export type Pending = { save: () => Promise<unknown>; draft?: unknown; counts?: PendingCounts };

export interface PendingRegistry {
  /** Holds (or, with null, lets go of) the change under key. */
  put(key: string, entry: Pending | null): void;
  /** What was typed under key and not saved yet, for a panel opened again. */
  draft<T>(key: string): T | undefined;
}

/**
 * Given (the project manager): the settings panels save nothing on their own: each change waits,
 * as it was left, until the page's Save button saves them all. Not given: they save as before.
 * The value is a new object after every Save, so the panels hold again what is still not saved.
 */
export const PendingSaves = createContext<PendingRegistry | null>(null);

/**
 * Holds `save` for the Save button while `dirty`. It stays held when the panel closes (its last
 * values still save), so a panel that keeps its edits elsewhere gives `draft` to show them again.
 * A held save throws when it fails, or the panel shows the error and stays dirty.
 * Returns whether changes are held (so the panel does not save them itself).
 */
export function usePendingSave(key: string, dirty: boolean, save: () => unknown, draft?: unknown, counts?: PendingCounts | null): boolean {
  const reg = useContext(PendingSaves);
  const saveRef = useRef(save);
  saveRef.current = save;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const draftJson = draft === undefined ? '' : JSON.stringify(draft);
  const countsJson = counts ? JSON.stringify(counts) : '';
  useEffect(() => {
    if (!reg) return;
    reg.put(key, dirty ? { save: async () => void (await saveRef.current()), draft: draftRef.current, counts: countsJson ? (JSON.parse(countsJson) as PendingCounts) : undefined } : null);
  }, [reg, key, dirty, draftJson, countsJson]);
  return !!reg;
}

/**
 * In a narrow side panel (on): `save` runs shortly after `state` stops changing while dirty, and
 * at once on leaving; on a page with a Save button it waits for that instead.
 */
export function useAutoSave(on: boolean, state: string, dirty: boolean, save: () => unknown) {
  const held = usePendingSave(useId(), on && dirty, save, state);
  const saveRef = useRef(save);
  saveRef.current = save;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!on || !dirty || held) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      saveRef.current();
    }, 800);
  }, [on, state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      if (timer.current === undefined) return;
      window.clearTimeout(timer.current);
      if (dirtyRef.current) saveRef.current();
    },
    [],
  );
}
