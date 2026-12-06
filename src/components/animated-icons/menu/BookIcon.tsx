// Adapted from lucide-animated (pqoqubbw/icons, MIT): book-text.tsx
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';



/** Plays once when the row it sits in is pressed. */
export function BookIcon({ className }: { className?: string }) {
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
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      variants={{
        animate: {
          scale: [1, 1.04, 1],
          rotate: [0, -8, 8, -8, 0],
          y: [0, -2, 0],
          transition: {
            duration: 0.6,
            ease: "easeInOut",
            times: [0, 0.2, 0.5, 0.8, 1],
          },
        },
        normal: {
          scale: 1,
          rotate: 0,
          y: 0,
        },
      }}
      viewBox="0 0 24 24"
    >
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
      <path d="M8 11h8" />
      <path d="M8 7h6" />
    </motion.svg>
  );
}
