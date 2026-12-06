// Adapted from lucide-animated (pqoqubbw/icons, MIT): sliders-horizontal.tsx
import type { Transition } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 100,
  damping: 12,
  mass: 0.4,
};

/** Plays once when the row it sits in is pressed. */
export function SlidersIcon({ className }: { className?: string }) {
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
    <motion.line
      animate={controls}
      initial={false}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x2: 14,
        },
        animate: {
          x2: 10,
        },
      }}
      x1="21"
      x2="14"
      y1="4"
      y2="4"
    />
    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 10,
        },
        animate: {
          x1: 5,
        },
      }}
      x1="10"
      x2="3"
      y1="4"
      y2="4"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x2: 12,
        },
        animate: {
          x2: 18,
        },
      }}
      x1="21"
      x2="12"
      y1="12"
      y2="12"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 8,
        },
        animate: {
          x1: 13,
        },
      }}
      x1="8"
      x2="3"
      y1="12"
      y2="12"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x2: 12,
        },
        animate: {
          x2: 4,
        },
      }}
      x1="3"
      x2="12"
      y1="20"
      y2="20"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 16,
        },
        animate: {
          x1: 8,
        },
      }}
      x1="16"
      x2="21"
      y1="20"
      y2="20"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 14,
          x2: 14,
        },
        animate: {
          x1: 9,
          x2: 9,
        },
      }}
      x1="14"
      x2="14"
      y1="2"
      y2="6"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 8,
          x2: 8,
        },
        animate: {
          x1: 14,
          x2: 14,
        },
      }}
      x1="8"
      x2="8"
      y1="10"
      y2="14"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 16,
          x2: 16,
        },
        animate: {
          x1: 8,
          x2: 8,
        },
      }}
      x1="16"
      x2="16"
      y1="18"
      y2="22"
    />
          </svg>
  );
}
