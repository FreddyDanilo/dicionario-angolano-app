import { Platform } from "react-native";
import {
  getTrackingPermissionsAsync,
  requestTrackingPermissionsAsync,
} from "expo-tracking-transparency";

/** App Tracking Transparency states this app distinguishes. */
export type AttStatus = "granted" | "denied" | "undetermined" | "restricted" | "unavailable";

/**
 * Ceiling, in milliseconds, that the ATT request may delay the ads SDK.
 *
 * The prompt is user paced: an unbounded wait would hold the SDK — and the first ad of the
 * session — for as long as the alert stays up, which is the one way this prompt could cost
 * impressions.
 */
export const ATT_TIMEOUT_MS = 1500;

/**
 * Resolves the App Tracking Transparency permission, bounded by {@link ATT_TIMEOUT_MS}.
 *
 * It is safe to call on every launch: once the status is determined the system answers
 * immediately without showing the alert again.
 *
 * Nothing here can reduce fill rate or impressions. A missing, slow, failing, or denied
 * answer leaves the Google Mobile Ads SDK with the zeroed IDFA it already gets today, and
 * it never flips ads to non-personalised: personalisation keeps being driven by the UMP
 * (GDPR) answer alone, so every consent cohort keeps the same request options as before.
 *
 * @param options - Optional ceiling override for the wait.
 * @returns The resolved ATT status.
 */
export async function ensureTrackingPermission({
  timeoutMs = ATT_TIMEOUT_MS,
}: { timeoutMs?: number } = {}): Promise<AttStatus> {
  if (Platform.OS !== "ios") return "unavailable";

  try {
    const current = await getTrackingPermissionsAsync();
    if (current.status !== "undetermined") {
      return current.granted ? "granted" : current.status;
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

    if (!answer) return "undetermined";
    return answer.granted ? "granted" : answer.status;
  } catch {
    return "unavailable";
  }
}
