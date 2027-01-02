import { storage } from "@/services/storage-kv";

/**
 * Remote ads configuration synced from `https://dicionarioangolano.com/api/app-config`.
 *
 * Every field is bounded and validated locally so malformed or unreachable
 * responses can never degrade ad delivery or UX.
 */
export interface RemoteAdsConfig {
  /** Minimum interval (ms) between two interstitial displays. */
  interstitialCooldownMs: number;
  /** Number of distinct word views between interstitial displays. */
  interstitialEveryNWords: number;
  /** Whether the 2-tier High-Floor -> All-Prices cascade is enabled. */
  enableHighFloorCascade: boolean;
  /** Timeout (ms) for a Native High-Floor request before cascading to All-Prices. */
  highFloorLoadTimeoutMs: number;
  /** Content-item positions where Native ad slots are injected in the words list. */
  nativePositions: number[];
  /** Seconds after a real Native impression before an unmounted slot rotates. */
  nativeRefreshAfterImpressionSec: number;
  /** Whether quiz round completion / "Nova Rodada" may show an interstitial. */
  exercisesInterstitialEnabled: boolean;
}

/** Built-in safe defaults used offline or before the first remote sync. */
export const DEFAULT_REMOTE_ADS_CONFIG: RemoteAdsConfig = {
  interstitialCooldownMs: 60_000,
  interstitialEveryNWords: 3,
  enableHighFloorCascade: true,
  highFloorLoadTimeoutMs: 2_200,
  nativePositions: [4, 14, 24],
  nativeRefreshAfterImpressionSec: 45,
  exercisesInterstitialEnabled: true,
};

/** Endpoint serving edge-cached mobile app configuration. */
export const REMOTE_CONFIG_URL = "https://dicionarioangolano.com/api/app-config";

const STORAGE_KEY = "angolino_remote_ads_config_v1";
const LAST_SYNC_KEY = "angolino_remote_ads_config_synced_at_v1";
const MIN_SYNC_INTERVAL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4_000;

type ConfigListener = (config: RemoteAdsConfig) => void;

const listeners = new Set<ConfigListener>();
let cachedConfig: RemoteAdsConfig | null = null;
let inFlightSync: Promise<RemoteAdsConfig> | null = null;

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function sanitizeNativePositions(value: unknown): number[] {
  if (!Array.isArray(value)) return [...DEFAULT_REMOTE_ADS_CONFIG.nativePositions];
  const valid = Array.from(
    new Set(
      value
        .filter((n): n is number => typeof n === "number" && Number.isFinite(n))
        .map((n) => Math.round(n))
        .filter((n) => n >= 2 && n <= 100)
    )
  )
    .sort((a, b) => a - b)
    .slice(0, 5);
  return valid.length > 0 ? valid : [...DEFAULT_REMOTE_ADS_CONFIG.nativePositions];
}

/**
 * Normalizes an untrusted remote payload into a strictly bounded {@link RemoteAdsConfig}.
 *
 * @param raw Raw JSON object from storage or network.
 * @returns Sanitized remote ads configuration.
 */
export function sanitizeRemoteAdsConfig(raw: unknown): RemoteAdsConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_REMOTE_ADS_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  return {
    interstitialCooldownMs: clampInt(
      obj.interstitialCooldownMs,
      DEFAULT_REMOTE_ADS_CONFIG.interstitialCooldownMs,
      30_000,
      300_000
    ),
    interstitialEveryNWords: clampInt(
      obj.interstitialEveryNWords,
      DEFAULT_REMOTE_ADS_CONFIG.interstitialEveryNWords,
      2,
      10
    ),
    enableHighFloorCascade:
      typeof obj.enableHighFloorCascade === "boolean"
        ? obj.enableHighFloorCascade
        : DEFAULT_REMOTE_ADS_CONFIG.enableHighFloorCascade,
    highFloorLoadTimeoutMs: clampInt(
      obj.highFloorLoadTimeoutMs,
      DEFAULT_REMOTE_ADS_CONFIG.highFloorLoadTimeoutMs,
      1_000,
      6_000
    ),
    nativePositions: sanitizeNativePositions(obj.nativePositions),
    nativeRefreshAfterImpressionSec: clampInt(
      obj.nativeRefreshAfterImpressionSec,
      DEFAULT_REMOTE_ADS_CONFIG.nativeRefreshAfterImpressionSec,
      15,
      600
    ),
    exercisesInterstitialEnabled:
      typeof obj.exercisesInterstitialEnabled === "boolean"
        ? obj.exercisesInterstitialEnabled
        : DEFAULT_REMOTE_ADS_CONFIG.exercisesInterstitialEnabled,
  };
}

