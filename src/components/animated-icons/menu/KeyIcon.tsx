// Adapted from lucide-animated (pqoqubbw/icons, MIT): key.tsx
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';



/** Plays once when the row it sits in is pressed. */
export function KeyIcon({ className }: { className?: string }) {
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
      style={{ originX: 0.3, originY: 0.7 }}
      variants={{
        normal: {
          rotate: 0,
          transition: {
            type: "spring",
            stiffness: 120,
            damping: 14,
            duration: 0.8,
          },
        },
        animate: {
          rotate: [-3, -33, -25, -28],
          transition: {
            duration: 0.6,
            times: [0, 0.6, 0.8, 1],
            ease: "easeInOut",
          },
        },
      }}
      viewBox="0 0 24 24"
    >
      <path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4" />
      <path d="m21 2-9.6 9.6" />
      <circle cx="7.5" cy="15.5" r="5.5" />
    </motion.svg>
  );
}
