import type { MouseEvent } from 'react';

/** The view transition name a meta's card and the meta's page share while one opens into the other. */
export const META_OPEN = 'meta-open';

/** On <html> while an expanding transition runs: pages skip their own fade-in (index.css), which would hide them. */
const RUNNING = 'vt-expanding';

/** On <html> too while a page shrinks back: index.css times the two pictures for that direction. */
const SHRINKING = 'vt-shrinking';

/** Longest it waits for the new page to be drawn before letting the transition go on anyway. */
const MAX_WAIT = 1500;

/**
 * Resolves once the element that carries [name] on the new page is in the document (and the one
 * it grows from has gone): React Router renders a navigation in a React transition, so the page
 * isn't there yet when go() returns. Watches the DOM rather than frames, which are paused while
 * the browser holds the old picture.
 */
function drawn(name: string, from: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const ready = () => !from.isConnected && !!document.querySelector(`[data-view-transition="${name}"]`);
    if (ready()) return resolve();
    const done = () => {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const observer = new MutationObserver(() => ready() && done());
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = setTimeout(done, MAX_WAIT);
  });
}

/**
 * Resolves with the element a page shrinks back into, once it is in the document and the page that
 * carried [name] has gone; null if it doesn't turn up (a filter hides it), so the page just fades.
 */
function landed(name: string, find: () => HTMLElement | null): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const ready = () => (document.querySelector(`[data-view-transition="${name}"]`) ? null : find());
    const first = ready();
    if (first) return resolve(first);
    const done = (el: HTMLElement | null) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(el);
    };
    const observer = new MutationObserver(() => {
      const el = ready();
      if (el) done(el);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = setTimeout(() => done(ready()), MAX_WAIT);
  });
}

/** After an expanding or shrinking transition: fade-ins stay off for what is on screen, then pages get them back. */
function settle() {
  // Turning the fade-ins back on would play them now, after the page has grown or shrunk: what is
  // on screen keeps them off; pages opened later fade in as usual.
  document.querySelectorAll<HTMLElement>('.page-enter > *, .blur-in').forEach((el) => {
    el.style.animation = 'none';
  });
  document.documentElement.classList.remove(RUNNING, SHRINKING);
}

const plainClick = (e: MouseEvent<HTMLElement>) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
const canAnimate = () => typeof document.startViewTransition === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Goes back from a page that carries [name] (data-view-transition and the style) to the element
 * it opened from, the page shrinking into it: find() names that element on the page go() leads to
 * (a meta's card on the Metas page). Plain clicks only, as openExpanding.
 */
export function closeShrinking(e: MouseEvent<HTMLElement>, go: () => void, find: () => HTMLElement | null, name = META_OPEN) {
  if (!plainClick(e) || !canAnimate()) return;
  e.preventDefault();
  document.documentElement.classList.add(RUNNING, SHRINKING);
  let target: HTMLElement | null = null;
  const transition = document.startViewTransition(async () => {
    go();
    target = await landed(name, find);
    if (target) target.style.viewTransitionName = name;
  });
  void transition.finished.finally(() => {
    if (target) target.style.viewTransitionName = '';
    settle();
  });
}

/**
 * Opens a page with the clicked element growing into it (the View Transitions API): the element
 * takes [name] for the moment of the switch, and the page that opens carries the same name (as a
 * style and as data-view-transition, by which it is waited for). A click that opens a new tab,
 * reduced motion, or a browser without view transitions leaves the link to do its usual thing.
 */
export function openExpanding(e: MouseEvent<HTMLElement>, from: HTMLElement | null, go: () => void, name = META_OPEN) {
  if (!plainClick(e) || !from || !canAnimate()) return;
  e.preventDefault();
  from.style.viewTransitionName = name;
  document.documentElement.classList.add(RUNNING);
  const transition = document.startViewTransition(() => {
    go();
    return drawn(name, from);
  });
  void transition.finished.finally(() => {
    from.style.viewTransitionName = '';
    settle();
  });
}
