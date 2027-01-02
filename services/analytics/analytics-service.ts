import {
  getAnalytics,
  logEvent,
  logScreenView,
  setUserProperties,
  type Analytics,
  type CustomEventName,
} from "@react-native-firebase/analytics";

import type { AnalyticsEventMap, AnalyticsEventName } from "./events";
import { CrashlyticsService } from "../crashlytics";
import { Platform } from "react-native";
import {
  bucketLatencyMs,
  type AdConnectionType,
  type AdFailureReason,
  type AdFloorTier,
  type AdGateReason,
  type AdTelemetryFormat,
} from "@/utils/ad-error-classifier";

/** GA4 rejects parameter names longer than this. */
const MAX_PARAM_NAME_LENGTH = 40;

/** GA4 truncates string parameter values at this length. */
const MAX_PARAM_VALUE_LENGTH = 100;

/** GA4 accepts at most this many parameters per event. */
const MAX_PARAMS = 25;

/** Minimum interval (ms) between duplicate `ad_gate_blocked` events per key. */
const AD_GATE_THROTTLE_MS = 15_000;

/** A parameter value the analytics SDK understands. */
type AnalyticsParamValue = string | number | boolean;

/** Sanitized parameters accepted by the SDK. */
type AnalyticsParams = Record<string, AnalyticsParamValue>;

let collectionEnabled = false;
let cachedAnalytics: Analytics | null = null;
const adGateThrottleMap = new Map<string, number>();

/**
 * Returns the Analytics instance, creating it once per process.
 *
 * @returns The instance, or `null` when the native module is unavailable
 * (for example in tests without a mock).
 */
function analyticsInstance(): Analytics | null {
  if (cachedAnalytics) return cachedAnalytics;

  try {
    cachedAnalytics = getAnalytics();
    return cachedAnalytics;
  } catch (error) {
    if (__DEV__) console.warn("[analytics] getAnalytics failed:", error);
    return null;
  }
}

/**
 * Coerces parameters into what GA4 accepts.
 *
 * Drops `undefined`/`null`, truncates names and string values, keeps only the
 * first 25 parameters and ignores nested values.
 *
 * @param params Raw parameters.
 * @returns Parameters safe to send.
 */
