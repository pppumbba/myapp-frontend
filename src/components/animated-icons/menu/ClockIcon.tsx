// Adapted from lucide-animated (pqoqubbw/icons, MIT): clock.tsx
import type { Variants, Transition } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const HAND_TRANSITION: Transition = {
  duration: 0.6,
  ease: [0.4, 0, 0.2, 1],
};

const HAND_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    originX: "0%",
    originY: "100%",
  },
  animate: {
    rotate: 360,
    originX: "0%",
    originY: "100%",
  },
};

const MINUTE_HAND_TRANSITION: Transition = {
  duration: 0.5,
  ease: "easeInOut",
};

const MINUTE_HAND_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    originX: "0%",
    originY: "100%",
  },
  animate: {
    rotate: 45,
    originX: "0%",
    originY: "100%",
  },
};

/** Plays once when the row it sits in is clicked. */
export function ClockIcon({ className }: { className?: string }) {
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
      <circle cx="12" cy="12" r="10" />
      <motion.line
        animate={controls}
        initial="normal"
        transition={HAND_TRANSITION}
        variants={HAND_VARIANTS}
        x1="12"
        x2="12"
        y1="12"
        y2="6"
      />
      <motion.line
        animate={controls}
        initial="normal"
        transition={MINUTE_HAND_TRANSITION}
        variants={MINUTE_HAND_VARIANTS}
        x1="12"
        x2="16"
        y1="12"
        y2="12"
      />
    </svg>
  );
}
