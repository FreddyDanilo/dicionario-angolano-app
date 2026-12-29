import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";
import { useInterstitialAd } from "react-native-google-mobile-ads";

import { buildAdRequestOptions, getInterstitialAdUnitId } from "@/constants/ads";
import { useMonetization } from "@/context/monetization-context";
import { useAppOpenAd } from "@/hooks/use-app-open-ad";
import { useNetworkStatus } from "@/hooks/use-network-status";
import {
  getAdFreeUntil,
  subscribeAdFreeSession,
} from "@/services/ad-free-session";
import { AnalyticsService } from "@/services/analytics";
import { markAdDeliveryHealthy } from "@/services/network-status";
import {
  classifyAdError,
  type AdConnectionType,
  type AdGateReason,
} from "@/utils/ad-error-classifier";

const INTERSTITIAL_SURFACE = "word_navigation";

/** Backoff delays (ms) before each retry attempt, indexed by retry count. */
const RETRY_DELAYS = [10_000, 30_000, 60_000, 120_000] as const;

/** Minimum time (ms) between two interstitial displays. */
const MIN_INTERVAL_BETWEEN_INTERSTITIALS = 60_000;

/** Ad expiration time (50 minutes; AdMob expires creatives after 60). */
const AD_EXPIRATION_TIME = 50 * 60 * 1000;

/** How often (ms) the remaining cooldown is recomputed. */
const COOLDOWN_TICK = 1_000;

/** Maximum number of interstitials shown within a single app session. */
export const MAX_INTERSTITIALS_PER_SESSION = 6;

/** Cooldown (ms) before an ad failure triggers another connectivity probe. */
const ERROR_RECHECK_COOLDOWN_MS = 15_000;

/**
 * Interstitial state exposed to the app.
 *
 * Consumed through {@link useAds}. Only `playInterstitial` is needed by the
 * current screens; the remaining fields exist for UI feedback.
 */
interface AdsContextType {
  /** Preloads an interstitial once the user demonstrates engaged browsing intent. */
  prepareInterstitial: () => boolean;
  /**
   * Shows an interstitial when one is loaded and the cooldown allows it.
   *
   * @returns `true` when the ad was shown immediately.
   */
  playInterstitial: () => boolean;
  /** Whether a creative is being requested. */
  isInterstitialLoading: boolean;
  /** Whether a creative is loaded and the cooldown has elapsed. */
  isInterstitialReady: boolean;
  /** Whether the user already dismissed the last interstitial. */
  isInterstitialClosed: boolean;
  /** Timestamp (ms) of the last interstitial shown in this session. */
  lastInterstitialShowTime: number;
  /** Configured minimum interval (ms) between interstitials. */
  minInterstitialInterval: number;
  /** Whether every configured retry attempt already failed. */
  interstitialLoadFailed: boolean;
  /** Remaining cooldown (ms) before another interstitial may be shown. */
  adCooldownRemaining: number;
  /** Whether the device is known to be offline; ad requests are paused. */
  isOffline: boolean;
  /** Canonical OS network connection type for ad health telemetry. */
  connectionType: AdConnectionType;
  /** Whether the user is currently in a rewarded 1-hour ad-free session. */
  isAdFreeActive: boolean;
  /** Remaining milliseconds in the current ad-free session (`0` when inactive). */
  adFreeRemainingMs: number;
}

/**
 * Context object read by {@link useAds}; `undefined` until a provider mounts.
 */
const AdsContext = createContext<AdsContextType | undefined>(undefined);

