import { useEffect, useRef, type RefObject } from 'react';
import { useReducedMotion } from 'motion/react';

/** What counts as the row an icon sits in: a menu link, a group's button… */
const ROW = 'a, button, summary, [role="button"], [role="menuitem"], [role="option"], [role="tab"]';

/** How a row says it is the current one: a page's link (aria-current), a group holding it (data-current). */
const CURRENT = ['aria-current', 'data-current'];
const isCurrent = (row: Element) => CURRENT.some((name) => {
  const value = row.getAttribute(name);
  return value !== null && value !== 'false';
});

/**
 * Plays an animated icon once when the row it sits in becomes the current one (its screen
 * opened: from the menu, the palette, a link or the back button), then lets it settle back, so
 * the next time it becomes current it plays again; also once when the page first shows it
 * already current. Not on a press that doesn't change the screen. The icon stays a plain drop-in wherever
 * an Untitled UI icon component goes. Nothing plays when motion is reduced.
 */
export function useRowPlay(svg: RefObject<SVGSVGElement | null>, start: () => unknown, stop: () => unknown) {
  const reduced = useReducedMotion();
  const play = useRef({ start, stop });
  play.current = { start, stop };

  useEffect(() => {
    const el = svg.current;
    if (!el || reduced) return;
    const row = el.closest<HTMLElement>(ROW) ?? el.parentElement;
    if (!row) return;
    let alive = true;
    let current = isCurrent(row);
    const go = async () => {
      await play.current.start();
      if (alive) play.current.stop();
    };
    // Already current when it first shows (the page just loaded): play it once then too. Not in
    // a menu that is hidden for now (the folded rail's twin), where nobody would see it.
    if (current && el.getClientRects().length) void go();
    const watch = new MutationObserver(() => {
      const now = isCurrent(row);
      if (now && !current) void go();
      current = now;
    });
    watch.observe(row, { attributes: true, attributeFilter: CURRENT });
    return () => {
      alive = false;
      watch.disconnect();
    };
  }, [svg, reduced]);
}
