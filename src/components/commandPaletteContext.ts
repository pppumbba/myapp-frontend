import { createContext, useContext, useEffect } from 'react';

/** A meta showing on the page, as the palette offers it for editing: its id and what it is called there. */
export interface OpenMeta {
  id: number;
  label: string;
  /** It is the app whose frame is showing (pages such as Messages then open inside it). */
  app?: boolean;
}

/** What pages can do with the one command palette (CommandPaletteProvider in AppPalette). */
export interface PaletteControl {
  open: () => void;
  /** The metas showing now (the open screen, its app), for "Edit … in the meta editor". */
  setOpenMetas: (metas: OpenMeta[]) => void;
}

export const PaletteContext = createContext<PaletteControl | null>(null);

/** Opens the command palette (the search pill, the search icon); does nothing when signed out. */
export const useOpenCommandPalette = () => useContext(PaletteContext)?.open ?? (() => undefined);

/**
 * Tells the palette which metas the calling page shows, while it is mounted, so it can offer to
 * edit them (to those who may). The first is the most specific (the screen before its app).
 */
export function useOpenMetas(metas: OpenMeta[]) {
  const setOpenMetas = useContext(PaletteContext)?.setOpenMetas;
  // Compared by value: callers build the list afresh on each render.
  const key = JSON.stringify(metas.map((m) => [m.id, m.label, !!m.app]));
  useEffect(() => {
    // Nothing to offer: leave the list to a frame inside or around this one.
    if (!setOpenMetas || key === '[]') return;
    setOpenMetas((JSON.parse(key) as [number, string, boolean][]).map(([id, label, app]) => ({ id, label, app })));
    return () => setOpenMetas([]);
  }, [key, setOpenMetas]);
}
