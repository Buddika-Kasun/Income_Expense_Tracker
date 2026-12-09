import type { TargetAndTransition, Transition } from "motion/react";

export const FINPULSE_EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Heartbeat-like pulse on the FinPulse logo with a long 6-second rest interval.
 */
export const LOGO_PULSE_ANIMATE: TargetAndTransition = {
  scale: [1, 1.13, 0.96, 1.07, 1],
  opacity: [1, 1, 0.92, 1, 1],
};

export const LOGO_PULSE_TRANSITION: Transition = {
  duration: 1.35,
  times: [0, 0.24, 0.48, 0.72, 1],
  ease: "easeInOut",
  repeat: Infinity,
  repeatDelay: 6,
};

export const SPRING_PILL: Transition = {
  type: "spring",
  stiffness: 440,
  damping: 34,
};

export const CARD_HOVER: TargetAndTransition = {
  y: -2,
  transition: { duration: 0.16, ease: FINPULSE_EASE },
};
