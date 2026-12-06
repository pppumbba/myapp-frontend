// Adapted from lucide-animated (pqoqubbw/icons, MIT): bot.tsx
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';



/** Plays once when the row it sits in is pressed. */
export function BotIcon({ className }: { className?: string }) {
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
      <path d="M12 8V4H8" />
      <rect height="12" rx="2" width="16" x="4" y="8" />
      <path d="M2 14h2" />
      <path d="M20 14h2" />

      <motion.line
        animate={controls}
        initial="normal"
        variants={{
          normal: { y1: 13, y2: 15 },
          animate: {
            y1: [13, 14, 13],
            y2: [15, 14, 15],
            transition: {
              duration: 0.5,
              ease: "easeInOut",
              delay: 0.2,
            },
          },
        }}
        x1={15}
        x2={15}
      />

      <motion.line
        animate={controls}
        initial="normal"
        variants={{
          normal: { y1: 13, y2: 15 },
          animate: {
            y1: [13, 14, 13],
            y2: [15, 14, 15],
            transition: {
              duration: 0.5,
              ease: "easeInOut",
              delay: 0.2,
            },
          },
        }}
        x1={9}
        x2={9}
      />
    </svg>
  );
}
