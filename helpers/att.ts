import { Platform } from "react-native";
import {
  getTrackingPermissionsAsync,
  requestTrackingPermissionsAsync,
} from "expo-tracking-transparency";

import { setMetaAdvertiserTrackingEnabled } from "@/modules/meta-audience-network-bridge";
import { storage } from "@/services/storage-kv";

/** App Tracking Transparency states this app distinguishes. */
export type AttStatus = "granted" | "denied" | "undetermined" | "restricted" | "unavailable";

/**
 * Safety ceiling, in milliseconds, that the ATT request may delay the ads SDK.
 *
 * The system alert is user-paced: a generous 60 second ceiling gives the user
 * time to read and decide without racing the dialog, while preventing an
 * infinite hang if the OS never resolves the promise.
 */
export const ATT_TIMEOUT_MS = 60_000;

/** MMKV key recording that the iOS ATT pre-prompt has already been presented. */
const ATT_PREPROMPT_SHOWN_KEY = "angolino_att_preprompt_shown_v1";

/** Callback registered by the UI layer to display the ATT pre-prompt modal. */
export type AttPrePromptPresenter = () => Promise<void>;

let prePromptPresenter: AttPrePromptPresenter | null = null;

/**
 * Registers the UI presenter responsible for showing the iOS ATT pre-prompt
 * modal before the system tracking alert.
 *
 * @param presenter Async function that opens the modal and resolves when the
 *   user taps Continue.
 * @returns Cleanup function that unregisters the presenter.
 */
export function registerAttPrePromptPresenter(
  presenter: AttPrePromptPresenter
): () => void {
  prePromptPresenter = presenter;
  return () => {
    if (prePromptPresenter === presenter) {
      prePromptPresenter = null;
    }
  };
}

/**
 * Checks whether the iOS ATT pre-prompt modal has already been shown on this
 * install.
 *
 * @returns `true` if the pre-prompt was previously presented.
 */
export function hasShownAttPrePrompt(): boolean {
  try {
    return storage.getBoolean(ATT_PREPROMPT_SHOWN_KEY) === true;
  } catch {
    return false;
  }
}

/**
 * Persists that the iOS ATT pre-prompt modal was shown so it is never repeated.
 */
export function markAttPrePromptShown(): void {
  try {
    storage.set(ATT_PREPROMPT_SHOWN_KEY, true);
  } catch {
    /** Storage may be unavailable in tests or restricted environments. */
  }
}

/**
 * Clears the persisted ATT pre-prompt flag and registered presenter.
 * Only meant for unit tests.
 */
export function resetAttPrePromptState(): void {
  prePromptPresenter = null;
  try {
    storage.remove(ATT_PREPROMPT_SHOWN_KEY);
  } catch {
    /** Storage may be unavailable in tests. */
  }
}

/**
 * Propagates the resolved iOS ATT status to Meta Audience Network
 * (`+[FBAdSettings setAdvertiserTrackingEnabled:]`).
 *
 * Wrapped in `try/catch` so it can never fail on Android, web, or test
 * environments where the native module is absent.
 *
 * @param status Resolved ATT status.
 * @returns `true` when the native Meta SDK call reported success.
 */
export function syncMetaAdvertiserTracking(status: AttStatus): boolean {
  if (Platform.OS !== "ios") return false;
  try {
    return setMetaAdvertiserTrackingEnabled(status === "granted");
  } catch {
    return false;
  }
}

/**
 * Resolves the App Tracking Transparency permission, bounded by {@link ATT_TIMEOUT_MS},
 * and immediately forwards the outcome to Meta Audience Network on iOS.
 *
 * On iOS, when the current status is `"undetermined"` and the pre-prompt has
 * not been shown yet, displays the registered pre-prompt modal before invoking
 * the native ATT alert.
 *
 * @param options Optional ceiling override for the wait.
 * @returns The resolved ATT status.
 */
export async function ensureTrackingPermission({
  timeoutMs = ATT_TIMEOUT_MS,
}: { timeoutMs?: number } = {}): Promise<AttStatus> {
  if (Platform.OS !== "ios") return "unavailable";

  try {
    const current = await getTrackingPermissionsAsync();
    if (current.status !== "undetermined") {
      const resolved: AttStatus = current.granted ? "granted" : current.status;
      syncMetaAdvertiserTracking(resolved);
      return resolved;
    }

    if (prePromptPresenter && !hasShownAttPrePrompt()) {
      markAttPrePromptShown();
      try {
        await prePromptPresenter();
      } catch {
        /** Pre-prompt UI failure must never block the native ATT prompt. */
      }
    }

    const requested = requestTrackingPermissionsAsync().catch(() => null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ceiling = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });

    let answer: Awaited<typeof requested>;
    try {
      answer = await Promise.race([requested, ceiling]);
    } finally {
      if (timer) clearTimeout(timer);
    }

    const resolved: AttStatus = !answer
      ? "undetermined"
      : answer.granted
        ? "granted"
        : answer.status;

    syncMetaAdvertiserTracking(resolved);
    return resolved;
  } catch {
    return "unavailable";
  }
}
