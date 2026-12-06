// Adapted from lucide-animated (pqoqubbw/icons, MIT): chart-column-increasing.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const LINE_VARIANTS: Variants = {
  visible: { pathLength: 1, opacity: 1 },
  hidden: { pathLength: 0, opacity: 0 },
};

/** Plays once when the row it sits in is clicked. */
export function ChartColumnIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const controls = useAnimation();
  useRowPlay(svg, async () => {
        await controls.start((i) => ({
          pathLength: 0,
          opacity: 0,
          transition: { delay: i * 0.1, duration: 0.3 },
        }));
        await controls.start((i) => ({
          pathLength: 1,
          opacity: 1,
          transition: { delay: i * 0.1, duration: 0.3 },
        }));
      }, () => controls.start("visible"));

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
      custom={1}
      d="M13 17V9"
      initial="visible"
      variants={LINE_VARIANTS}
    />
    <motion.path
      animate={controls}
      custom={2}
      d="M18 17V5"
      initial="visible"
      variants={LINE_VARIANTS}
    />
    <path d="M3 3v16a2 2 0 0 0 2 2h16" />
    <motion.path
      animate={controls}
      custom={0}
      d="M8 17v-3"
      initial="visible"
      variants={LINE_VARIANTS}
    />
          </svg>
  );
}
