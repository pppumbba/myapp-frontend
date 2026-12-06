// Adapted from lucide-animated (pqoqubbw/icons, MIT): languages.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const PATH_VARIANTS: Variants = {
  normal: { opacity: 1, pathLength: 1, pathOffset: 0 },
  animate: (custom: number) => ({
    opacity: [0, 1],
    pathLength: [0, 1],
    pathOffset: [1, 0],
    transition: {
      opacity: { duration: 0.01, delay: custom * 0.1 },
      pathLength: {
        type: "spring",
        duration: 0.5,
        bounce: 0,
        delay: custom * 0.1,
      },
    },
  }),
};

const SVG_VARIANTS: Variants = {
  normal: { opacity: 1 },
  animate: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1,
      delayChildren: 0.2,
    },
  },
};

/** Plays once when the row it sits in is pressed. */
export function LanguagesIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const svgControls = useAnimation();
  const pathControls = useAnimation();
  useRowPlay(svg, () => {
          svgControls.start("animate");
          pathControls.start("animate");
        }, () => {
          svgControls.start("normal");
          pathControls.start("normal");
        });

  return (
    <motion.svg
      ref={svg}
      aria-hidden="true"
      className={className}
      animate={svgControls}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      variants={SVG_VARIANTS}
      viewBox="0 0 24 24"
    >
      <motion.path
        animate={pathControls}
        custom={3}
        d="m5 8 6 6"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={pathControls}
        custom={2}
        d="m4 14 6-6 3-3"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={pathControls}
        custom={1}
        d="M2 5h12"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={pathControls}
        custom={0}
        d="M7 2h1"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={pathControls}
        custom={3}
        d="m22 22-5-10-5 10"
        variants={PATH_VARIANTS}
      />
      <motion.path
        animate={pathControls}
        custom={3}
        d="M14 18h6"
        variants={PATH_VARIANTS}
      />
    </motion.svg>
  );
}
