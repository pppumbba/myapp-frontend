// Adapted from lucide-animated (pqoqubbw/icons, MIT): sparkles.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const SPARKLE_VARIANTS: Variants = {
  initial: {
    y: 0,
    fill: "none",
  },
  hover: {
    y: [0, -1, 0, 0],
    fill: "currentColor",
    transition: {
      duration: 1,
      bounce: 0.3,
    },
  },
};

const STAR_VARIANTS: Variants = {
  initial: {
    opacity: 1,
    x: 0,
    y: 0,
  },
  blink: () => ({
    opacity: [0, 1, 0, 0, 0, 0, 1],
    transition: {
      duration: 2,
      type: "spring",
      stiffness: 70,
      damping: 10,
      mass: 0.4,
    },
  }),
};

/** Plays once when the row it sits in is clicked. */
export function SparklesIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const starControls = useAnimation();
  const sparkleControls = useAnimation();
  useRowPlay(svg, () => {
          sparkleControls.start("hover");
          starControls.start("blink", { delay: 1 });
        }, () => {
          sparkleControls.start("initial");
          starControls.start("initial");
        });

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
        animate={sparkleControls}
        d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"
        variants={SPARKLE_VARIANTS}
      />
      <motion.path
        animate={starControls}
        d="M20 3v4"
        variants={STAR_VARIANTS}
      />
      <motion.path
        animate={starControls}
        d="M22 5h-4"
        variants={STAR_VARIANTS}
      />
      <motion.path
        animate={starControls}
        d="M4 17v2"
        variants={STAR_VARIANTS}
      />
      <motion.path
        animate={starControls}
        d="M5 18H3"
        variants={STAR_VARIANTS}
      />
    </svg>
  );
}
