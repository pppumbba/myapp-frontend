import { useEffect, useRef } from 'react';
import type { PressEvent } from 'react-aria-components';
import { Button, type ButtonProps } from '@/components/base/buttons/button';
import { onWrite } from '@/lib/api';
import { CheckIcon } from './animated-icons/CheckIcon';
import type { AnimatedIconHandle } from './animated-icons/BellIcon';

/** How long after a press a write still counts as this button's save. */
const ARMED_MS = 15_000;

/**
 * A Button with the moving check (lucide-animated): it draws in on hover, and again when the
 * save this button started works. Pressing arms it; the next write that ends ok plays the check,
 * one that fails disarms it. So no save function needs to know about it. The check hides while
 * the spinner shows.
 */
export function SaveButton({ onPress, onHoverStart, isLoading, ...props }: Omit<ButtonProps, 'iconLeading'>) {
  const check = useRef<AnimatedIconHandle>(null);
  const armedUntil = useRef(0);

  useEffect(
    () =>
      onWrite((ok) => {
        if (Date.now() > armedUntil.current) return;
        armedUntil.current = 0;
        if (ok) check.current?.startAnimation();
      }),
    [],
  );

  return (
    <Button
      {...props}
      isLoading={isLoading}
      iconLeading={<CheckIcon ref={check} className={isLoading ? 'hidden' : undefined} />}
      onHoverStart={(e) => {
        check.current?.startAnimation();
        onHoverStart?.(e);
      }}
      onPress={(e: PressEvent) => {
        armedUntil.current = Date.now() + ARMED_MS;
        onPress?.(e);
      }}
    />
  );
}
