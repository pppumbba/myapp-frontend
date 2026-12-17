/**
 * Rubber-band scrolling everywhere in the app: when a scroll area (the page, a modal, a grid, a
 * dropdown, the menu, a chat…) is at an edge and the wheel, a trackpad or a finger pushes on, its
 * content stretches past the edge with growing resistance, then springs back. One listener for
 * the whole document finds the area under the pointer, as the browser does when it scrolls.
 *
 * Any push at an edge bands: a scroll that runs into it (the wheel still turning, a trackpad's
 * momentum, a finger still dragging) as much as a fresh push there. The feel is borrowed from
 * elastic-scroll-polyfill: ease-out-quint, a quick bounce away and a long, soft way back.
 *
 * Only areas that can scroll band: one whose content fits stays still. Left alone: whatever already handled the wheel itself (preventDefault, e.g. a zoomable canvas),
 * anything inside [data-no-rubber-band] or an editor, iOS (it bounces by itself), and everything
 * while reduced motion is asked for.
 */

/** The farthest content stretches past an edge, however hard it is pushed. */
const MAX = 72;
/** No wheel event for this long: the push is over, spring back. One mouse notch to the next fits inside, as does the bounce away. */
const IDLE_MS = 100;
/**
 * The longest a wheel keeps it stretched: a trackpad's momentum goes on sending wheel events
 * after the fingers lift, which would hold it out until the momentum died away.
 */
const HOLD_MS = 160;
/** ease-out-quint, as elastic-scroll-polyfill eases both ways. */
const EASE = 'cubic-bezier(.23,1,.32,1)';
/** Stretching out with the wheel: quick, so it follows the push. */
const AWAY = `transform 90ms ${EASE}`;
/** The way back: long and soft. */
const BACK_MS = 750;
const BACK = `transform ${BACK_MS}ms ${EASE}`;
/** Never band inside these. */
const SKIP = '[data-no-rubber-band], [contenteditable="true"], .cm-editor, input, select';

type Axis = 'x' | 'y';

/** How far content pushed `raw` px past an edge shows: less and less the harder it's pushed. */
const stretch = (raw: number) => Math.sign(raw) * MAX * (1 - Math.exp(-Math.abs(raw) / (MAX * 2.5)));

const page = () => document.scrollingElement ?? document.documentElement;

/** How far el can scroll along axis (0: it can't). */
function room(el: Element, axis: Axis) {
  return axis === 'x' ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
}

/** Whether el is a scroll area along axis: it has room and lets it be scrolled. */
function scrolls(el: Element, axis: Axis) {
  if (room(el, axis) <= 1) return false;
  if (el === page()) return true;
  const overflow = getComputedStyle(el)[axis === 'x' ? 'overflowX' : 'overflowY'];
  return overflow === 'auto' || overflow === 'scroll';
}

/**
 * The scroll area a push of d along axis lands on, starting at target: the nearest one that
 * scrolls that way, or the page. null when it lands inside something we leave alone.
 */
function scrollerAt(target: Element, axis: Axis): Element | null {
  if (target.closest(SKIP)) return null;
  for (let el: Element | null = target; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (scrolls(el, axis)) return el;
  }
  // A page locked behind a modal or an open dropdown (overflow hidden) stays still.
  const locked = [document.documentElement, document.body].some((el) => getComputedStyle(el)[axis === 'x' ? 'overflowX' : 'overflowY'] === 'hidden');
  if (locked) return null;
  // Only something that really scrolls bands: a page that fits stays still (and a sideways swipe
  // over the page stays the browser's back/forward gesture).
  if (room(page(), axis) <= 1) return null;
  return page();
}

/** What moves when el stretches: its children (the page: its main area, the menus stay put). */
function contentOf(el: Element): HTMLElement[] {
  if (el === page()) {
    const main = document.querySelector('main');
    return main ? [main] : [];
  }
  return [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !(c instanceof HTMLTemplateElement));
}

/** The stretch under way: on which area, how far each way, and the content it moves. */
type Band = {
  el: Element;
  raw: { x: number; y: number };
  /** Each moved element's own inline transform and transition, given back when it settles. */
  moved: Map<HTMLElement, { transform: string; transition: string; ours: string }>;
};

let band: Band | null = null;
let idle = 0;
let heldSince = 0;
// The wheel already sprang back (momentum still coming): take its pushes, stretch no more.
let settling = false;
let touch: { x: number; y: number; target: Element } | null = null;

/**
 * Parts that stay put along one axis while the rest of their scroll area stretches: band-pin-y
 * (a sticky header row) and band-pin-x (a frozen column's cells). Each is moved back as far as
 * its area's content moves, on its own axis; inside a pinned header a frozen cell is both.
 * Only inside a scroll area of its own: what the page holds is never sticky to the page.
 */
const PINS = '.band-pin-x, .band-pin-y';

/** Whether pin sticks to area, not to a scroll box between them (a nested grid's own). */
function pinnedTo(pin: Element, area: Element) {
  for (let el = pin.parentElement; el && el !== area; el = el.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(el);
    if (/auto|scroll|hidden/.test(overflowX + overflowY)) return false;
  }
  return true;
}

const translate = (x: number, y: number) => (x || y ? `translate3d(${x}px, ${y}px, 0)` : '');

