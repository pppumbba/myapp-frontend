// Adapted from lucide-animated (pqoqubbw/icons, MIT): cloud-upload.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const CLOUD_VARIANTS: Variants = {
  initial: { y: -2 },
  active: { y: 0 },
};

/** Plays once when the row it sits in is pressed. */
export function CloudIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const controls = useAnimation();
  useRowPlay(svg, () => controls.start("initial"), () => controls.start("active"));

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
      <path d="M4.2 15.1A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.2" />
      <motion.g
        animate={controls}
        transition={{
          duration: 0.3,
          ease: [0.68, -0.6, 0.32, 1.6],
        }}
        variants={CLOUD_VARIANTS}
      >
        <path d="M12 13v8" />
        <path d="m8 17 4-4 4 4" />
      </motion.g>
    </svg>
  );
}
