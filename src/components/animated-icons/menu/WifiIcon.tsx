// Adapted from lucide-animated (pqoqubbw/icons, MIT): wifi.tsx
import { motion, useAnimation } from 'motion/react';
import { useRef } from 'react';
import { useRowPlay } from '../useRowPlay';

const WIFI_LEVELS = [
  { d: "M12 20h.01", initialOpacity: 1, delay: 0 },
  { d: "M8.5 16.429a5 5 0 0 1 7 0", initialOpacity: 1, delay: 0.1 },
  { d: "M5 12.859a10 10 0 0 1 14 0", initialOpacity: 1, delay: 0.2 },
  { d: "M2 8.82a15 15 0 0 1 20 0", initialOpacity: 1, delay: 0.3 },
];

/** Plays once when the row it sits in is pressed. */
export function WifiIcon({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const controls = useAnimation();
  useRowPlay(svg, async () => {
          await controls.start("fadeOut");
          controls.start("fadeIn");
        }, () => controls.start("fadeIn"));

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
      {WIFI_LEVELS.map((level, index) => (
        <motion.path
          animate={controls}
          d={level.d}
          initial={{ opacity: level.initialOpacity }}
          key={index}
          variants={{
            fadeOut: {
              opacity: index === 0 ? 1 : 0,
              transition: { duration: 0.2 },
            },
            fadeIn: {
              opacity: 1,
              transition: {
                type: "spring",
                stiffness: 300,
                damping: 20,
                delay: level.delay,
              },
            },
          }}
        />
      ))}
    </svg>
  );
}
