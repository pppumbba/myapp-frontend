// Adapted from lucide-animated (pqoqubbw/icons, MIT): id-card.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const VARIANTS: Variants = {
  normal: {
    pathLength: 1,
    opacity: 1,
  },
  animate: (custom: number) => ({
    pathLength: [0, 1],
    opacity: [0, 1],
    transition: {
      duration: 0.3,
      delay: custom * 0.1,
    },
  }),
};

/** Plays once when the row it sits in is pressed. */
export function IdCardIcon({ className }: { className?: string }) {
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
        custom={2}
        d="M16 10h2"
        variants={VARIANTS}
      />
      <motion.path
        animate={controls}
        custom={2}
        d="M16 14h2"
        variants={VARIANTS}
      />
      <motion.path
        animate={controls}
        custom={0}
        d="M6.17 15a3 3 0 0 1 5.66 0"
        variants={VARIANTS}
      />
      <motion.circle
        animate={controls}
        custom={1}
        cx="9"
        cy="11"
        r="2"
        variants={VARIANTS}
      />
      <rect height="14" rx="2" width="20" x="2" y="5" />
    </svg>
  );
}
