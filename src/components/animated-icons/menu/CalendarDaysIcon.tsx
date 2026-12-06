// Adapted from lucide-animated (pqoqubbw/icons, MIT): calendar-days.tsx
import type { Variants } from 'motion/react';
import { AnimatePresence, motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const DOTS = [
  { cx: 8, cy: 14 },
  { cx: 12, cy: 14 },
  { cx: 16, cy: 14 },
  { cx: 8, cy: 18 },
  { cx: 12, cy: 18 },
  { cx: 16, cy: 18 },
];

const VARIANTS: Variants = {
  normal: {
    opacity: 1,
    transition: {
      duration: 0.2,
    },
  },
  animate: (i: number) => ({
    opacity: [1, 0.3, 1],
    transition: {
      delay: i * 0.1,
      duration: 0.4,
      times: [0, 0.5, 1],
    },
  }),
};

/** Plays once when the row it sits in is clicked. */
export function CalendarDaysIcon({ className }: { className?: string }) {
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
    <path d="M8 2v4" />
    <path d="M16 2v4" />
    <rect height="18" rx="2" width="18" x="3" y="4" />
    <path d="M3 10h18" />
    <AnimatePresence>
      {DOTS.map((dot, index) => (
        <motion.circle
          animate={controls}
          custom={index}
          cx={dot.cx}
          cy={dot.cy}
          fill="currentColor"
          initial="normal"
          key={`${dot.cx}-${dot.cy}`}
          r="1"
          stroke="none"
          variants={VARIANTS}
        />
      ))}
    </AnimatePresence>
          </svg>
  );
}
