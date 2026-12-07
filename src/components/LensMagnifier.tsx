import { useEffect, useRef } from 'react';
import { onLiquidMotion } from './LiquidGlass';

/**
 * Magnifies the menu under a liquid lens. Text can't go through WebGL, so the lens holds a copy of
 * its list's items (everything in the list beside the lens itself), enlarged about the lens
 * (its middle top to bottom, its icon side to side) and clipped to its shape; the lens sits over
 * the real items and its glass hides them.
 *
 * Goes inside the lens element (the springing highlight, absolutely placed in its list). The lens
 * moves and stretches by its transform (its origin at its centre), so each frame the copy undoes
 * that and lines up with the real items, magnified. The copy is inert, hidden from assistive tech,
 * without ids, and is taken again when the list changes (a group opening, the current item).
 */
export function LensMagnifier({ zoom = 1.15, className = '' }: { zoom?: number; className?: string }) {
  const clip = useRef<HTMLSpanElement>(null);
  const copy = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = copy.current;
    const lens = clip.current?.parentElement;
    const list = lens?.parentElement;
    if (!wrap || !lens || !list) return;

    let frame = 0;
    const take = () => {
      frame = 0;
      const items = [...list.children].filter((el) => el !== lens).map((el) => el.cloneNode(true) as Element);
      for (const item of items) {
        item.removeAttribute('id');
        item.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      }
      wrap.replaceChildren(...items);
      place();
    };
    const retake = () => {
      if (!frame) frame = requestAnimationFrame(take);
    };

    /** Lines the copy up with the real items, magnified about the lens as it is now (its middle down, its icon across). */
    const place = () => {
      const m = new DOMMatrixReadOnly(getComputedStyle(lens).transform === 'none' ? undefined : getComputedStyle(lens).transform);
      // The lens's stretch and how far it has moved from where it is drawn.
      const sx = m.a || 1;
      const sy = m.d || 1;
      const kx = zoom / sx;
      const ky = zoom / sy;
      // Across, about the start of the item (its icon) rather than the middle: a menu item is
      // wide, and magnified about its middle the icon would slide out past the lens's edge.
      const cx = lens.offsetLeft + Math.min(24, lens.offsetWidth / 2);
      const cy = lens.offsetTop + lens.offsetHeight / 2;
      wrap.style.left = `${-lens.offsetLeft}px`;
      wrap.style.top = `${-lens.offsetTop}px`;
      wrap.style.width = `${list.offsetWidth}px`;
      wrap.style.height = `${list.offsetHeight}px`;
      wrap.style.transformOrigin = `${cx}px ${cy}px`;
      // The lens stretches about its own middle; an anchor off that middle needs the difference undone.
      const offMiddle = (cx - (lens.offsetLeft + lens.offsetWidth / 2)) * (1 / sx - 1);
      wrap.style.transform = `translate(${offMiddle - kx * m.e}px, ${-ky * m.f}px) scale(${kx}, ${ky})`;
    };

    take();
    const stopMotion = onLiquidMotion(lens, place);
    // The lens moving to another item changes its left/top.
    const moved = new MutationObserver(place);
    moved.observe(lens, { attributes: true, attributeFilter: ['style'] });
    // Groups opening, the current item, items coming and going; not the edge shrink's inline styles.
    const changed = new MutationObserver((records) => {
      if (records.some((r) => !wrap.contains(r.target) && r.target !== lens && !lens.contains(r.target))) retake();
    });
    changed.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-current', 'data-current', 'aria-expanded', 'class'] });
    const resize = new ResizeObserver(place);
    resize.observe(list);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      stopMotion();
      moved.disconnect();
      changed.disconnect();
      resize.disconnect();
      wrap.replaceChildren();
    };
  }, [zoom]);

  return (
    <span ref={clip} aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${className}`}>
      <div ref={copy} inert className="absolute" />
    </span>
  );
}