function sanitize(params: AnalyticsParams | Record<string, unknown>): AnalyticsParams {
  const sanitized: AnalyticsParams = {};

  for (const [rawKey, value] of Object.entries(params)) {
    if (Object.keys(sanitized).length >= MAX_PARAMS) break;
    if (value === undefined || value === null) continue;

    const key = rawKey.slice(0, MAX_PARAM_NAME_LENGTH);

    if (typeof value === "string") {
      sanitized[key] = value.slice(0, MAX_PARAM_VALUE_LENGTH);
    } else if (typeof value === "number" || typeof value === "boolean") {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

/**
 * Sends an event when collection is enabled.
 *
 * @param name Event name from the catalog.
 * @param params Event parameters.
 */
function log<K extends AnalyticsEventName>(
  name: K,
  params: AnalyticsEventMap[K]
): void {
  const payload = sanitize(params);

  if (!collectionEnabled) return;

  const analytics = analyticsInstance();
  if (!analytics) return;

  try {
    logEvent(analytics, name as CustomEventName<string>, payload);
  } catch (error) {
    if (__DEV__) console.warn(`[analytics] failed to log ${name}:`, error);
  }
}

/**
 * Reports a screen view through the SDK's dedicated screen API.
 *
 * @param screenName Logical screen name.
 * @param screenClass Route path.
 */
function logScreen(screenName: string, screenClass: string): void {
  if (!collectionEnabled) return;

  const analytics = analyticsInstance();
  if (!analytics) return;

  try {
    void logScreenView(analytics, {
      screen_name: screenName.slice(0, MAX_PARAM_VALUE_LENGTH),
      screen_class: screenClass.slice(0, MAX_PARAM_VALUE_LENGTH),
    }).catch((error: unknown) => {
      if (__DEV__) console.warn("[analytics] logScreenView failed:", error);
    });
  } catch (error) {
    if (__DEV__) console.warn("[analytics] logScreenView failed:", error);
  }
}

/**
 * Sets user-scoped properties (maximum of 25 per project).
 *
 * @param properties Property values; `null` clears a property.
 */
function setProperties(properties: Record<string, string | null>): void {
  if (!collectionEnabled) return;

  const analytics = analyticsInstance();
  if (!analytics) return;

  try {
    void setUserProperties(analytics, properties).catch((error: unknown) => {
      if (__DEV__) console.warn("[analytics] setUserProperties failed:", error);
    });
  } catch (error) {
    if (__DEV__) console.warn("[analytics] setUserProperties failed:", error);
  }
}

/**
 * Reports a caught error as a non-fatal exception event.
 *
 * @param context Flow where the error happened (for example `app_initialization`).
 * @param error The caught value.
 * @param fatal Whether the app could not continue.
 */
function recordError(context: string, error: unknown, fatal = false): void {
  const description = error instanceof Error ? error.message : String(error);

  CrashlyticsService.recordNonFatal(error, context);

  log("app_exception", {
    description: description || "unknown error",
    fatal,
    context,
  });
}

/**
 * Firebase Analytics facade used by the whole app.
 *
 * Every method is a no-op until {@link AnalyticsService.setEnabled} is called
 * with `true`, which only `helpers/consent.ts` does after the UMP answer. The
 * service never throws: analytics must not break a user flow.
 */
export const AnalyticsService = {
  /**
   * Enables or disables collection at the app level.
   *
   * @param enabled `true` after consent was granted, `false` when denied or revoked.
   */
  setEnabled(enabled: boolean): void {
    collectionEnabled = enabled;
  },

  /**
   * Whether events are currently sent.
   *
   * @returns `true` when collection is enabled.
   */
  isEnabled(): boolean {
    return collectionEnabled;
  },

  /** Sends a typed event. */
  logEvent: log,

  /** Reports a screen view. */
  logScreen,

  /** Sets user-scoped properties. */
  setUserProperties: setProperties,

  /** Reports a caught error as `app_exception`. */
  recordError,

  /**
   * Logs when an ad request or display is blocked by a pre-request gate.
   * Throttled 15 seconds per `format|surface|gateReason` key.
   *
   * @param params Gate-blocked telemetry attributes.
   */
  logAdGateBlocked(params: {
    format: AdTelemetryFormat;
    surface: string;
    gateReason: AdGateReason;
    connectionType?: AdConnectionType;
    personalized?: boolean;
  }): void {
    const key = `${params.format}|${params.surface}|${params.gateReason}`;
    const now = Date.now();
    const last = adGateThrottleMap.get(key) ?? 0;
    if (now - last < AD_GATE_THROTTLE_MS) {
      return;
    }
    adGateThrottleMap.set(key, now);
    log("ad_gate_blocked", {
      ad_format: params.format,
      ad_surface: params.surface,
      gate_reason: params.gateReason,
      connection_type: params.connectionType ?? "unknown",
      ad_personalized: params.personalized ? "true" : "false",
    });
  },

  /**
   * Logs when an ad load request is dispatched to Google Mobile Ads.
   *
   * @param params Request telemetry attributes.
   */
  logAdRequest(params: {
    format: AdTelemetryFormat;
    surface: string;
    connectionType?: AdConnectionType;
    personalized?: boolean;
  }): void {
    log("ad_request", {
      ad_format: params.format,
      ad_surface: params.surface,
      connection_type: params.connectionType ?? "unknown",
      ad_personalized: params.personalized ? "true" : "false",
    });
  },

  /**
   * Logs when an ad creative finishes loading.
   *
   * @param params Load telemetry attributes.
   */
  logAdLoaded(params: {
    format: AdTelemetryFormat;
    surface: string;
    latencyMs: number;
    loadOrigin?: "fresh" | "pool";
    connectionType?: AdConnectionType;
  }): void {
    log("ad_loaded", {
      ad_format: params.format,
      ad_surface: params.surface,
      latency_ms: bucketLatencyMs(params.latencyMs),
      load_origin: params.loadOrigin ?? "fresh",
      connection_type: params.connectionType ?? "unknown",
    });
  },

  /**
   * Logs when an ad load attempt fails.
   *
   * @param params Failure telemetry attributes.
   */
  logAdLoadFailed(params: {
    format: AdTelemetryFormat;
    surface: string;
    failureReason: AdFailureReason;
    errorCode: string;
    latencyMs?: number;
    connectionType?: AdConnectionType;
    personalized?: boolean;
  }): void {
    log("ad_load_failed", {
      ad_format: params.format,
      ad_surface: params.surface,
      failure_reason: params.failureReason,
      error_code: params.errorCode,
      latency_ms: bucketLatencyMs(params.latencyMs ?? 0),
      connection_type: params.connectionType ?? "unknown",
      ad_personalized: params.personalized ? "true" : "false",
    });
  },

  /**
   * Logs when an ad creative is displayed to the user.
   *
   * @param params Display telemetry attributes.
   */
  logAdShown(params: {
    format: AdTelemetryFormat;
    surface: string;
    wasFallback?: boolean;
    adAgeMs?: number;
  }): void {
    log("ad_shown", {
      ad_format: params.format,
      ad_surface: params.surface,
      was_fallback: params.wasFallback ? "true" : "false",
      ad_age_ms: bucketLatencyMs(params.adAgeMs ?? 0),
    });
  },

  /**
   * Logs when displaying a loaded ad fails.
   *
   * @param params Show failure telemetry attributes.
   */
  logAdShowFailed(params: {
    format: AdTelemetryFormat;
    surface: string;
    failureReason: AdFailureReason;
  }): void {
    log("ad_show_failed", {
      ad_format: params.format,
      ad_surface: params.surface,
      failure_reason: params.failureReason,
    });
  },

  /**
   * Logs impression-level revenue under the non-reserved `paid_ad_impression`
   * event so AdMob <-> Firebase auto-linking never double-counts revenue.
   *
   * @param params Impression-level revenue telemetry attributes.
   */
  logPaidAdImpression(params: {
    valueMicros: number;
    currency: string;
    format: AdTelemetryFormat;
    surface: string;
    adSource: string;
    floorTier: AdFloorTier;
    personalized: boolean;
    adUnitId?: string;
  }): void {
    log("paid_ad_impression", {
      value_micros: Math.max(0, Math.round(params.valueMicros)),
      currency: params.currency || "USD",
      ad_format: params.format,
      ad_surface: params.surface,
      ad_source: params.adSource || "unknown",
      floor_tier: params.floorTier,
      ad_personalized: params.personalized ? "true" : "false",
      ...(params.adUnitId ? { ad_unit_id: params.adUnitId } : {}),
      ad_platform: Platform.OS,
    });
  },

  /**
   * Logs when the Tier 2 Rewarded Interstitial fallback ad is shown.
   *
   * @param surface Logical rewarded surface.
   */
  logAdRewardedFallbackShown(surface?: string): void {
    log("ad_rewarded_fallback_shown", surface ? { ad_surface: surface } : {});
  },

  /**
   * Logs when the Tier 2 Rewarded Interstitial fallback fails.
   *
   * @param reason Canonical failure reason.
   * @param surface Logical rewarded surface.
   */
  logAdRewardedFallbackFailed(reason: string, surface?: string): void {
    log("ad_rewarded_fallback_failed", {
      reason,
      ...(surface ? { ad_surface: surface } : {}),
    });
  },

  logNotificationPermissionResult(
    status: "granted" | "denied" | "provisional",
    source: string,
  ): void {
    log("notification_permission_result", { status, source });
  },

  logNotificationScheduled(
    notificationType: string,
    scheduledHour: number,
    identifier?: string,
  ): void {
    log("notification_scheduled", {
      notification_type: notificationType,
      scheduled_hour: scheduledHour,
      ...(identifier ? { identifier } : {}),
    });
  },

  logNotificationShown(
    notificationType: string,
    source: string,
    isError: boolean,
  ): void {
    log("notification_shown", {
      notification_type: notificationType,
      source,
      is_error: isError ? 1 : 0,
    });
  },

  logNotificationClicked(params: {
    notificationType: string;
    deliveryKind: "scheduled" | "immediate";
    launchState: "cold_start" | "foreground_or_background";
    actionTaken: string;
    scheduledHour?: number;
    word?: string;
  }): void {
    log("notification_clicked", {
      notification_type: params.notificationType,
      delivery_kind: params.deliveryKind,
      launch_state: params.launchState,
      action_taken: params.actionTaken,
      ...(typeof params.scheduledHour === "number"
        ? { scheduled_hour: params.scheduledHour }
        : {}),
      ...(params.word ? { word: params.word } : {}),
    });
  },

  logNotificationPreferenceChanged(
    notificationType: string,
    enabled: boolean,
  ): void {
    log("notification_preference_changed", {
      notification_type: notificationType,
      enabled: enabled ? 1 : 0,
    });
  },

  /** Clears the `ad_gate_blocked` throttle map. Only meant for tests. */
  _resetAdGateThrottleForTesting(): void {
    adGateThrottleMap.clear();
  },

  /** Clears the cached instance and the gate. Only meant for tests. */
  reset(): void {
    collectionEnabled = false;
    cachedAnalytics = null;
    adGateThrottleMap.clear();
  },
};
