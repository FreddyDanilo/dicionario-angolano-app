import {
  getCrashlytics,
  log,
  recordError,
  setAttributes,
  setCrashlyticsCollectionEnabled,
  setUserId,
} from "@react-native-firebase/crashlytics";
import Constants from "expo-constants";
import { Platform } from "react-native";

let initialized = false;

/** Returns the native Crashlytics instance or `null` when unavailable. */
function getInstance() {
  try {
    return getCrashlytics();
  } catch {
    return null;
  }
}

/**
 * Normalizes any thrown value into an `Error` instance.
 *
 * @param error Unknown thrown value.
 * @param fallbackMessage Message used when `error` cannot be stringified.
 * @returns Normalized `Error` instance.
 */
function toError(error: unknown, fallbackMessage: string): Error {
  if (error instanceof Error) return error;
  if (typeof error === "string" && error.length > 0) return new Error(error);
  try {
    return new Error(error != null ? JSON.stringify(error) : fallbackMessage);
  } catch {
    return new Error(fallbackMessage);
  }
}

/**
 * Crash-safe Firebase Crashlytics wrapper for Dicionário Angolano.
 *
 * - Collection is enabled in production builds and kept off in `__DEV__`.
 * - Every method is best-effort and never throws.
 */
export const CrashlyticsService = {
  /** Initializes Crashlytics collection and attaches base app metadata once per session. */
  init: async (): Promise<void> => {
    if (initialized) return;
    initialized = true;

    const instance = getInstance();
    if (!instance) return;

    try {
      await setCrashlyticsCollectionEnabled(instance, !__DEV__);
      const appVersion = Constants.expoConfig?.version ?? "unknown";
      await setAttributes(instance, {
        app_version: String(appVersion),
        platform: Platform.OS,
      });
    } catch {
      /** Never block startup on telemetry errors. */
    }
  },

  /**
   * Associates a pseudonymous user ID (or clears it).
   *
   * @param uid Pseudonymous user identifier, or `null` to clear.
   */
  setUser: async (uid: string | null): Promise<void> => {
    const instance = getInstance();
    if (!instance) return;
    try {
      await setUserId(instance, uid ?? "");
    } catch {
      /** Ignored on purpose. */
    }
  },

  /**
   * Appends a lightweight breadcrumb message attached to the next crash report.
   *
   * @param message Breadcrumb text to record.
   */
  logBreadcrumb: (message: string): void => {
    const instance = getInstance();
    if (!instance || !message) return;
    try {
      log(instance, message.slice(0, 500));
    } catch {
      /** Ignored on purpose. */
    }
  },

  /**
   * Records a non-fatal exception with optional context label and custom attributes.
   *
   * @param error Unknown error value to record.
   * @param context Optional context label.
   * @param attributes Optional custom key-value attributes.
   */
  recordNonFatal: (
    error: unknown,
    context?: string,
    attributes?: Record<string, string>
  ): void => {
    const instance = getInstance();
    if (!instance) return;
    try {
      if (context) {
        log(instance, `[NonFatal] ${context}`);
      }
      if (attributes && Object.keys(attributes).length > 0) {
        void setAttributes(instance, attributes).catch(() => {});
      }
      const err = toError(error, context ?? "Unknown non-fatal error");
      recordError(instance, err, context);
    } catch {
      /** Telemetry must never crash the caller. */
    }
  },

  /** Resets module init flag between unit tests. */
  _resetForTests: (): void => {
    initialized = false;
  },
};
