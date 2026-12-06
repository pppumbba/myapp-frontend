// Adapted from lucide-animated (pqoqubbw/icons, MIT): layers.tsx
import type { Transition } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 100,
  damping: 14,
  mass: 1,
};

/** Plays once when the row it sits in is pressed. */
export function LayersIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const controls = useAnimation();
  useRowPlay(svg, async () => {
          await controls.start("firstState");
          await controls.start("secondState");
        }, () => controls.start("normal"));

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
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <motion.path
        animate={controls}
        d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"
        transition={DEFAULT_TRANSITION}
        variants={{
          normal: { y: 0 },
          firstState: { y: -9 },
          secondState: { y: 0 },
        }}
      />
      <motion.path
        animate={controls}
        d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"
        transition={DEFAULT_TRANSITION}
        variants={{
          normal: { y: 0 },
          firstState: { y: -5 },
          secondState: { y: 0 },
        }}
      />
    </svg>
  );
}