/** Draws b: following a wheel (eased a little), under a finger (at once), or springing back. */
function draw(b: Band, motion: 'wheel' | 'finger' | 'back') {
  const x = stretch(b.raw.x);
  const y = stretch(b.raw.y);
  const moves: [HTMLElement, string][] = contentOf(b.el).map((el) => [el, translate(x, y)]);
  if (b.el !== page()) {
    for (const pin of b.el.querySelectorAll<HTMLElement>(PINS)) {
      if (!pinnedTo(pin, b.el)) continue;
      moves.push([pin, translate(pin.classList.contains('band-pin-x') ? -x : 0, pin.classList.contains('band-pin-y') ? -y : 0)]);
    }
  }
  for (const [el, shift] of moves) {
    let saved = b.moved.get(el);
    if (!saved) {
      saved = { transform: el.style.transform, transition: el.style.transition, ours: '' };
      b.moved.set(el, saved);
    }
    // Before the element's own transform, so a row placed by one keeps its place.
    const next = [shift, saved.transform].filter(Boolean).join(' ');
    el.style.transition = motion === 'back' ? BACK : motion === 'wheel' ? AWAY : 'none';
    el.style.transform = next;
    saved.ours = next;
  }
}

/** Springs the band back and, once it has, gives each element its own styles again. */
function release() {
  window.clearTimeout(idle);
  heldSince = 0;
  const b = band;
  band = null;
  if (!b) return;
  b.raw.x = 0;
  b.raw.y = 0;
  draw(b, 'back');
  window.setTimeout(() => {
    b.moved.forEach((saved, el) => {
      // Only if nothing else changed it meanwhile (React drawing the element again).
      if (el.style.transform === saved.ours) el.style.transform = saved.transform;
      el.style.transition = saved.transition;
    });
  }, BACK_MS + 20);
}

/**
 * A push of d px along axis (positive: towards the end) on target. Returns true when the band
 * took it: stretching past an edge, or easing an existing stretch back first.
 */
function push(target: Element, axis: Axis, d: number): boolean {
  if (!d) return false;
  const el = scrollerAt(target, axis);
  if (!el) return false;
  if (band && band.el !== el) release();
  const raw = band?.raw[axis] ?? 0;
  // A stretch is undone before the area scrolls again (raw runs against the push).
  if (band && raw && Math.sign(d) === Math.sign(raw)) {
    band.raw[axis] = Math.sign(raw) * Math.max(0, Math.abs(raw) - Math.abs(d));
    return true;
  }
  const pos = axis === 'x' ? el.scrollLeft : el.scrollTop;
  const end = room(el, axis);
  const atStart = pos <= 0 && d < 0;
  const atEnd = pos >= end - 1 && d > 0;
  if ((!atStart && !atEnd) || !contentOf(el).length) return false;
  if (!settling) {
    band ??= { el, raw: { x: 0, y: 0 }, moved: new Map() };
    band.raw[axis] -= d;
  }
  return true;
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function onWheel(e: WheelEvent) {
  if (e.defaultPrevented || e.ctrlKey || reduced() || !(e.target instanceof Element)) return;
  const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
  // Shift+wheel scrolls sideways.
  const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * scale;
  const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * scale;
  // Only along the way it mostly moves: a trackpad's sideways drift doesn't wiggle a vertical scroll.
  const used = Math.abs(dx) > Math.abs(dy) ? push(e.target, 'x', dx) : push(e.target, 'y', dy);
  if (!used) return;
  // The band takes it: not the area around it, nor the browser's back/forward swipe.
  e.preventDefault();
  window.clearTimeout(idle);
  // A pause in the wheel ends it: spring back, and the next push may stretch again.
  idle = window.setTimeout(() => {
    settling = false;
    release();
  }, IDLE_MS);
  if (settling || !band) return;
  heldSince ||= performance.now();
  if (performance.now() - heldSince > HOLD_MS) {
    // Held long enough: back now, and stay back until the wheel pauses.
    settling = true;
    release();
    return;
  }
  draw(band, 'wheel');
}

function onTouchStart(e: TouchEvent) {
  window.clearTimeout(idle);
  settling = false;
  const t = e.touches[0];
  touch = e.touches.length === 1 && e.target instanceof Element ? { x: t.clientX, y: t.clientY, target: e.target } : null;
}

function onTouchMove(e: TouchEvent) {
  if (!touch || e.touches.length !== 1 || reduced()) return;
  const { clientX, clientY } = e.touches[0];
  // A finger moving down pushes towards the start.
  const dx = touch.x - clientX;
  const dy = touch.y - clientY;
  const used = Math.abs(dx) > Math.abs(dy) ? push(touch.target, 'x', dx) : push(touch.target, 'y', dy);
  touch = { ...touch, x: clientX, y: clientY };
  if (!used) return;
  if (e.cancelable) e.preventDefault();
  if (band) draw(band, 'finger');
}

function onTouchEnd() {
  touch = null;
  release();
}

let installed = false;

/** Turns the band on for the whole app; once is enough. */
export function installRubberBand() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  // Bubbling, so anything that handles the wheel itself has done so (and prevented it) first.
  window.addEventListener('wheel', onWheel, { passive: false });
  // iOS bounces every scroll area by itself.
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) return;
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('touchend', onTouchEnd);
  window.addEventListener('touchcancel', onTouchEnd);
}
