import { storage } from "@/services/storage-kv";

/** Storage key for the ad-free session expiration timestamp (epoch ms). */
const AD_FREE_UNTIL_KEY = "ad_free_until_v1";

/** Default duration of a rewarded ad-free session (60 minutes). */
export const AD_FREE_DURATION_MS = 60 * 60 * 1000;

/** Listener callback invoked whenever the ad-free expiration timestamp changes. */
export type AdFreeSessionListener = (adFreeUntil: number) => void;

const listeners = new Set<AdFreeSessionListener>();

const notifyListeners = (until: number): void => {
  listeners.forEach((listener) => {
    try {
      listener(until);
    } catch {
      // Ignore individual subscriber errors to keep other listeners running.
    }
  });
};

/**
 * Reads the persisted expiration timestamp (epoch ms) for the ad-free session.
 *
 * @returns Epoch timestamp in milliseconds, or `0` when no session is stored.
 */
export function getAdFreeUntil(): number {
  try {
    const value = storage.getNumber(AD_FREE_UNTIL_KEY);
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
    return 0;
  } catch {
    return 0;
  }
}

/**
 * Returns whether an ad-free session is currently active.
 *
 * @param now Reference epoch timestamp in milliseconds. Defaults to `Date.now()`.
 * @returns `true` while the ad-free window has not expired.
 */
export function isAdFreeActive(now: number = Date.now()): boolean {
  return getAdFreeUntil() > now;
}

/**
 * Returns the remaining milliseconds of the current ad-free session.
 *
 * @param now Reference epoch timestamp in milliseconds. Defaults to `Date.now()`.
 * @returns Non-negative remaining milliseconds (`0` when inactive or expired).
 */
export function getAdFreeRemainingMs(now: number = Date.now()): number {
  return Math.max(0, getAdFreeUntil() - now);
}

/**
 * Grants an ad-free session starting from `now` and notifies all subscribers.
 *
 * @param durationMs Session duration in milliseconds. Defaults to 60 minutes.
 * @param now Reference epoch timestamp in milliseconds. Defaults to `Date.now()`.
 * @returns The new expiration timestamp in milliseconds.
 */
export function grantAdFreeSession(
  durationMs: number = AD_FREE_DURATION_MS,
  now: number = Date.now()
): number {
  const safeDuration = Math.max(0, durationMs);
  const until = now + safeDuration;
  storage.set(AD_FREE_UNTIL_KEY, until);
  notifyListeners(until);
  return until;
}

/**
 * Clears any active ad-free session and notifies all subscribers.
 */
export function clearAdFreeSession(): void {
  storage.remove(AD_FREE_UNTIL_KEY);
  notifyListeners(0);
}

/**
 * Subscribes to changes in the ad-free session expiration timestamp.
 *
 * @param listener Callback invoked with the updated expiration timestamp (epoch ms).
 * @returns Unsubscribe function.
 */
export function subscribeAdFreeSession(
  listener: AdFreeSessionListener
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
