// Adapted from lucide-animated (pqoqubbw/icons, MIT): compass.tsx
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';



/** Plays once when the row it sits in is pressed. */
export function CompassIcon({ className }: { className?: string }) {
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
      <circle cx="12" cy="12" r="10" />
      <motion.polygon
        animate={controls}
        points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"
        transition={{
          type: "spring",
          stiffness: 120,
          damping: 15,
        }}
        variants={{
          normal: {
            rotate: 0,
          },
          animate: {
            rotate: 360,
          },
        }}
      />
    </svg>
  );
}
