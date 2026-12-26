import Constants from "expo-constants";
import * as Localization from "expo-localization";
import * as Updates from "expo-updates";
import { useSyncExternalStore } from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";

import { InAppUpdate, type PlayInstallStateEvent } from "@/modules/in-app-update";
import { URL } from "@/constants/urls";
import { AnalyticsService } from "@/services/analytics";
import { checkConnectivity } from "@/services/network-status";
import { storage } from "@/services/storage-kv";
import { appVersionInfo, isVersionOlderThan, normalizeSemver } from "@/utils/app-version";
import { afterInteractions } from "@/utils/event-loop";

/** MMKV key storing the timestamp of the last store version check. */
export const UPDATE_LAST_CHECK_KEY = "@angolino/update:lastCheck";
/** MMKV key storing the latest store version discovered. */
export const UPDATE_LAST_VERSION_KEY = "@angolino/update:lastVersion";
/** MMKV key storing the consecutive store-check failure count for backoff. */
export const UPDATE_FAIL_COUNT_KEY = "@angolino/update:failCount";

/** Minimum interval between successful store checks (6 hours). */
export const STORE_CHECK_TTL_MS = 6 * 60 * 60 * 1000;

/** Progressive backoff after network/timeout/parse failures (15m -> 1h -> 6h). */
export const FAILURE_BACKOFF_STEPS_MS = [
  15 * 60 * 1000,
  60 * 60 * 1000,
  6 * 60 * 60 * 1000,
] as const;

/** Minimum interval between background OTA checks on foreground resume (1 hour). */
export const OTA_CHECK_TTL_MS = 60 * 60 * 1000;

/** Hard timeout for Apple/Google store requests so startup/resume never stalls. */
export const VERSION_LOOKUP_TIMEOUT_MS = 5000;

/** Upper bound on Play Store HTML payload to avoid memory spikes on low-RAM devices. */
const MAX_PLAY_STORE_HTML_BYTES = 2 * 1024 * 1024;

/** Fallback App Store numeric ID, matching `URL.apple_store`. */
const FALLBACK_APP_STORE_ID = "6754894580";

/** Fallback Android package, matching `app.json`. */
const FALLBACK_ANDROID_PACKAGE = "com.freddudo.dicionariodeportuguesangola";

/** Lifecycle state of Android Google Play Flexible In-App Updates. */
export type InAppUpdateStatus =
  | "idle"
  | "available"
  | "downloading"
  | "downloaded"
  | "installing"
  | "failed";

/** Immutable snapshot of the current binary update availability state. */
export interface AppUpdateSnapshot {
  /** Whether the store advertises a version newer than the installed one. */
  hasAppUpdate: boolean;
  /** Latest store version discovered, or `null` when unknown. */
  latestVersion: string | null;
  inAppUpdateStatus: InAppUpdateStatus;
  inAppUpdateProgress: number | null;
  canUseInAppUpdate: boolean;
}

/** Options accepted by {@link checkAppUpdate}. */
export interface CheckAppUpdateOptions {
  /** Ignores the TTL and the failure backoff. */
  force?: boolean;
  /** Clock override, mainly for tests. */
  now?: number;
  /** External abort signal. */
  signal?: AbortSignal;
}

/** Options accepted by {@link checkOtaUpdateInBackground}. */
export interface CheckOtaUpdateOptions {
  /** Ignores the one-hour throttle. */
  force?: boolean;
  /** Clock override, mainly for tests. */
  now?: number;
}

const INITIAL_SNAPSHOT: AppUpdateSnapshot = Object.freeze({
  hasAppUpdate: false,
  latestVersion: null,
  inAppUpdateStatus: "idle",
  inAppUpdateProgress: null,
  canUseInAppUpdate: false,
});

let snapshot: AppUpdateSnapshot = INITIAL_SNAPSHOT;
let hydrated = false;
let inFlightStoreCheck: Promise<AppUpdateSnapshot> | null = null;
let inFlightOtaCheck: Promise<void> | null = null;
let lastOtaCheckAt = 0;
let activeAbortController: AbortController | null = null;
let installStateSub: { remove: () => void } | null = null;
const listeners = new Set<() => void>();

/** Notifies every `useSyncExternalStore` subscriber. */
function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /** Listener errors must never crash the update service. */
    }
  }
}

