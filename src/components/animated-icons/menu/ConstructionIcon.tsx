// Adapted from lucide-animated (pqoqubbw/icons, MIT): construction.tsx
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';



/** Plays once when the row it sits in is pressed. */
export function ConstructionIcon({ className }: { className?: string }) {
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
    <defs>
      <motion.pattern
        animate={controls}
        height="14"
        id="stripes"
        initial="normal"
        patternUnits="userSpaceOnUse"
        variants={{
          normal: {
            x: 0,
          },
          animate: {
            x: [0, 6],
            transition: {
              duration: 1,
              ease: "linear",
              repeat: Number.POSITIVE_INFINITY,
              repeatType: "loop",
            },
          },
        }}
        width="6"
      >
        <path d="M-4 -2 L14 30" stroke="currentColor" strokeWidth="2" />
      </motion.pattern>
    </defs>
    <rect fill="url(#stripes)" height="8" rx="1" width="20" x="2" y="6" />
    <path d="M17 14v7" />
    <path d="M7 14v7" />
    <path d="M17 3v3" />
    <path d="M7 3v3" />
          </svg>
  );
}
