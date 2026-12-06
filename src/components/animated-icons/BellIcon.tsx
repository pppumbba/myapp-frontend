import type { Variants } from 'motion/react';
import { motion, useAnimation, useReducedMotion } from 'motion/react';
import { forwardRef, useImperativeHandle } from 'react';

/** Adapted from lucide-animated (pqoqubbw/icons, MIT). */
export interface AnimatedIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

const VARIANTS: Variants = {
  normal: { rotate: 0 },
  animate: { rotate: [0, -12, 12, -10, 8, 0] },
};

/**
 * The Lucide bell, which swings when told to. The parent plays it (on click, on a new
 * notification) through the ref, so the whole row can be the click area, not just the icon.
 */
export const BellIcon = forwardRef<AnimatedIconHandle, { className?: string }>(({ className }, ref) => {
  const controls = useAnimation();
  const reduced = useReducedMotion();

  useImperativeHandle(ref, () => ({
    startAnimation: () => void (reduced || controls.start('animate')),
    stopAnimation: () => void controls.start('normal'),
  }), [controls, reduced]);

  return (
    <motion.svg
      aria-hidden="true"
      className={className}
      animate={controls}
      variants={VARIANTS}
      transition={{ duration: 0.6, ease: 'easeInOut' }}
      style={{ originY: 0.15 }}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </motion.svg>
  );
});
BellIcon.displayName = 'BellIcon';