/**
 * Publishes a new snapshot when it actually changed.
 *
 * @param nextHasUpdate Whether an update is available.
 * @param nextLatestVersion Latest known store version.
 * @param extra Optional Play In-App Update state updates.
 * @returns The current snapshot.
 */
function setSnapshot(
  nextHasUpdate: boolean,
  nextLatestVersion: string | null,
  extra?: Partial<
    Pick<AppUpdateSnapshot, "inAppUpdateStatus" | "inAppUpdateProgress" | "canUseInAppUpdate">
  >
): AppUpdateSnapshot {
  const nextStatus = extra?.inAppUpdateStatus ?? snapshot.inAppUpdateStatus;
  const nextProgress =
    extra && "inAppUpdateProgress" in extra
      ? (extra.inAppUpdateProgress ?? null)
      : snapshot.inAppUpdateProgress;
  const nextCanUse = extra?.canUseInAppUpdate ?? snapshot.canUseInAppUpdate;

  if (
    snapshot.hasAppUpdate === nextHasUpdate &&
    snapshot.latestVersion === nextLatestVersion &&
    snapshot.inAppUpdateStatus === nextStatus &&
    snapshot.inAppUpdateProgress === nextProgress &&
    snapshot.canUseInAppUpdate === nextCanUse
  ) {
    return snapshot;
  }

  snapshot = Object.freeze({
    hasAppUpdate: nextHasUpdate,
    latestVersion: nextLatestVersion,
    inAppUpdateStatus: nextStatus,
    inAppUpdateProgress: nextProgress,
    canUseInAppUpdate: nextCanUse,
  });
  notifyListeners();
  return snapshot;
}

/**
 * Reads a non-empty string from MMKV.
 *
 * @param key Storage key.
 * @returns The stored value, or `null`.
 */
function readStoredString(key: string): string | null {
  try {
    const value = storage.getString(key);
    return typeof value === "string" && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Reads a non-negative integer from MMKV, tolerating stored strings.
 *
 * @param key Storage key.
 * @returns The stored number, or `0`.
 */
function readStoredInt(key: string): number {
  try {
    const value = storage.getNumber(key);
    if (typeof value === "number" && Number.isFinite(value)) {
      return Math.max(0, Math.floor(value));
    }

    const raw = storage.getString(key);
    if (typeof raw === "string") {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed)) return Math.max(0, parsed);
    }
  } catch {
    /** Corrupted or unavailable storage falls back cleanly to 0. */
  }

  return 0;
}

/**
 * Writes a string to MMKV, ignoring storage failures.
 *
 * @param key Storage key.
 * @param value Value to store.
 */
function writeStoredString(key: string, value: string): void {
  try {
    storage.set(key, value);
  } catch {
    /** Storage quota or encryption errors must never crash update detection. */
  }
}

/**
 * Removes a key from MMKV, ignoring storage failures.
 *
 * @param key Storage key.
 */
function removeStoredKey(key: string): void {
  try {
    storage.remove(key);
  } catch {
    /** Ignored on purpose. */
  }
}

/**
 * Extracts the numeric App Store ID from the configured store URL.
 *
 * @returns The App Store ID, or the built-in fallback.
 */
function getAppStoreId(): string {
  const match = /\/id(\d+)/.exec(URL.apple_store);
  return match?.[1] ?? FALLBACK_APP_STORE_ID;
}

/**
 * Returns the Android application package name.
 *
 * @returns The package configured for the build, or the fallback.
 */
function getAndroidPackage(): string {
  return Constants.expoConfig?.android?.package ?? FALLBACK_ANDROID_PACKAGE;
}

/**
 * Reads the device's 2-letter ISO region code (e.g. `"AO"`, `"PT"`, `"US"`).
 *
 * @returns The region code, falling back to `"US"`.
 */
export function getDeviceRegionCode(): string {
  try {
    const region = Localization.getLocales?.()?.[0]?.regionCode;
    if (typeof region === "string" && /^[A-Za-z]{2}$/.test(region)) {
      return region.toUpperCase();
    }
  } catch {
    /** Localization unavailable in edge runtimes. */
  }

  return "US";
}

