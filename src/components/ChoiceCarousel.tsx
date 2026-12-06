import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from '@untitledui/icons';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';

/** How much smaller a card is once it is half the row away from the middle. */
const SIDE_SCALE = 0.18;
/** How far the mouse moves before a press becomes a drag (and the click is dropped). */
const DRAG_PX = 5;

/**
 * Choices in one row that slides sideways: drag it with the mouse, swipe it, or use the arrows at
 * its ends. Cards snap to the middle (the first and last stay at their end), and those towards either side are drawn smaller. The picked
 * card (aria-checked) is brought to the middle when it opens. Children are the cards; give them a
 * fixed width and shrink-0.
 */
export function ChoiceCarousel({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const drag = useRef<{ x: number; left: number; id: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const [dragging, setDragging] = useState(false);

  /** Scales each card by how far its middle is from the row's, and notes whether an end is reached. */
  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const middle = el.scrollLeft + el.clientWidth / 2;
    const half = el.clientWidth / 2 || 1;
    for (const node of Array.from(el.children) as HTMLElement[]) {
      const away = Math.min(1, Math.abs(node.offsetLeft + node.offsetWidth / 2 - middle) / half);
      node.style.transform = `scale(${1 - away * SIDE_SCALE})`;
      node.style.opacity = String(1 - away * 0.35);
    }
    setEnds({ start: el.scrollLeft <= 1, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 });
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const picked = el.querySelector<HTMLElement>('[aria-checked="true"]');
    if (picked) el.scrollLeft = picked.offsetLeft - (el.clientWidth - picked.offsetWidth) / 2;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // One card per press.
  const slide = (dir: 1 | -1) => {
    const el = track.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (!el || !card) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    el.scrollBy({ left: dir * (card.offsetWidth + gap), behavior: reduce() ? 'auto' : 'smooth' });
  };

  // Mouse drag: snapping is off while the row follows the mouse, and it settles on the nearest card after.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !track.current) return;
    drag.current = { x: e.clientX, left: track.current.scrollLeft, id: e.pointerId, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = track.current;
    if (!d || !el || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(dx) < DRAG_PX) return;
      d.moved = true;
      // Captured only once it is a drag, so a plain click still lands on the card.
      el.setPointerCapture(d.id);
      setDragging(true);
    }
    el.scrollLeft = d.left - dx;
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = track.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.moved || !el) return;
    justDragged.current = true;
    if (el.hasPointerCapture(d.id)) el.releasePointerCapture(d.id);
    setDragging(false);
    // Settle where a card is in the middle, or at an end (the first and last cards can't reach it).
    const max = el.scrollWidth - el.clientWidth;
    let left = el.scrollLeft;
    let best = Infinity;
    for (const node of Array.from(el.children) as HTMLElement[]) {
      const at = Math.min(max, Math.max(0, node.offsetLeft - (el.clientWidth - node.offsetWidth) / 2));
      if (Math.abs(at - el.scrollLeft) < best) {
        best = Math.abs(at - el.scrollLeft);
        left = at;
      }
    }
    el.scrollTo({ left, behavior: reduce() ? 'auto' : 'smooth' });
  };
  // The click that ends a drag doesn't pick the card under the mouse.
  const onClickCapture = (e: React.MouseEvent) => {
    if (!justDragged.current) return;
    justDragged.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const arrow = (dir: 1 | -1, hidden: boolean) => (
    <button
      type="button"
      aria-label={dir < 0 ? t('Previous') : t('Next')}
      tabIndex={-1}
      onClick={() => slide(dir)}
      className={cx(
        'absolute top-1/2 z-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-fg-quaternary shadow-xs ring-1 ring-secondary transition duration-100 ease-linear hover:text-fg-quaternary_hover',
        dir < 0 ? '-left-3' : '-right-3',
        hidden && 'pointer-events-none opacity-0',
      )}
    >
      {dir < 0 ? <ChevronLeft className="size-4 stroke-[2.25px]" /> : <ChevronRight className="size-4 stroke-[2.25px]" />}
    </button>
  );

  return (
    <div className={cx('relative min-w-0', className)}>
      {arrow(-1, ends.start)}
      <div
        ref={track}
        role="radiogroup"
        aria-label={label}
        onScroll={measure}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
        onDragStart={(e) => e.preventDefault()}
        data-no-rubber-band
        className={cx(
          'flex gap-3 overflow-x-auto px-1 py-2 [scrollbar-width:none] [&>*]:snap-center [&>*]:will-change-transform',
          dragging ? 'cursor-grabbing select-none' : 'snap-x snap-mandatory cursor-grab',
          // The cards fade out at an edge that has more behind it.
          !ends.start && !ends.end && '[mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)]',
          ends.start && !ends.end && '[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]',
          !ends.start && ends.end && '[mask-image:linear-gradient(to_right,transparent,black_2.5rem)]',
        )}
      >
        {children}
      </div>
      {arrow(1, ends.end)}
    </div>
  );
}
