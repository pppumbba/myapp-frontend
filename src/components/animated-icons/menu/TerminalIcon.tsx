// Adapted from lucide-animated (pqoqubbw/icons, MIT): terminal.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const LINE_VARIANTS: Variants = {
  normal: { opacity: 1 },
  animate: {
    opacity: [1, 0, 1],
    transition: {
      duration: 0.8,
      repeat: Number.POSITIVE_INFINITY,
      ease: "linear",
    },
  },
};

/** Plays once when the row it sits in is pressed. */
export function TerminalIcon({ className }: { className?: string }) {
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
      <polyline points="4 17 10 11 4 5" />
      <motion.line
        animate={controls}
        initial="normal"
        variants={LINE_VARIANTS}
        x1="12"
        x2="20"
        y1="19"
        y2="19"
      />
    </svg>
  );
}
