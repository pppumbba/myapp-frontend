// Adapted from lucide-animated (pqoqubbw/icons, MIT): gauge.tsx
import type { Transition } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 160,
  damping: 17,
  mass: 1,
};

/** Plays once when the row it sits in is pressed. */
export function GaugeIcon({ className }: { className?: string }) {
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
        d="m12 14 4-4"
        transition={DEFAULT_TRANSITION}
        variants={{
          animate: { translateX: 0.5, translateY: 3, rotate: 72 },
          normal: {
            translateX: 0,
            rotate: 0,
            translateY: 0,
          },
        }}
      />
      <path d="M3.34 19a10 10 0 1 1 17.32 0" />
    </svg>
  );
}
