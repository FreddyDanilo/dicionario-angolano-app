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

/** GA4 rejects parameter names longer than this. */
const MAX_PARAM_NAME_LENGTH = 40;

/** GA4 truncates string parameter values at this length. */
const MAX_PARAM_VALUE_LENGTH = 100;

/** GA4 accepts at most this many parameters per event. */
const MAX_PARAMS = 25;

/** A parameter value the analytics SDK understands. */
type AnalyticsParamValue = string | number | boolean;

/** Sanitized parameters accepted by the SDK. */
type AnalyticsParams = Record<string, AnalyticsParamValue>;

let collectionEnabled = false;
let cachedAnalytics: Analytics | null = null;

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

  /** Clears the cached instance and the gate. Only meant for tests. */
  reset(): void {
    collectionEnabled = false;
    cachedAnalytics = null;
  },
};
