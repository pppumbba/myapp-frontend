// Adapted from lucide-animated (pqoqubbw/icons, MIT): layout-grid.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const RECT_1_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: {
    translateX: [0, 11, 11, 0],
    translateY: [0, 0, 0, 0],
    transition: { duration: 0.8, ease: "easeInOut", times: [0, 0.4, 0.6, 1] },
  },
};

const RECT_2_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: {
    translateX: [0, 0, 0, 0],
    translateY: [0, 11, 11, 0],
    transition: { duration: 0.8, ease: "easeInOut", times: [0, 0.4, 0.6, 1] },
  },
};

const RECT_3_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: {
    translateX: [0, -11, -11, 0],
    translateY: [0, 0, 0, 0],
    transition: { duration: 0.8, ease: "easeInOut", times: [0, 0.4, 0.6, 1] },
  },
};

const RECT_4_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: {
    translateX: [0, 0, 0, 0],
    translateY: [0, -11, -11, 0],
    transition: { duration: 0.8, ease: "easeInOut", times: [0, 0.4, 0.6, 1] },
  },
};

/** Plays once when the row it sits in is clicked. */
export function LayoutGridIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const controls = useAnimation();
  useRowPlay(svg, () => controls.start("animate"), () => controls.start("normal"));

  return (
    <svg
      ref={svg}
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <motion.rect
        animate={controls}
        height="7"
        initial="normal"
        rx="1"
        variants={RECT_1_VARIANTS}
        width="7"
        x="3"
        y="3"
      />
      <motion.rect
        animate={controls}
        height="7"
        initial="normal"
        rx="1"
        variants={RECT_2_VARIANTS}
        width="7"
        x="14"
        y="3"
      />
      <motion.rect
        animate={controls}
        height="7"
        initial="normal"
        rx="1"
        variants={RECT_3_VARIANTS}
        width="7"
        x="14"
        y="14"
      />
      <motion.rect
        animate={controls}
        height="7"
        initial="normal"
        rx="1"
        variants={RECT_4_VARIANTS}
        width="7"
        x="3"
        y="14"
      />
    </svg>
  );
}
