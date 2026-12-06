// Adapted from lucide-animated (pqoqubbw/icons, MIT): stethoscope.tsx
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const DURATION = 0.25;

const CALCULATE_DELAY = (i: number) => (i === 0 ? 0.1 : i * DURATION + 0.1);

/** Plays once when the row it sits in is pressed. */
export function StethoscopeIcon({ className }: { className?: string }) {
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
        d="M11 2v2"
        transition={{
          duration: DURATION,
          delay: CALCULATE_DELAY(2),
          opacity: { delay: CALCULATE_DELAY(2) },
        }}
        variants={{
          normal: {
            pathLength: 1,
            pathOffset: 0,
            opacity: 1,
            transition: { delay: 0 },
          },
          animate: {
            pathOffset: [1, 0],
            pathLength: [0, 1],
            opacity: [0, 1],
          },
        }}
      />
      <motion.path
        animate={controls}
        d="M5 2v2"
        transition={{
          duration: DURATION,
          delay: CALCULATE_DELAY(2),
          opacity: { delay: CALCULATE_DELAY(2) },
        }}
        variants={{
          normal: {
            pathLength: 1,
            pathOffset: 0,
            opacity: 1,
            transition: { delay: 0 },
          },
          animate: {
            pathOffset: [1, 0],
            pathLength: [0, 1],
            opacity: [0, 1],
          },
        }}
      />
      <motion.path
        animate={controls}
        d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"
        transition={{
          duration: DURATION,
          delay: CALCULATE_DELAY(2),
          opacity: { delay: CALCULATE_DELAY(2) },
        }}
        variants={{
          normal: {
            pathLength: 1,
            pathOffset: 0,
            opacity: 1,
            transition: { delay: 0 },
          },
          animate: {
            pathLength: [0, 1],
            pathOffset: [1, 0],
            opacity: [0, 1],
          },
        }}
      />
      <motion.path
        animate={controls}
        d="M8 15a6 6 0 0 0 12 0v-3"
        transition={{
          duration: DURATION,
          delay: CALCULATE_DELAY(1),
          opacity: { delay: CALCULATE_DELAY(1) },
        }}
        variants={{
          normal: {
            pathLength: 1,
            pathOffset: 0,
            opacity: 1,
            transition: { delay: 0 },
          },
          animate: {
            pathOffset: [1, 0],
            pathLength: [0, 1],
            opacity: [0, 1],
          },
        }}
      />
      <motion.circle
        animate={controls}
        cx="20"
        cy="10"
        r="2"
        transition={{
          duration: DURATION,
          delay: CALCULATE_DELAY(0),
          opacity: { delay: CALCULATE_DELAY(0) },
        }}
        variants={{
          normal: { pathLength: 1, opacity: 1, transition: { delay: 0 } },
          animate: {
            pathLength: [0, 1],
            opacity: [0, 1],
          },
        }}
      />
    </svg>
  );
}
