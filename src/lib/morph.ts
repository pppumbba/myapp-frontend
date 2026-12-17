/**
 * A panel growing out of the button that opened it: it starts as the button (same place, size and
 * rounding) and opens out to its own box, its contents fading in once it has room. Called in a
 * frame after the panel is placed, before it is first painted. Reduced motion: a plain fade.
 */
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

export function morphFrom(trigger: Element, panel: HTMLElement, content?: HTMLElement | null) {
  const p = panel.getBoundingClientRect();
  const b = trigger.getBoundingClientRect();
  if (!p.width || !p.height || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
    return;
  }
  const radius = (el: Element) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  // Clipped to the button's size at the panel's top left, and moved onto the button.
  const from = `inset(0px ${Math.max(0, p.width - b.width)}px ${Math.max(0, p.height - b.height)}px 0px round ${radius(trigger)}px)`;
  const to = `inset(0px 0px 0px 0px round ${radius(panel)}px)`;
  panel.animate(
    [
      { transform: `translate(${b.left - p.left}px, ${b.top - p.top}px)`, clipPath: from },
      { transform: 'none', clipPath: to },
    ],
    { duration: 320, easing: EASE },
  );
  content?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 90, easing: 'ease-out', fill: 'backwards' });
}
