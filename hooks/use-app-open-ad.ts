import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { useAppOpenAd as useGmaAppOpenAd } from "react-native-google-mobile-ads";

import { buildAdRequestOptions, getAppOpenAdUnitId } from "@/constants/ads";
import { useMonetization } from "@/context/monetization-context";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { AnalyticsService } from "@/services/analytics";
import { markAdDeliveryHealthy } from "@/services/network-status";
import { storage } from "@/services/storage-kv";

/** Minimum time (ms) the app must stay in background before showing an App Open ad (4 min). */
export const APP_OPEN_MIN_BACKGROUND_MS = 4 * 60 * 1000;

/** Minimum interval (ms) between two App Open ad impressions (1 hour). */
export const APP_OPEN_MIN_INTERVAL_MS = 60 * 60 * 1000;

/** Maximum creative age (ms) before discarding a cached App Open ad (4 hours). */
const APP_OPEN_EXPIRATION_MS = 4 * 60 * 60 * 1000;

const FIRST_LAUNCH_SEEN_KEY = "app_open_first_launch_seen_v1";
const LAST_SHOWN_KEY = "app_open_last_shown_v1";

const readNumberSafe = (key: string): number => {
  try {
    const value = storage.getNumber(key);
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
};

const writeNumberSafe = (key: string, value: number): void => {
  try {
    storage.set(key, value);
  } catch {
    // Ignore storage write failures so ad lifecycle never crashes the app.
  }
};

const checkAndMarkFirstLaunch = (): boolean => {
  try {
    if (storage.getBoolean(FIRST_LAUNCH_SEEN_KEY) === true) {
      return false;
    }
    storage.set(FIRST_LAUNCH_SEEN_KEY, true);
    return true;
  } catch {
    return true;
  }
};

/** Options accepted by {@link useAppOpenAd}. */
export interface UseAppOpenAdControllerOptions {
  /** When `true`, App Open ads are completely paused (e.g., 1h ad-free mode). */
  isAdFreeActive: boolean;
}

/**
 * Manages conservative App Open ads on foreground resume.
 *
 * Safeguards:
 * - Never requests ads if the production unit id is absent (`null`).
 * - Never shows during the first launch of a fresh installation.
 * - Never shows during an active ad-free session.
 * - Requires at least 4 minutes in background and enforces a 1x/hour cap.
 * - Respects UMP consent (`canRequestAds`), connectivity, and `buildAdRequestOptions`.
 * - Logs `ad_impression` (`ad_format: "app_open"`) to GA4 on paid events.
 *
 * @param options Controller options.
 */
export function useAppOpenAd({
  isAdFreeActive,
}: UseAppOpenAdControllerOptions): void {
  const { isAdSdkReady, consent } = useMonetization();
  const { canRequestAds, personalizedAdsAllowed } = consent;
  const { isOnline } = useNetworkStatus();

  const isOnlineNow = isOnline === true;
  const adUnitId = useMemo(() => getAppOpenAdUnitId(), []);

  /** Evaluated once per app launch: stays true for the entire first install session. */
  const [isFirstLaunchSession] = useState<boolean>(() =>
    checkAndMarkFirstLaunch()
  );

  const backgroundedAtRef = useRef<number | null>(null);
  const appStateRef = useRef<string>(AppState.currentState ?? "active");
  const loadTimeRef = useRef<number>(0);
  const lastShownAtRef = useRef<number>(readNumberSafe(LAST_SHOWN_KEY));
  const lastRevenueKeyRef = useRef<string | null>(null);

  const requestOptions = useMemo(
    () => buildAdRequestOptions({ personalizedAdsAllowed }),
    [personalizedAdsAllowed]
  );

  const canOperate =
    Boolean(adUnitId) &&
    !isFirstLaunchSession &&
    !isAdFreeActive &&
    isAdSdkReady &&
    canRequestAds &&
    isOnlineNow;

  const { status, load, show, destroy, revenue } = useGmaAppOpenAd({
    adUnitId: canOperate ? adUnitId : null,
    requestOptions,
    autoLoad: false,
  });

  /** Track load timestamp and delivery health. */
  useEffect(() => {
    if (status !== "loaded") return;
    loadTimeRef.current = Date.now();
    markAdDeliveryHealthy();
  }, [status]);

  /** Forward impression-level revenue to GA4 once per paid event. */
  useEffect(() => {
    if (!revenue || !adUnitId) return;

    const key =
      revenue.responseInfo?.responseId ?? `${revenue.value}:${revenue.currency}`;
    if (lastRevenueKeyRef.current === key) return;

    lastRevenueKeyRef.current = key;
    AnalyticsService.logEvent("ad_impression", {
      value: revenue.value,
      currency: revenue.currency,
      precision: revenue.precision,
      ad_format: "app_open",
      ad_unit_id: adUnitId,
      ad_platform: Platform.OS,
    });
  }, [revenue, adUnitId]);

  /** Preload an App Open ad when eligible and the hourly cap has elapsed. */
  useEffect(() => {
    if (!canOperate) return;
    if (status !== "idle" && status !== "closed") return;
    if (Date.now() - lastShownAtRef.current < APP_OPEN_MIN_INTERVAL_MS) return;

    load();
  }, [canOperate, status, load]);

  /** Observe background -> foreground transitions and enforce conservative caps. */
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (nextState === "background") {
        backgroundedAtRef.current = Date.now();
        return;
      }

      if (prevState !== "background" || nextState !== "active") {
        return;
      }

      const backgroundedAt = backgroundedAtRef.current;
      backgroundedAtRef.current = null;

      if (!canOperate || backgroundedAt === null) {
        return;
      }

      const now = Date.now();
      const backgroundDuration = now - backgroundedAt;
      if (backgroundDuration < APP_OPEN_MIN_BACKGROUND_MS) {
        return;
      }

      if (now - lastShownAtRef.current < APP_OPEN_MIN_INTERVAL_MS) {
        return;
      }

      const isExpired = now - loadTimeRef.current > APP_OPEN_EXPIRATION_MS;
      if (status === "loaded" && !isExpired) {
        lastShownAtRef.current = now;
        writeNumberSafe(LAST_SHOWN_KEY, now);
        show();
        AnalyticsService.logEvent("app_open_ad_shown", {
          ad_unit: adUnitId,
          background_seconds: Math.round(backgroundDuration / 1000),
        });
        return;
      }

      if (status === "loaded" && isExpired) {
        destroy();
        load();
      } else if (status === "idle" || status === "closed") {
        load();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [canOperate, status, show, destroy, load, adUnitId]);
}
