import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { libraryApi, type MetaLibrary } from '../../lib/libraryApi';

/**
 * The user's Starred, Recent and Shared with me lists, and starring. A star shows at once
 * (optimistic) and only that star goes back if its request fails.
 */
export function useMetaLibrary() {
  const [library, setLibrary] = useState<MetaLibrary | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(
    () =>
      libraryApi.get().then(
        (l) => {
          setLibrary(l);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const starred = useMemo(() => new Set(library?.starred.map((e) => e.meta_id) ?? []), [library]);

  // The newest click per meta: an older request that fails or finishes late changes nothing.
  const latest = useRef(new Map<number, number>());

  /** Puts one meta in or out of Starred, leaving every other star as it is now. */
  const place = useCallback((metaId: number, on: boolean) => {
    setLibrary((l) => {
      if (!l) return l;
      const rest = l.starred.filter((e) => e.meta_id !== metaId);
      return { ...l, starred: on ? [{ meta_id: metaId, at: new Date().toISOString() }, ...rest] : rest };
    });
  }, []);

  const toggleStar = useCallback(
    async (metaId: number) => {
      const on = !starred.has(metaId);
      const click = (latest.current.get(metaId) ?? 0) + 1;
      latest.current.set(metaId, click);
      place(metaId, on); // at once, before the server answers
      try {
        await (on ? libraryApi.star(metaId) : libraryApi.unstar(metaId));
      } catch {
        // Only this star goes back, and only if no newer click on it came since.
        if (latest.current.get(metaId) === click) place(metaId, !on);
      }
    },
    [starred, place],
  );

  return { library, failed, starred, toggleStar, reload };
}
