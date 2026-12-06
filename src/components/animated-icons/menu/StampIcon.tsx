// Adapted from lucide-animated (pqoqubbw/icons, MIT): stamp.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const STAMP_VARIANTS: Variants = {
  normal: {
    translateY: 0,
    transition: { duration: 0.4, ease: [0.34, 1.56, 0.64, 1] },
  },
  animate: {
    translateY: [0, 4, 4, -1, 0],
    transition: {
      duration: 0.8,
      ease: "easeInOut",
      times: [0, 0.35, 0.65, 0.82, 1],
    },
  },
};

const INK_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    scaleX: 1,
    transition: { duration: 0.4 },
  },
  animate: {
    opacity: [1, 0.4, 1.4, 1],
    scaleX: [1, 0.85, 0.85, 1],
    transition: {
      duration: 0.8,
      ease: "easeInOut",
      times: [0, 0.35, 0.65, 1],
    },
  },
};

/** Plays once when the row it sits in is pressed. */
export function StampIcon({ className }: { className?: string }) {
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
      <motion.path
        animate={controls}
        d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13"
        initial="normal"
        variants={STAMP_VARIANTS}
      />
      <motion.path
        animate={controls}
        d="M20 15.5a2.5 2.5 0 0 0-2.5-2.5h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1z"
        initial="normal"
        variants={STAMP_VARIANTS}
      />
      <motion.path
        animate={controls}
        d="M5 22h14"
        initial="normal"
        style={{ transformOrigin: "12px 22px" }}
        variants={INK_VARIANTS}
      />
    </svg>
  );
}
