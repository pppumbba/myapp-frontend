// Adapted from lucide-animated (pqoqubbw/icons, MIT): workflow.tsx
import type { Variants, Transition } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const TRANSITION: Transition = {
  duration: 0.3,
  opacity: { delay: 0.15 },
};

const VARIANTS: Variants = {
  normal: {
    pathLength: 1,
    opacity: 1,
  },
  animate: (custom: number) => ({
    pathLength: [0, 1],
    opacity: [0, 1],
    transition: {
      ...TRANSITION,
      delay: 0.1 * custom,
    },
  }),
};

/** Plays once when the row it sits in is pressed. */
export function WorkflowIcon({ className }: { className?: string }) {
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
        custom={0}
        height="8"
        rx="2"
        variants={VARIANTS}
        width="8"
        x="3"
        y="3"
      />
      <motion.path
        animate={controls}
        custom={3}
        d="M7 11v4a2 2 0 0 0 2 2h4"
        variants={VARIANTS}
      />
      <motion.rect
        animate={controls}
        custom={0}
        height="8"
        rx="2"
        variants={VARIANTS}
        width="8"
        x="13"
        y="13"
      />
    </svg>
  );
}