function hydrateFromStorage(): RemoteAdsConfig {
  try {
    const stored = storage.getString(STORAGE_KEY);
    if (stored) {
      const parsed: unknown = JSON.parse(stored);
      return sanitizeRemoteAdsConfig(parsed);
    }
  } catch {
    /** Corrupt or unavailable storage falls back cleanly to defaults. */
  }
  return { ...DEFAULT_REMOTE_ADS_CONFIG };
}

function persistConfig(config: RemoteAdsConfig): void {
  try {
    storage.set(STORAGE_KEY, JSON.stringify(config));
    storage.set(LAST_SYNC_KEY, Date.now());
  } catch {
    /** Persistence failure is non-fatal. */
  }
}

function notifyListeners(config: RemoteAdsConfig): void {
  for (const listener of listeners) {
    try {
      listener(config);
    } catch {
      /** Listener errors must not break config sync. */
    }
  }
}

/**
 * Returns the active {@link RemoteAdsConfig} synchronously (hydrated from MMKV
 * on first access, or {@link DEFAULT_REMOTE_ADS_CONFIG} before first sync).
 *
 * @returns The current remote ads configuration.
 */
export function getRemoteAdsConfig(): RemoteAdsConfig {
  if (!cachedConfig) {
    cachedConfig = hydrateFromStorage();
  }
  return cachedConfig;
}

/**
 * Subscribes to remote ads configuration updates.
 *
 * @param listener Callback invoked whenever a fresh config is applied.
 * @returns Unsubscribe function.
 */
export function subscribeRemoteAdsConfig(listener: ConfigListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Refreshes remote ads configuration from the edge-cached API endpoint.
 *
 * Deduplicates concurrent calls, respects a 1-hour sync interval unless
 * `force` is `true`, and never throws.
 *
 * @param options Optional sync overrides.
 * @returns The latest active {@link RemoteAdsConfig}.
 */
export async function syncRemoteAdsConfig(options?: {
  force?: boolean;
}): Promise<RemoteAdsConfig> {
  const current = getRemoteAdsConfig();

  if (!options?.force) {
    try {
      const lastSyncedAt = storage.getNumber(LAST_SYNC_KEY) ?? 0;
      if (lastSyncedAt > 0 && Date.now() - lastSyncedAt < MIN_SYNC_INTERVAL_MS) {
        return current;
      }
    } catch {
      /** Continue with network sync if storage read fails. */
    }
  }

  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
      : null;

    try {
      const response = await fetch(REMOTE_CONFIG_URL, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller?.signal,
      });

      if (!response.ok) {
        return current;
      }

      const json: unknown = await response.json();
      const adsConfigRaw =
        json && typeof json === "object" && "adsConfig" in json
          ? (json as { adsConfig?: unknown }).adsConfig
          : json;

      const next = sanitizeRemoteAdsConfig(adsConfigRaw);
      cachedConfig = next;
      persistConfig(next);
      notifyListeners(next);
      return next;
    } catch {
      return current;
    } finally {
      if (timer) clearTimeout(timer);
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}

/**
 * Resets cached remote config state and storage. Only meant for unit tests.
 */
export function resetRemoteAdsConfigForTesting(): void {
  cachedConfig = null;
  inFlightSync = null;
  listeners.clear();
  try {
    storage.remove(STORAGE_KEY);
    storage.remove(LAST_SYNC_KEY);
  } catch {
    /** Storage may be unavailable in restricted test environments. */
  }
}
