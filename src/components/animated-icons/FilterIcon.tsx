import type { Transition } from 'motion/react';
import { motion, useAnimation, useReducedMotion } from 'motion/react';
import { forwardRef, useImperativeHandle } from 'react';
import type { AnimatedIconHandle } from './BellIcon';

// Adapted from lucide-animated (pqoqubbw/icons, MIT): sliders-horizontal.tsx
/** Also jumps straight to moved or resting, without playing: for an icon that appears mid-search. */
export interface FilterIconHandle extends AnimatedIconHandle {
  snap: (moved: boolean) => void;
}

const DEFAULT_TRANSITION: Transition = { type: 'spring', stiffness: 100, damping: 12, mass: 0.4 };

/**
 * The grid's Filters icon: sliders whose knobs slide when told to (the grid search is focused)
 * and slide back when stopped (search left). A button's leading icon.
 */
export const FilterIcon = forwardRef<FilterIconHandle, { className?: string }>(({ className }, ref) => {
  const controls = useAnimation();
  const reduced = useReducedMotion();

  useImperativeHandle(ref, () => ({
    startAnimation: () => void (reduced || controls.start('animate')),
    stopAnimation: () => void controls.start('normal'),
    snap: (moved) => controls.set(moved && !reduced ? 'animate' : 'normal'),
  }), [controls, reduced]);

  return (
    <svg
      aria-hidden="true"
      data-icon="leading"
      className={className}
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="2"
    viewBox="0 0 24 24"
          >
    <motion.line
      animate={controls}
      initial={false}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x2: 14,
        },
        animate: {
          x2: 10,
        },
      }}
      x1="21"
      x2="14"
      y1="4"
      y2="4"
    />
    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 10,
        },
        animate: {
          x1: 5,
        },
      }}
      x1="10"
      x2="3"
      y1="4"
      y2="4"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x2: 12,
        },
        animate: {
          x2: 18,
        },
      }}
      x1="21"
      x2="12"
      y1="12"
      y2="12"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 8,
        },
        animate: {
          x1: 13,
        },
      }}
      x1="8"
      x2="3"
      y1="12"
      y2="12"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x2: 12,
        },
        animate: {
          x2: 4,
        },
      }}
      x1="3"
      x2="12"
      y1="20"
      y2="20"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 16,
        },
        animate: {
          x1: 8,
        },
      }}
      x1="16"
      x2="21"
      y1="20"
      y2="20"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 14,
          x2: 14,
        },
        animate: {
          x1: 9,
          x2: 9,
        },
      }}
      x1="14"
      x2="14"
      y1="2"
      y2="6"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 8,
          x2: 8,
        },
        animate: {
          x1: 14,
          x2: 14,
        },
      }}
      x1="8"
      x2="8"
      y1="10"
      y2="14"
    />

    <motion.line
      animate={controls}
      transition={DEFAULT_TRANSITION}
      variants={{
        normal: {
          x1: 16,
          x2: 16,
        },
        animate: {
          x1: 8,
          x2: 8,
        },
      }}
      x1="16"
      x2="16"
      y1="18"
      y2="22"
    />
          </svg>
  );
});
FilterIcon.displayName = 'FilterIcon';
