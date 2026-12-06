// Adapted from lucide-animated (pqoqubbw/icons, MIT): route.tsx
import type { Variants, Transition } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const CIRCLE_TRANSITION: Transition = {
  duration: 0.3,
  delay: 0.1,
  opacity: { delay: 0.15 },
};

const CIRCLE_VARIANTS: Variants = {
  normal: {
    pathLength: 1,
    opacity: 1,
  },
  animate: {
    pathLength: [0, 1],
    opacity: [0, 1],
  },
};

/** Plays once when the row it sits in is pressed. */
export function RouteIcon({ className }: { className?: string }) {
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
      <motion.circle
        animate={controls}
        cx="6"
        cy="19"
        r="3"
        transition={CIRCLE_TRANSITION}
        variants={CIRCLE_VARIANTS}
      />
      <motion.path
        animate={controls}
        d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"
        transition={{ duration: 0.7, delay: 0.5, opacity: { delay: 0.5 } }}
        variants={{
          normal: {
            pathLength: 1,
            opacity: 1,
            pathOffset: 0,
          },
          animate: {
            pathLength: [0, 1],
            opacity: [0, 1],
            pathOffset: [1, 0],
          },
        }}
      />
      <motion.circle
        animate={controls}
        cx="18"
        cy="5"
        r="3"
        transition={CIRCLE_TRANSITION}
        variants={CIRCLE_VARIANTS}
      />
    </svg>
  );
}
