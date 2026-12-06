// Adapted from lucide-animated (pqoqubbw/icons, MIT): coffee.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const PATH_VARIANTS: Variants = {
  normal: {
    y: 0,
    opacity: 1,
  },
  animate: (custom: number) => ({
    y: -3,
    opacity: [0, 1, 0],
    transition: {
      repeat: Number.POSITIVE_INFINITY,
      duration: 1.5,
      ease: "easeInOut",
      delay: 0.2 * custom,
    },
  }),
};

/** Plays once when the row it sits in is pressed. */
export function CoffeeIcon({ className }: { className?: string }) {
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
      style={{ overflow: "visible" }}
      viewBox="0 0 24 24"
    >
      <motion.path
        animate={controls}
        custom={0.2}
        d="M10 2v2"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={controls}
        custom={0.4}
        d="M14 2v2"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={controls}
        custom={0}
        d="M6 2v2"
        variants={PATH_VARIANTS}
      />
      <path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" />
    </svg>
  );
}
