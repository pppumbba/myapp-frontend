import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cx } from '@/utils/cx';

/**
 * Lists of metas and apps that load (the Metas page, its home, Deleted metas, Apps, Home): their
 * first items take the skeletons' places a row at a time instead of all at once. A grid gives a
 * whole row of cards each step, as many as its columns (read from its own layout, whatever its
 * breakpoints); a plain list, one row each, faster. Everything after the first rows comes at once,
 * and nothing staggers again (a search, a filter, more pages just draw).
 */

/** Grids: the first ROWS rows, a row every ROW_MS. Lists: the first LIST_ROWS rows, LIST_MS apart. */
const ROWS = 6;
const ROW_MS = 70;
const LIST_ROWS = 24;
const LIST_MS = 20;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** How many columns the element lays out now: its grid's tracks, or 1 when it isn't a grid. Again when it resizes. */
function useColumns(ref: React.RefObject<HTMLElement | null>): { columns: number; grid: boolean } {
  const [state, setState] = useState({ columns: 1, grid: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const style = getComputedStyle(el);
      const grid = style.display === 'grid';
      const columns = grid ? Math.max(1, style.gridTemplateColumns.split(' ').filter(Boolean).length) : 1;
      setState((s) => (s.columns === columns && s.grid === grid ? s : { columns, grid }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  });
  return state;
}

/**
 * Reveals [items] a row at a time once [ready] (they are in). Without [enabled] (a kept list,
 * reduced motion) or after the first rows, everything is drawn. Put ref and className on the
 * grid or list, draw [drawn], then [waiting] bones (aria-hidden) where the next ones will be.
 */
export function useRowReveal<T>(items: T[], { ready, enabled = true }: { ready: boolean; enabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { columns, grid } = useColumns(ref);
  const [count, setCount] = useState(() => (enabled && !reducedMotion() ? 0 : Infinity));
  const step = grid ? columns : 1;
  const firstFew = Math.min(items.length, grid ? columns * ROWS : LIST_ROWS);
  const limit = useRef(firstFew);
  limit.current = firstFew;

  useEffect(() => {
    if (!ready || count === Infinity) return;
    const timer = window.setTimeout(() => setCount((n) => (n + step >= limit.current ? Infinity : n + step)), grid ? ROW_MS : LIST_MS);
    return () => window.clearTimeout(timer);
  }, [ready, count, step, grid]);

  const revealing = count !== Infinity;
  const drawn = revealing ? items.slice(0, count) : items;
  return {
    ref,
    revealing,
    drawn,
    waiting: revealing ? Math.max(0, firstFew - drawn.length) : 0,
    /** While they arrive: each item fades and rises in as it is drawn (index.css). */
    className: revealing ? 'reveal-in' : '',
  };
}

/** A card or row still to come: its shape, pulsing; className gives its height (h-36, h-44…). */
export function Bone({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-xl bg-primary ring-1 ring-secondary motion-reduce:animate-none', className)} />;
}
