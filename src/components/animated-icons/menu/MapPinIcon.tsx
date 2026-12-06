// Adapted from lucide-animated (pqoqubbw/icons, MIT): map-pin.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const SVG_VARIANTS: Variants = {
  normal: {
    y: 0,
  },
  animate: {
    y: [0, -5, -3],
    transition: {
      duration: 0.5,
      times: [0, 0.6, 1],
    },
  },
};

const CIRCLE_VARIANTS: Variants = {
  normal: {
    opacity: 1,
  },
  animate: {
    opacity: [0, 1],
    pathLength: [0, 1],
    pathOffset: [0.5, 0],
    transition: {
      delay: 0.3,
      duration: 0.5,
      opacity: { duration: 0.1, delay: 0.3 },
    },
  },
};

/** Plays once when the row it sits in is pressed. */
export function MapPinIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const controls = useAnimation();
  useRowPlay(svg, () => controls.start("animate"), () => controls.start("normal"));

  return (
    <motion.svg
      ref={svg}
      aria-hidden="true"
      className={className}
      animate={controls}
      fill="none"
      initial="normal"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      variants={SVG_VARIANTS}
      viewBox="0 0 24 24"
    >
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <motion.circle
        animate={controls}
        cx="12"
        cy="10"
        initial="normal"
        r="3"
        variants={CIRCLE_VARIANTS}
      />
    </motion.svg>
  );
}