/**
 * Extracts a clean semantic version from a Google Play Store HTML document.
 *
 * Three resilient patterns are tried in priority order, and every candidate is
 * validated through {@link normalizeSemver} so `"Varies with device"` is never
 * accepted.
 *
 * @param html Play Store document.
 * @returns The normalized version, or `null`.
 */
export function extractPlayStoreVersion(html: string): string | null {
  if (typeof html !== "string" || html.length === 0) return null;

  const patterns: RegExp[] = [
    /** Primary AF_initDataCallback payload format. */
    /\[\[\["(\d{1,6}\.\d{1,6}(?:\.\d{1,6})?)"\]\]/,
    /** Alternate JSON-LD / structured metadata format. */
    /"softwareVersion"\s*:\s*"(\d{1,6}\.\d{1,6}(?:\.\d{1,6})?)"/,
    /** Fallback DOM label used in alternate Play Store renders. */
    /Current Version<\/div><span[^>]*><div[^>]*><span[^>]*>(\d{1,6}\.\d{1,6}(?:\.\d{1,6})?)</i,
  ];

  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (match?.[1]) {
      const normalized = normalizeSemver(match[1]);
      if (normalized) return normalized;
    }
  }

  return null;
}

/**
 * Queries the Apple App Store for one region.
 *
 * @param appStoreId Numeric App Store ID.
 * @param country Two-letter region code.
 * @param signal Abort signal.
 * @returns The version and whether the app was found.
 */
