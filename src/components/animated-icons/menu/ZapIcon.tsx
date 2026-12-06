// Adapted from lucide-animated (pqoqubbw/icons, MIT): zap.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const PATH_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    pathLength: 1,
    transition: {
      duration: 0.6,
      opacity: { duration: 0.1 },
    },
  },
  animate: {
    opacity: [0, 1],
    pathLength: [0, 1],
    transition: {
      duration: 0.6,
      opacity: { duration: 0.1 },
    },
  },
};

/** Plays once when the row it sits in is clicked. */
export function ZapIcon({ className }: { className?: string }) {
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
        d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"
        variants={PATH_VARIANTS}
      />
    </svg>
  );
}
