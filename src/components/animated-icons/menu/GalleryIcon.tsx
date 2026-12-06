// Adapted from lucide-animated (pqoqubbw/icons, MIT): gallery-thumbnails.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const PATH_VARIANTS: Variants = {
  normal: { opacity: 1 },
  animate: (i: number) => ({
    opacity: [0, 1],
    transition: { delay: i * 0.15, duration: 0.2 },
  }),
};

/** Plays once when the row it sits in is pressed. */
export function GalleryIcon({ className }: { className?: string }) {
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
    <rect height="14" rx="2" width="18" x="3" y="3" />
    {["M4 21h1", "M9 21h1", "M14 21h1", "M19 21h1"].map((d, index) => (
      <motion.path
        animate={controls}
        custom={index + 1}
        d={d}
        key={d}
        variants={PATH_VARIANTS}
      />
    ))}
          </svg>
  );
}