async function fetchIosVersion(
  appStoreId: string,
  country: string,
  signal: AbortSignal
): Promise<{ version: string | null; found: boolean }> {
  const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(
    appStoreId
  )}&country=${encodeURIComponent(country.toLowerCase())}`;

  const response = await fetch(url, {
    signal,
    headers: { "Cache-Control": "no-cache" },
  });

  if (!response.ok) return { version: null, found: false };

  const json = (await response.json()) as {
    resultCount?: number;
    results?: { version?: unknown }[];
  };

  const rawVersion = json?.results?.[0]?.version;
  const normalized = normalizeSemver(rawVersion);

  return {
    version: normalized,
    found: (json?.resultCount ?? 0) > 0 && normalized !== null,
  };
}

/**
 * Queries Apple App Store (iOS) or Google Play Store (Android) for the latest
 * published version.
 *
 * Never throws, enforces a strict timeout, validates responses and falls back to
 * the US App Store when the device region returns no result.
 *
 * @param options Optional abort signal.
 * @returns The latest store version, or `null`.
 */
export async function fetchLatestStoreVersion(options?: {
  signal?: AbortSignal;
}): Promise<string | null> {
  const controller = new AbortController();
  const externalSignal = options?.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
      return null;
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => controller.abort(), VERSION_LOOKUP_TIMEOUT_MS);

  try {
    const region = getDeviceRegionCode();

    if (Platform.OS === "ios") {
      const appStoreId = getAppStoreId();
      const primary = await fetchIosVersion(appStoreId, region, controller.signal);
      if (primary.found && primary.version) return primary.version;

      if (region !== "US" && !controller.signal.aborted) {
        const fallback = await fetchIosVersion(appStoreId, "US", controller.signal);
        return fallback.version;
      }

      return null;
    }

    const playStoreUrl = `https://play.google.com/store/apps/details?id=${encodeURIComponent(
      getAndroidPackage()
    )}&hl=en&gl=${encodeURIComponent(region)}`;
    const response = await fetch(playStoreUrl, {
      signal: controller.signal,
      headers: { "Accept-Language": "en-US,en;q=0.9" },
    });

    if (!response.ok) return null;

    const contentLengthHeader = response.headers?.get?.("content-length");
    if (contentLengthHeader) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(contentLength) && contentLength > MAX_PLAY_STORE_HTML_BYTES) {
        return null;
      }
    }

    const html = await response.text();
    if (typeof html !== "string" || html.length > MAX_PLAY_STORE_HTML_BYTES) {
      return null;
    }

    return extractPlayStoreVersion(html);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Fast connectivity gate for background lookups.
 *
 * Reuses the cached HTTPS probe, so the update path stays JavaScript-only and
 * works on binaries that do not link `expo-network` yet.
 *
 * @returns Whether a lookup is worth attempting.
 */
async function isDeviceOnline(): Promise<boolean> {
  try {
    const result = await checkConnectivity();
    return result.isOnline;
  } catch {
    return true;
  }
}

/**
 * Synchronously hydrates the update snapshot from MMKV against the currently
 * installed binary.
 *
 * If the cached version is no longer newer than the installed one (the user
 * already updated), the stale flag is cleared immediately.
 *
 * @returns The hydrated snapshot.
 */
export function hydrateAppUpdate(): AppUpdateSnapshot {
  if (hydrated) return snapshot;
  hydrated = true;

  const installedVersion = appVersionInfo().version;
  const cachedVersion = normalizeSemver(readStoredString(UPDATE_LAST_VERSION_KEY));

  if (cachedVersion && isVersionOlderThan(installedVersion, cachedVersion)) {
    return setSnapshot(true, cachedVersion);
  }

  return setSnapshot(false, cachedVersion);
}

/**
 * Returns the current referentially stable update snapshot.
 *
 * @returns The live snapshot.
 */
export function getAppUpdateSnapshot(): AppUpdateSnapshot {
  return hydrateAppUpdate();
}

/**
 * Subscribes to update state changes.
 *
 * @param listener Callback invoked on every snapshot change.
 * @returns Unsubscribe function.
 */
export function subscribeAppUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * React hook returning the live app update status.
 *
 * @returns The current update snapshot.
 */
export function useAppUpdate(): AppUpdateSnapshot {
  return useSyncExternalStore(
    subscribeAppUpdate,
    getAppUpdateSnapshot,
    getAppUpdateSnapshot
  );
}

/**
 * Checks Apple App Store / Google Play Store for a newer binary version.
 *
 * - Evaluates the MMKV cache immediately and clears stale flags after an upgrade.
 * - Respects a 6-hour TTL after successful checks and 15m/1h/6h backoff on failures.
 * - Skips silently when offline.
 * - Deduplicates concurrent calls and never throws.
 *
 * @param options Force/TTL overrides.
 * @returns The resulting snapshot.
 */
export async function checkAppUpdate(
  options?: CheckAppUpdateOptions
): Promise<AppUpdateSnapshot> {
  hydrateAppUpdate();

  if (inFlightStoreCheck) {
    return inFlightStoreCheck;
  }

  const run = async (): Promise<AppUpdateSnapshot> => {
    try {
      const force = Boolean(options?.force);
      const timestamp = options?.now ?? Date.now();
      const installedVersion = appVersionInfo().version;

      const cachedVersion = normalizeSemver(readStoredString(UPDATE_LAST_VERSION_KEY));
      const cachedHasUpdate = Boolean(
        cachedVersion && isVersionOlderThan(installedVersion, cachedVersion)
      );
      setSnapshot(cachedHasUpdate, cachedVersion);

      const lastCheckTime = readStoredInt(UPDATE_LAST_CHECK_KEY);
      const failCount = readStoredInt(UPDATE_FAIL_COUNT_KEY);
      const requiredInterval =
        failCount > 0
          ? FAILURE_BACKOFF_STEPS_MS[
              Math.min(failCount - 1, FAILURE_BACKOFF_STEPS_MS.length - 1)
            ]
          : STORE_CHECK_TTL_MS;

      if (!force && lastCheckTime > 0 && timestamp - lastCheckTime < requiredInterval) {
        return snapshot;
      }

      const online = await isDeviceOnline();
      if (!online) {
        return snapshot;
      }

      const controller = new AbortController();
      const externalSignal = options?.signal;
      const onExternalAbort = () => controller.abort();

      if (externalSignal) {
        if (externalSignal.aborted) {
          controller.abort();
          return snapshot;
        }
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }

      activeAbortController = controller;

      let freshVersion: string | null = null;

      try {
        freshVersion = await fetchLatestStoreVersion({ signal: controller.signal });
      } finally {
        if (activeAbortController === controller) {
          activeAbortController = null;
        }
        if (externalSignal) {
          externalSignal.removeEventListener("abort", onExternalAbort);
        }
      }

      if (controller.signal.aborted) {
        return snapshot;
      }

      writeStoredString(UPDATE_LAST_CHECK_KEY, String(timestamp));

      if (freshVersion) {
        writeStoredString(UPDATE_LAST_VERSION_KEY, freshVersion);
        removeStoredKey(UPDATE_FAIL_COUNT_KEY);

        const nextHasUpdate = isVersionOlderThan(installedVersion, freshVersion);
        return setSnapshot(nextHasUpdate, freshVersion);
      }

      const nextFailCount = Math.min(failCount + 1, FAILURE_BACKOFF_STEPS_MS.length);
      writeStoredString(UPDATE_FAIL_COUNT_KEY, String(nextFailCount));
      return snapshot;
    } catch {
      return snapshot;
    }
  };

  inFlightStoreCheck = run().finally(() => {
    inFlightStoreCheck = null;
  });

  return inFlightStoreCheck;
}

/**
 * Quietly checks for an EAS OTA update when the app returns to the foreground.
 *
 * Throttled to once per hour, skipped in development, when `expo-updates` is
 * disabled, or offline. Downloads silently for the next cold start and never
 * calls `Updates.reloadAsync()`.
 *
 * @param options Force/throttle overrides.
 * @returns A promise that settles when the check finishes.
 */
export async function checkOtaUpdateInBackground(
  options?: CheckOtaUpdateOptions
): Promise<void> {
  if (inFlightOtaCheck) {
    return inFlightOtaCheck;
  }

  const run = async (): Promise<void> => {
    try {
      if (__DEV__ || !Updates.isEnabled) return;

      const timestamp = options?.now ?? Date.now();
      if (!options?.force && lastOtaCheckAt > 0 && timestamp - lastOtaCheckAt < OTA_CHECK_TTL_MS) {
        return;
      }

      const online = await isDeviceOnline();
      if (!online) return;

      lastOtaCheckAt = timestamp;

      const checkResult = await Updates.checkForUpdateAsync();
      if (!checkResult?.isAvailable) return;

      await Updates.fetchUpdateAsync();
    } catch {
      /** Silent failure: OTA background checks must never disrupt the user. */
    }
  };

  inFlightOtaCheck = run().finally(() => {
    inFlightOtaCheck = null;
  });

  return inFlightOtaCheck;
}

function detachInstallStateListener(): void {
  installStateSub?.remove?.();
  installStateSub = null;
}

function handleInstallStateEvent(event: PlayInstallStateEvent): void {
  switch (event.status) {
    case "pending":
    case "downloading":
      setSnapshot(true, snapshot.latestVersion, {
        inAppUpdateStatus: "downloading",
        inAppUpdateProgress: event.progress,
        canUseInAppUpdate: true,
      });
      break;
    case "downloaded":
      AnalyticsService.logEvent("in_app_update_downloaded", {});
      setSnapshot(true, snapshot.latestVersion, {
        inAppUpdateStatus: "downloaded",
        inAppUpdateProgress: 100,
        canUseInAppUpdate: true,
      });
      break;
    case "installing":
      setSnapshot(true, snapshot.latestVersion, {
        inAppUpdateStatus: "installing",
        inAppUpdateProgress: 100,
        canUseInAppUpdate: true,
      });
      break;
    case "installed":
      detachInstallStateListener();
      setSnapshot(false, snapshot.latestVersion, {
        inAppUpdateStatus: "idle",
        inAppUpdateProgress: null,
        canUseInAppUpdate: false,
      });
      break;
    case "canceled":
      detachInstallStateListener();
      setSnapshot(snapshot.hasAppUpdate, snapshot.latestVersion, {
        inAppUpdateStatus: "available",
        inAppUpdateProgress: null,
        canUseInAppUpdate: true,
      });
      break;
    case "failed":
      AnalyticsService.logEvent("in_app_update_failed", {});
      detachInstallStateListener();
      setSnapshot(snapshot.hasAppUpdate, snapshot.latestVersion, {
        inAppUpdateStatus: "failed",
        inAppUpdateProgress: null,
        canUseInAppUpdate: false,
      });
      break;
    default:
      break;
  }
}

/** Checks Google Play Core for an available or in-progress Android flexible update. */
export async function syncAndroidInAppUpdate(): Promise<void> {
  if (Platform.OS !== "android" || !InAppUpdate.isAvailable) return;
  try {
    const info = await InAppUpdate.checkUpdate();
    if (!info.supported) return;

    if (info.installStatus === "downloaded") {
      setSnapshot(true, snapshot.latestVersion, {
        inAppUpdateStatus: "downloaded",
        inAppUpdateProgress: 100,
        canUseInAppUpdate: true,
      });
      return;
    }

    if (info.installStatus === "downloading" || info.installStatus === "pending") {
      if (!installStateSub) {
        installStateSub = InAppUpdate.addInstallStateListener(handleInstallStateEvent);
      }
      setSnapshot(true, snapshot.latestVersion, {
        inAppUpdateStatus: "downloading",
        canUseInAppUpdate: true,
      });
      return;
    }

    if (info.updateAvailable && info.flexibleAllowed) {
      AnalyticsService.logEvent("in_app_update_available", {});
      setSnapshot(true, snapshot.latestVersion, {
        inAppUpdateStatus: "available",
        inAppUpdateProgress: null,
        canUseInAppUpdate: true,
      });
    }
  } catch {
    /** Non-Play devices fall back to store URL. */
  }
}

/**
 * Starts (or completes, if already downloaded) an Android Google Play Flexible In-App Update.
 *
 * @returns `"started"` when handled in-app, or `"fallback_store"` to open the Play Store URL.
 */
export async function startAndroidFlexibleUpdate(): Promise<
  "started" | "fallback_store"
> {
  if (Platform.OS !== "android" || !InAppUpdate.isAvailable) {
    return "fallback_store";
  }

  if (snapshot.inAppUpdateStatus === "downloaded") {
    await completeAndroidFlexibleUpdate();
    return "started";
  }

  try {
    if (!installStateSub) {
      installStateSub = InAppUpdate.addInstallStateListener(handleInstallStateEvent);
    }
    const started = await InAppUpdate.startFlexibleUpdate();
    if (!started) {
      detachInstallStateListener();
      return "fallback_store";
    }
    AnalyticsService.logEvent("in_app_update_started", {});
    return "started";
  } catch {
    detachInstallStateListener();
    return "fallback_store";
  }
}

/**
 * Triggers installation of a downloaded Android Google Play Flexible In-App Update.
 *
 * @returns `true` when Play Core accepted the completion request.
 */
export async function completeAndroidFlexibleUpdate(): Promise<boolean> {
  if (Platform.OS !== "android" || !InAppUpdate.isAvailable) return false;

  setSnapshot(true, snapshot.latestVersion, {
    inAppUpdateStatus: "installing",
    inAppUpdateProgress: 100,
    canUseInAppUpdate: true,
  });

  const ok = await InAppUpdate.completeUpdate();
  if (ok) {
    AnalyticsService.logEvent("in_app_update_completed", {});
  } else {
    setSnapshot(true, snapshot.latestVersion, {
      inAppUpdateStatus: "downloaded",
      inAppUpdateProgress: 100,
      canUseInAppUpdate: true,
    });
  }
  return ok;
}

/**
 * Starts the app-wide update monitor.
 *
 * Hydrates the cache synchronously, defers the first store lookup until after the
 * first frame and re-checks store + OTA whenever the app returns to `active`.
 *
 * @returns Cleanup function that aborts in-flight work and removes the listener.
 */
export function startAppUpdateMonitoring(): () => void {
  let cancelled = false;
  hydrateAppUpdate();

  void afterInteractions().then(() => {
    if (cancelled) return;
    void checkAppUpdate();
    void syncAndroidInAppUpdate();
  });

  const subscription = AppState.addEventListener(
    "change",
    (nextState: AppStateStatus) => {
      if (cancelled || nextState !== "active") return;
      void checkAppUpdate();
      void syncAndroidInAppUpdate();
      void checkOtaUpdateInBackground();
    }
  );

  return () => {
    cancelled = true;
    activeAbortController?.abort();
    activeAbortController = null;
    detachInstallStateListener();
    subscription?.remove?.();
  };
}

/** Resets the internal module state between unit tests. */
export function resetAppUpdateForTests(): void {
  activeAbortController?.abort();
  activeAbortController = null;
  detachInstallStateListener();
  inFlightStoreCheck = null;
  inFlightOtaCheck = null;
  lastOtaCheckAt = 0;
  hydrated = false;
  snapshot = INITIAL_SNAPSHOT;
  listeners.clear();
}
