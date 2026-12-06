// Adapted from lucide-animated (pqoqubbw/icons, MIT): alarm-clock.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const PATH_VARIANTS: Variants = {
  normal: {
    y: 0,
    x: 0,
    transition: {
      duration: 0.2,
      type: "spring",
      stiffness: 200,
      damping: 25,
    },
  },
  animate: {
    y: -1.5,
    x: [-1, 1, -1, 1, -1, 0],
    transition: {
      y: {
        duration: 0.2,
        type: "spring",
        stiffness: 200,
        damping: 25,
      },
      x: {
        duration: 0.3,
        repeat: Number.POSITIVE_INFINITY,
        ease: "linear",
      },
    },
  },
};

const SECONDARY_PATH_VARIANTS: Variants = {
  normal: {
    y: 0,
    x: 0,
    transition: {
      duration: 0.2,
      type: "spring",
      stiffness: 200,
      damping: 25,
    },
  },
  animate: {
    y: -2.5,
    x: [-2, 2, -2, 2, -2, 0],
    transition: {
      y: {
        duration: 0.2,
        type: "spring",
        stiffness: 200,
        damping: 25,
      },
      x: {
        duration: 0.3,
        repeat: Number.POSITIVE_INFINITY,
        ease: "linear",
      },
    },
  },
};

/** Plays once when the row it sits in is pressed. */
export function AlarmIcon({ className }: { className?: string }) {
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
        d="M18 20.5L19.5 22"
        initial="normal"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={controls}
        d="M6 20.5L4.5 22"
        initial="normal"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={controls}
        d="M21 13C21 17.968 16.968 22 12 22C7.032 22 3 17.968 3 13C3 8.032 7.032 4 12 4C16.968 4 21 8.032 21 13Z"
        initial="normal"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={controls}
        d="M15.339 15.862L12.549 14.197C12.063 13.909 11.667 13.216 11.667 12.649V8.95898"
        initial="normal"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={controls}
        d="M18 2L21.747 5.31064"
        initial="normal"
        variants={SECONDARY_PATH_VARIANTS}
      />
      <motion.path
        animate={controls}
        d="M6 2L2.25304 5.31064"
        initial="normal"
        variants={SECONDARY_PATH_VARIANTS}
      />
    </svg>
  );
}
