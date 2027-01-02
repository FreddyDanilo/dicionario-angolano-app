/**
 * Unified ad telemetry taxonomy and Google Mobile Ads SDK error classifier.
 *
 * Keeps GA4 event parameters strictly bounded, PII-free, and consistent across
 * Interstitial, Rewarded, Rewarded Interstitial, Native, Banner, and App Open
 * formats.
 */

/** Canonical ad formats tracked across Dicionário Angolano telemetry. */
export type AdTelemetryFormat =
  | "interstitial"
  | "rewarded"
  | "rewarded_interstitial"
  | "native"
  | "banner";

/** Cascade floor tier reported in ILRD and load telemetry. */
export type AdFloorTier = "high_floor" | "all_prices" | "fallback";

/** Canonical ad placement surfaces tracked across Dicionário Angolano screens. */
export type AdTelemetrySurface =
  | "ad_free_1h"
  | "quiz_hint"
  | "word_navigation"
  | "exercises_completion"
  | "search_interstitial"
  | "banner_home"
  | "banner_word"
  | "banner_word_detail"
  | "banner_exercises"
  | "banner_search"
  | "banner_favorites"
  | "banner_history"
  | "native_word_list"
  | "native_word_detail"
  | "unknown";

/** Bounded canonical reasons explaining why an ad failed to load or show. */
export type AdFailureReason =
  | "no_fill"
  | "mediation_no_fill"
  | "network_error"
  | "timeout"
  | "internal_error"
  | "invalid_request"
  | "app_id_missing"
  | "show_exception"
  | "open_verify_timeout"
  | "unknown";

/** Bounded canonical reasons explaining why an ad gate blocked a request or show. */
export type AdGateReason =
  | "offline"
  | "adblock"
  | "sdk_not_ready"
  | "consent_pending"
  | "cooldown"
  | "no_fill_cooldown"
  | "session_cap"
  | "ad_free_active"
  | "not_preloaded"
  | "expired"
  | "background"
  | "background_too_short"
  | "first_launch"
  | "unconfigured";

/** Canonical network connection types reported with ad telemetry. */
export type AdConnectionType = "wifi" | "cellular" | "vpn" | "none" | "unknown";

/** Normalized error classification output safe for GA4 parameters. */
export interface ClassifiedAdError {
  /** Bounded canonical failure category. */
  reason: AdFailureReason;
  /** Sanitized, PII-free error code (<= 40 characters). */
  errorCode: string;
}

/** Minimal `expo-network` state shape accepted by {@link mapNetworkStateToConnectionType}. */
export interface NetworkStateLike {
  /** Network interface type (e.g. `"WIFI"`, `"CELLULAR"`, `"VPN"`, `"NONE"`). */
  type?: string | null;
  /** Whether the device reports an active network connection. */
  isConnected?: boolean | null;
  /** Whether the OS reports internet reachability. */
  isInternetReachable?: boolean | null;
}

const MAX_ERROR_CODE_LEN = 40;