/**
 * Loads and shows interstitials, honouring the consent gate, connectivity and a
 * 60 second cooldown between displays.
 *
 * Owns the interstitial status the consumer hook exposes: load/retry state,
 * creative expiry and the cooldown timestamp.
 *
 * The SDK hook owns the load lifecycle: `autoLoad` only turns true when the SDK
 * is ready, consent allows ads and connectivity is confirmed, and the ad unit is
 * rotated per retry attempt so a unit with no fill is replaced by the next.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
export const AdsProvider = ({ children }: { children: ReactNode }) => {
  const { isAdSdkReady, consent } = useMonetization();
  const { canRequestAds, personalizedAdsAllowed } = consent;
  const {
    isOnline,
    connectionType = "unknown",
    refresh: refreshNetwork,
  } = useNetworkStatus();

  /** Ad requests are only allowed once connectivity is positively confirmed. */
  const isOnlineNow = isOnline === true;

  const [retryCount, setRetryCount] = useState(0);
  const [lastInterstitialShowTime, setLastInterstitialShowTime] = useState(0);
  const [sessionShownCount, setSessionShownCount] = useState(0);
  const [adFreeUntil, setAdFreeUntil] = useState<number>(() => getAdFreeUntil());
  const [now, setNow] = useState(() => Date.now());

  const adFreeRemainingMs = Math.max(0, adFreeUntil - now);
  const isAdFreeActive = adFreeRemainingMs > 0;

  useAppOpenAd({ isAdFreeActive });

  /** Synchronous mirror of `sessionShownCount` to enforce the cap within the same tick. */
  const sessionShownCountRef = useRef(0);
  /** Timestamp (ms) at which the current creative finished loading. */
  const loadTimeRef = useRef(0);
  /** Timestamp (ms) at which the current load request was dispatched. */
  const requestStartedAtRef = useRef(0);
  /** Guards callbacks that outlive the component. */
  const isMountedRef = useRef(true);
  /** Tracks the last connectivity verdict so a reconnect can restart the backoff. */
  const wasOnlineRef = useRef(isOnlineNow);
  /** Timestamp (ms) of the last connectivity probe triggered by a load failure. */
  const lastErrorRecheckRef = useRef(0);
  /** Prevents duplicate `ad_loaded` events for the same loaded state. */
  const lastLoadedLoggedRef = useRef(false);

  const adUnitId = useMemo(() => getInterstitialAdUnitId(retryCount), [retryCount]);

  const requestOptions = useMemo(
    () => buildAdRequestOptions({ personalizedAdsAllowed }),
    [personalizedAdsAllowed]
  );

  const { status, error, load, show, destroy, revenue } = useInterstitialAd({
    adUnitId,
    requestOptions,
    /**
     * Demand-driven preload: avoid cold-launch autoLoad so short 1-word sessions
     * never burn unused impressions and tank Show Rate.
     */
    autoLoad: false,
  });

  const dispatchLoad = useCallback(() => {
    requestStartedAtRef.current = Date.now();
    lastLoadedLoggedRef.current = false;
    AnalyticsService.logAdRequest({
      format: "interstitial",
      surface: INTERSTITIAL_SURFACE,
      connectionType,
      personalized: personalizedAdsAllowed,
    });
    load();
  }, [connectionType, personalizedAdsAllowed, load]);

  /**
   * Replaces the current creative with a fresh one.
   *
   * `load()` is a no-op while the hook still holds a loaded ad, so an expired
   * fill has to be destroyed first.
   */
  const reload = useCallback(() => {
    destroy();
    dispatchLoad();
  }, [destroy, dispatchLoad]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /** Subscribe to rewarded ad-free session updates. */
  useEffect(() => {
    return subscribeAdFreeSession((until) => {
      setAdFreeUntil(until);
      setNow(Date.now());
    });
  }, []);

  /** Keep remaining ad-free time fresh and clear automatically on expiry. */
  useEffect(() => {
    if (adFreeUntil <= Date.now()) return;

    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= adFreeUntil) {
        clearInterval(interval);
      }
    }, 15_000);

    return () => clearInterval(interval);
  }, [adFreeUntil]);

  /** Reports load failures once per status, with the retry count and canonical telemetry. */
  const lastFailedStatus = useRef<string | null>(null);
  useEffect(() => {
    if (status !== "error" && status !== "no-fill") {
      lastFailedStatus.current = null;
      return;
    }
    if (lastFailedStatus.current === status) return;

    lastFailedStatus.current = status;
    const classified = classifyAdError(error, status);
    const latencyMs = requestStartedAtRef.current
      ? Date.now() - requestStartedAtRef.current
      : 0;
    AnalyticsService.logEvent("interstitial_failed", {
      reason: status,
      retry_count: retryCount,
    });
    AnalyticsService.logAdLoadFailed({
      format: "interstitial",
      surface: INTERSTITIAL_SURFACE,
      failureReason: classified.reason,
      errorCode: classified.errorCode,
      latencyMs,
      connectionType,
      personalized: personalizedAdsAllowed,
    });
  }, [status, error, retryCount, connectionType, personalizedAdsAllowed]);

  /** Reports impression-level revenue once per paid event. */
  const lastRevenueKey = useRef<string | null>(null);
  useEffect(() => {
    if (!revenue) return;

    const key =
      revenue.responseInfo?.responseId ?? `${revenue.value}:${revenue.currency}`;
    if (lastRevenueKey.current === key) return;

    lastRevenueKey.current = key;
    AnalyticsService.logEvent("ad_impression", {
      value: revenue.value,
      currency: revenue.currency,
      precision: revenue.precision,
      ad_format: "interstitial",
      ad_unit_id: adUnitId,
      ad_platform: Platform.OS,
    });
  }, [revenue, adUnitId]);

  /** Records a fresh fill as proof that connectivity and delivery work. */
  useEffect(() => {
    if (status !== "loaded") {
      lastLoadedLoggedRef.current = false;
      return;
    }

    const loadedAt = Date.now();
    loadTimeRef.current = loadedAt;
    markAdDeliveryHealthy();

    if (!lastLoadedLoggedRef.current) {
      lastLoadedLoggedRef.current = true;
      const latencyMs = requestStartedAtRef.current
        ? loadedAt - requestStartedAtRef.current
        : 0;
      AnalyticsService.logAdLoaded({
        format: "interstitial",
        surface: INTERSTITIAL_SURFACE,
        latencyMs,
        loadOrigin: "fresh",
        connectionType,
      });
    }
  }, [status, connectionType]);

  /** Re-checks connectivity after a real AdMob failure (not a routine no-fill). */
  useEffect(() => {
    if (status !== "error") return;

    const timestamp = Date.now();
    if (timestamp - lastErrorRecheckRef.current < ERROR_RECHECK_COOLDOWN_MS) return;

    lastErrorRecheckRef.current = timestamp;
    void refreshNetwork(true);
  }, [status, refreshNetwork]);

  /** Keeps the cooldown moving only while it is active, then clears the timer. */
  useEffect(() => {
    if (!lastInterstitialShowTime) return;
    const end = lastInterstitialShowTime + MIN_INTERVAL_BETWEEN_INTERSTITIALS;
    if (Date.now() >= end) return;

    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= end) {
        clearInterval(interval);
      }
    }, COOLDOWN_TICK);
    return () => clearInterval(interval);
  }, [lastInterstitialShowTime]);

  /**
   * Preloads a single interstitial on demand when the user actively browses words.
   * No-op when offline, unconsented, already loading/loaded, or inside cooldown.
   */
  const prepareInterstitial = useCallback((): boolean => {
    if (!isMountedRef.current) {
      return false;
    }
    if (!isAdSdkReady || !canRequestAds || !isOnlineNow || isAdFreeActive) {
      const gateReason: AdGateReason = isAdFreeActive
        ? "ad_free_active"
        : !isOnlineNow
          ? "offline"
          : !isAdSdkReady
            ? "sdk_not_ready"
            : "consent_pending";
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: INTERSTITIAL_SURFACE,
        gateReason,
        connectionType,
        personalized: personalizedAdsAllowed,
      });
      return false;
    }
    if (sessionShownCountRef.current >= MAX_INTERSTITIALS_PER_SESSION) {
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: INTERSTITIAL_SURFACE,
        gateReason: "session_cap",
        connectionType,
        personalized: personalizedAdsAllowed,
      });
      return false;
    }
    if (status === "loading" || status === "loaded" || status === "showing") {
      return false;
    }
    dispatchLoad();
    AnalyticsService.logEvent("interstitial_prepared", { trigger: "word_browse" });
    return true;
  }, [
    isAdSdkReady,
    canRequestAds,
    isOnlineNow,
    isAdFreeActive,
    status,
    connectionType,
    personalizedAdsAllowed,
    dispatchLoad,
  ]);

  /**
   * Retries a failed load with backoff, only while online.
   *
   * `retryCount` alone does not restart the request: with a single ad unit the
   * id never changes, so the retry has to call `load()` explicitly.
   */
  useEffect(() => {
    if (status !== "error" && status !== "no-fill") return;
    if (!isOnlineNow || isAdFreeActive) return;
    if (retryCount >= RETRY_DELAYS.length) return;

    const delay = RETRY_DELAYS[Math.min(retryCount, RETRY_DELAYS.length - 1)];
    const timeout = setTimeout(() => {
      if (!isMountedRef.current) return;

      setRetryCount((previous) => previous + 1);
      dispatchLoad();
    }, delay);

    return () => clearTimeout(timeout);
  }, [status, retryCount, isOnlineNow, isAdFreeActive, dispatchLoad]);

  /** Restarts the backoff and retries as soon as connectivity returns. */
  useEffect(() => {
    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnlineNow;

    if (!isOnlineNow || wasOnline || isAdFreeActive) return;

    setRetryCount(0);

    if (status === "error" || status === "no-fill") {
      dispatchLoad();
    }
  }, [isOnlineNow, isAdFreeActive, status, dispatchLoad]);

  /**
   * Replaces a loaded-but-expired creative once connectivity is available.
   *
   * This covers a resume from background (the hook reports `null` while
   * backgrounded) and a reconnect, without requesting anything offline.
   */
  useEffect(() => {
    if (!isOnlineNow || !canRequestAds || isAdFreeActive) return;
    if (status !== "loaded") return;
    if (Date.now() - loadTimeRef.current <= AD_EXPIRATION_TIME) return;

    reload();
  }, [isOnlineNow, canRequestAds, isAdFreeActive, status, reload]);

  const adCooldownRemaining = lastInterstitialShowTime
    ? Math.max(0, lastInterstitialShowTime + MIN_INTERVAL_BETWEEN_INTERSTITIALS - now)
    : 0;

  const playInterstitial = useCallback((): boolean => {
    if (!isMountedRef.current) return false;

    if (!isAdSdkReady || !canRequestAds || isAdFreeActive) {
      const gateReason: AdGateReason = isAdFreeActive
        ? "ad_free_active"
        : !isAdSdkReady
          ? "sdk_not_ready"
          : "consent_pending";
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: INTERSTITIAL_SURFACE,
        gateReason,
        connectionType,
        personalized: personalizedAdsAllowed,
      });
      return false;
    }

    if (sessionShownCountRef.current >= MAX_INTERSTITIALS_PER_SESSION) {
      AnalyticsService.logEvent("interstitial_skipped_session_cap", {
        shown_count: sessionShownCountRef.current,
        cap: MAX_INTERSTITIALS_PER_SESSION,
      });
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: INTERSTITIAL_SURFACE,
        gateReason: "session_cap",
        connectionType,
        personalized: personalizedAdsAllowed,
      });
      return false;
    }

    if (adCooldownRemaining > 0) {
      AnalyticsService.logEvent("interstitial_skipped_cooldown", {
        remaining_ms: adCooldownRemaining,
      });
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: INTERSTITIAL_SURFACE,
        gateReason: "cooldown",
        connectionType,
        personalized: personalizedAdsAllowed,
      });
      return false;
    }

    const currentTs = Date.now();
    const isExpired = currentTs - loadTimeRef.current > AD_EXPIRATION_TIME;

    if (status === "loaded" && !isExpired) {
      const adAgeMs = loadTimeRef.current ? currentTs - loadTimeRef.current : 0;
      try {
        show();
      } catch {
        AnalyticsService.logAdShowFailed({
          format: "interstitial",
          surface: INTERSTITIAL_SURFACE,
          failureReason: "show_exception",
        });
        return false;
      }

      AnalyticsService.logEvent("interstitial_shown", { ad_unit: adUnitId });
      AnalyticsService.logAdShown({
        format: "interstitial",
        surface: INTERSTITIAL_SURFACE,
        wasFallback: false,
        adAgeMs,
      });

      sessionShownCountRef.current += 1;
      setSessionShownCount(sessionShownCountRef.current);

      setLastInterstitialShowTime(currentTs);
      setNow(currentTs);
      setRetryCount(0);
      return true;
    }

    /** Showing a loaded creative is safe offline; requesting one is not. */
    if (!isOnlineNow) {
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: INTERSTITIAL_SURFACE,
        gateReason: "offline",
        connectionType,
        personalized: personalizedAdsAllowed,
      });
      return false;
    }

    AnalyticsService.logAdGateBlocked({
      format: "interstitial",
      surface: INTERSTITIAL_SURFACE,
      gateReason: status === "loaded" ? "expired" : "not_preloaded",
      connectionType,
      personalized: personalizedAdsAllowed,
    });

    if (status === "loaded") {
      reload();
    } else {
      dispatchLoad();
    }

    return false;
  }, [
    isAdSdkReady,
    canRequestAds,
    isAdFreeActive,
    adCooldownRemaining,
    status,
    dispatchLoad,
    reload,
    show,
    isOnlineNow,
    adUnitId,
    connectionType,
    personalizedAdsAllowed,
  ]);

  const contextValue = useMemo(
    () => ({
      prepareInterstitial,
      playInterstitial,
      isInterstitialLoading: status === "loading",
      isInterstitialReady:
        !isAdFreeActive &&
        status === "loaded" &&
        adCooldownRemaining === 0 &&
        sessionShownCount < MAX_INTERSTITIALS_PER_SESSION,
      isInterstitialClosed: status === "closed",
      lastInterstitialShowTime,
      minInterstitialInterval: MIN_INTERVAL_BETWEEN_INTERSTITIALS,
      interstitialLoadFailed: status === "error" && retryCount >= RETRY_DELAYS.length,
      adCooldownRemaining,
      isOffline: isOnline === false,
      connectionType,
      isAdFreeActive,
      adFreeRemainingMs,
    }),
    [
      prepareInterstitial,
      playInterstitial,
      status,
      sessionShownCount,
      lastInterstitialShowTime,
      retryCount,
      adCooldownRemaining,
      isOnline,
      connectionType,
      isAdFreeActive,
      adFreeRemainingMs,
    ]
  );

  return <AdsContext.Provider value={contextValue}>{children}</AdsContext.Provider>;
};

/**
 * Reads the interstitial state.
 *
 * @returns The interstitial API exposed by {@link AdsProvider}.
 * @throws When used outside of {@link AdsProvider}.
 */
export const useAds = (): AdsContextType => {
  const context = useContext(AdsContext);
  if (!context) {
    throw new Error("useAds must be used within an AdsProvider");
  }
  return context;
};
