// Adapted from lucide-animated (pqoqubbw/icons, MIT): credit-card.tsx
import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { cx } from '@/utils/cx';
import { useRowPlay } from '../useRowPlay';

const CARD_VARIANTS: Variants = {
  normal: {
    x: 0,
    transition: {
      type: "spring",
      stiffness: 280,
      damping: 18,
    },
  },
  animate: {
    x: [0, -4, 1.5, 0],
    transition: {
      duration: 0.7,
      times: [0, 0.4, 0.75, 1],
      ease: "easeInOut",
    },
  },
};

/** Plays once when the row it sits in is pressed. */
export function CreditCardIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const controls = useAnimation();
  useRowPlay(svg, () => controls.start("animate"), () => controls.start("normal"));

  return (
    <svg
      ref={svg}
      aria-hidden="true"
      className={cx('overflow-visible', className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <motion.g
        animate={controls}
        initial="normal"
        variants={CARD_VARIANTS}
      >
        <rect height="14" rx="2" width="20" x="2" y="5" />
        <line x1="2" x2="22" y1="10" y2="10" />
      </motion.g>
    </svg>
  );
}
