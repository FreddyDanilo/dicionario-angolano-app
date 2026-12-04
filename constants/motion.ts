import { Easing } from "react-native-reanimated";

/**
 * Shared motion tokens for buttons, sheets, and micro-interactions.
 *
 * Keeping durations, spring physics, and easing curves in one place ensures
 * every control moves with the same physical weight instead of mixing ad-hoc
 * timeouts and arbitrary curves.
 */
export const MOTION = {
  duration: {
    fast: 120,
    base: 180,
    slow: 240,
  },
  spring: {
    /** Pill resize and sibling reflow without overshoot jitter. */
    layout: { damping: 20, stiffness: 260, mass: 0.8 },
    /** Crisp tactile press-in / release bounce. */
    press: { damping: 16, stiffness: 320, mass: 0.6 },
    /** Subtle pop for checkmarks and badges. */
    pop: { damping: 14, stiffness: 280, mass: 0.7 },
  },
  easeOut: typeof Easing?.bezier === "function" ? Easing.bezier(0.2, 0.8, 0.2, 1) : (t: number) => t,
  easeInOut: typeof Easing?.bezier === "function" ? Easing.bezier(0.4, 0, 0.2, 1) : (t: number) => t,
} as const;