function sanitizeErrorCode(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return `code_${Math.trunc(raw)}`;
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const cleaned = raw
      .trim()
      .toLowerCase()
      .replace(/^googlemobileads\//, "")
      .replace(/[^a-z0-9_.-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (cleaned.length > 0) {
      return cleaned.slice(0, MAX_ERROR_CODE_LEN);
    }
  }
  return "unknown";
}

/**
 * Maps any GMA SDK error payload or v17 hook status into a bounded canonical
 * failure reason and sanitized `errorCode` safe for GA4 (zero PII, <= 40 chars).
 *
 * @param error Raw error value thrown or returned by the AdMob SDK.
 * @param status Optional hook status string (e.g. `"no-fill"`).
 * @returns Normalized failure reason and sanitized error code.
 */
export function classifyAdError(
  error: unknown,
  status?: string
): ClassifiedAdError {
  if (status === "no-fill") {
    return { reason: "no_fill", errorCode: "no_fill" };
  }

  if (!error) {
    return { reason: "unknown", errorCode: "unknown" };
  }

  const errObj = error as {
    code?: unknown;
    reason?: unknown;
    message?: unknown;
  };
  const rawCode = errObj.code ?? errObj.reason;
  const errorCode = sanitizeErrorCode(rawCode);
  const message =
    typeof errObj.message === "string"
      ? errObj.message
      : typeof error === "string"
        ? error
        : "";

  if (
    rawCode === 9 ||
    rawCode === "googleMobileAds/mediation-no-fill" ||
    rawCode === "mediation-no-fill" ||
    /mediation[\s_-]*no[\s_-]*fill/i.test(message)
  ) {
    return {
      reason: "mediation_no_fill",
      errorCode: errorCode === "unknown" ? "mediation_no_fill" : errorCode,
    };
  }

  if (
    rawCode === 3 ||
    rawCode === "googleMobileAds/no-fill" ||
    rawCode === "no-fill" ||
    /no[\s_-]*fill|no ad config/i.test(message)
  ) {
    return {
      reason: "no_fill",
      errorCode: errorCode === "unknown" ? "no_fill" : errorCode,
    };
  }

  if (
    rawCode === 2 ||
    rawCode === "googleMobileAds/network-error" ||
    rawCode === "network-error" ||
    /network[\s_-]*error|offline|timed?\s*out|unable to resolve host/i.test(
      message
    )
  ) {
    return {
      reason: "network_error",
      errorCode: errorCode === "unknown" ? "network_error" : errorCode,
    };
  }

  if (
    rawCode === 0 ||
    rawCode === "googleMobileAds/internal-error" ||
    rawCode === "internal-error" ||
    /internal[\s_-]*error/i.test(message)
  ) {
    return {
      reason: "internal_error",
      errorCode: errorCode === "unknown" ? "internal_error" : errorCode,
    };
  }

  if (
    rawCode === 1 ||
    rawCode === "googleMobileAds/invalid-request" ||
    rawCode === "invalid-request" ||
    /invalid[\s_-]*request/i.test(message)
  ) {
    return {
      reason: "invalid_request",
      errorCode: errorCode === "unknown" ? "invalid_request" : errorCode,
    };
  }

  if (
    rawCode === 8 ||
    rawCode === "googleMobileAds/app-id-missing" ||
    /app[\s_-]*id[\s_-]*missing/i.test(message)
  ) {
    return {
      reason: "app_id_missing",
      errorCode: errorCode === "unknown" ? "app_id_missing" : errorCode,
    };
  }

  return { reason: "unknown", errorCode };
}

/**
 * Clamps and rounds latency or age durations (ms) to a clean non-negative
 * integer suitable for GA4 custom metrics.
 *
 * @param ms Duration in milliseconds.
 * @returns Non-negative integer clamped to 1 hour (3,600,000 ms).
 */
export function bucketLatencyMs(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(Math.round(ms), 3_600_000);
}

/**
 * Maps an `expo-network` state payload into a bounded canonical
 * {@link AdConnectionType}.
 *
 * @param state Native network state snapshot.
 * @returns Canonical connection type string.
 */
export function mapNetworkStateToConnectionType(
  state: NetworkStateLike | null | undefined
): AdConnectionType {
  if (!state) return "unknown";
  if (state.isConnected === false || state.isInternetReachable === false) {
    return "none";
  }

  const normalizedType =
    typeof state.type === "string" ? state.type.trim().toUpperCase() : "";

  switch (normalizedType) {
    case "WIFI":
      return "wifi";
    case "CELLULAR":
      return "cellular";
    case "VPN":
      return "vpn";
    case "NONE":
      return "none";
    default:
      return "unknown";
  }
}

/**
 * Maps a Banner screen name to its canonical `banner_${screen}` surface.
 *
 * @param screen Logical screen identifier.
 * @returns Canonical banner surface string (<= 40 characters).
 */
export function resolveBannerSurface(screen: string): string {
  const cleaned = screen
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return "banner_home";
  return cleaned.startsWith("banner_")
    ? cleaned.slice(0, 40)
    : `banner_${cleaned}`.slice(0, 40);
}

/**
 * Maps a Native ad screen or slot identifier to its canonical
 * {@link AdTelemetrySurface}.
 *
 * @param slotOrScreen Logical screen or slot name.
 * @returns Canonical native ad surface.
 */
export function resolveNativeSurface(slotOrScreen: string): AdTelemetrySurface {
  const lower = slotOrScreen.trim().toLowerCase();
  if (
    lower === "word_detail" ||
    lower === "word" ||
    lower.includes("native_word_detail")
  ) {
    return "native_word_detail";
  }
  if (
    lower === "home" ||
    lower === "search" ||
    lower === "word_list" ||
    lower === "words" ||
    lower.includes("words-list") ||
    lower.includes("native_word_list")
  ) {
    return "native_word_list";
  }
  return "unknown";
}

/** Minimal paid-event shape accepted by {@link toValueMicros} and {@link extractAdSourceName}. */
export interface PaidEventLike {
  /** Revenue value in currency units (e.g. USD). */
  value?: number | null;
  /** Exact micros as a decimal string when supplied by the SDK. */
  valueMicros?: string | null;
  /** Compact response info snapshot containing loaded adapter metadata. */
  responseInfo?: {
    responseId?: string | null;
    loadedAdapterResponse?: {
      adSourceName?: string | null;
    } | null;
  } | null;
}

/**
 * Converts an AdMob paid event into an integer micro-currency value
 * (`1_000_000` micros = 1 currency unit), preferring `valueMicros` when present.
 *
 * @param paid Paid event payload from the GMA SDK.
 * @returns Non-negative integer micros.
 */
export function toValueMicros(paid: PaidEventLike): number {
  if (typeof paid.valueMicros === "string" && paid.valueMicros.trim().length > 0) {
    const parsed = Number.parseInt(paid.valueMicros, 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  if (typeof paid.value === "number" && Number.isFinite(paid.value) && paid.value > 0) {
    return Math.round(paid.value * 1_000_000);
  }
  return 0;
}

/**
 * Extracts a sanitized mediation ad source name (e.g. `"AdMob"`, `"Meta Audience Network"`)
 * from an AdMob `responseInfo` payload.
 *
 * @param responseInfo Optional response info from a paid event or loaded ad.
 * @returns Sanitized ad source name or `"unknown"`.
 */
export function extractAdSourceName(
  responseInfo: PaidEventLike["responseInfo"] | undefined
): string {
  const raw = responseInfo?.loadedAdapterResponse?.adSourceName;
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim().slice(0, 40);
  }
  return "unknown";
}
