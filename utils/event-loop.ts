/**
 * How long to wait for an idle slot before running the work anyway.
 */
const IDLE_DEADLINE_MS = 2000;

/** The runtime's idle scheduler, when it has one. */
type IdleScheduler = (callback: () => void, options?: { timeout: number }) => number;

/**
 * Resolves when the JS thread reports idle time.
 *
 * Replaces `InteractionManager.runAfterInteractions`, which React Native 0.88
 * removed. Falls back to the next macrotask when the runtime has no idle
 * scheduler (for example, in Jest).
 *
 * @returns A promise that resolves on the next idle slot.
 */
export const afterInteractions = (): Promise<void> =>
  new Promise((resolve) => {
    const scheduleIdle = (globalThis as { requestIdleCallback?: IdleScheduler })
      .requestIdleCallback;

    if (typeof scheduleIdle === "function") {
      scheduleIdle(() => resolve(), { timeout: IDLE_DEADLINE_MS });
      return;
    }

    setTimeout(resolve, 0);
  });

/**
 * Resolves after `delayMs` milliseconds.
 *
 * @param delayMs Delay duration in milliseconds.
 * @returns A promise that resolves once the timeout elapses.
 */
export const afterDelay = (delayMs: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
