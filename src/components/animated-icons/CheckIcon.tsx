import type { Variants } from 'motion/react';
import { motion, useAnimation, useReducedMotion } from 'motion/react';
import { forwardRef, useImperativeHandle } from 'react';
import type { AnimatedIconHandle } from './BellIcon';

/** Adapted from lucide-animated (pqoqubbw/icons, MIT). */
const VARIANTS: Variants = {
  normal: { opacity: 1, pathLength: 1, scale: 1, transition: { duration: 0.3, opacity: { duration: 0.1 } } },
  animate: { opacity: [0, 1], pathLength: [0, 1], scale: [0.5, 1], transition: { duration: 0.4, opacity: { duration: 0.1 } } },
};

/** The Lucide check, which draws itself in when told to (on hover, after a save). */
export const CheckIcon = forwardRef<AnimatedIconHandle, { className?: string }>(({ className }, ref) => {
  const controls = useAnimation();
  const reduced = useReducedMotion();

  useImperativeHandle(ref, () => ({
    startAnimation: () => void (reduced || controls.start('animate')),
    stopAnimation: () => void controls.start('normal'),
  }), [controls, reduced]);

  return (
    <svg aria-hidden="true" data-icon="leading" className={className} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
      <motion.path d="M4 12 9 17L20 6" initial="normal" animate={controls} variants={VARIANTS} />
    </svg>
  );
});
CheckIcon.displayName = 'CheckIcon';
