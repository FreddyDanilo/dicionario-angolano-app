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
import { AppState } from "react-native";
import { useInterstitialAd } from "react-native-google-mobile-ads";

import {
  buildAdRequestOptions,
  getInterstitialCascadeUnitIds,
} from "@/constants/ads";
import { useLanguage } from "@/context/language-context";
import { useMonetization } from "@/context/monetization-context";
import { useNetworkStatus } from "@/hooks/use-network-status";
import {
  getAdFreeUntil,
  subscribeAdFreeSession,
} from "@/services/ad-free-session";
import { AnalyticsService } from "@/services/analytics";
import { markAdDeliveryHealthy } from "@/services/network-status";
import {
  getRemoteAdsConfig,
  subscribeRemoteAdsConfig,
} from "@/services/remote-config-sync";
import {
  classifyAdError,
  extractAdSourceName,
  toValueMicros,
  type AdConnectionType,
  type AdFloorTier,
  type AdGateReason,
} from "@/utils/ad-error-classifier";

const DEFAULT_INTERSTITIAL_SURFACE = "word_navigation";

/** Single foreground network-error retry delay (ms). */
const NETWORK_RETRY_DELAY_MS = 10_000;

/** Maximum number of network-error retries per interstitial demand cycle. */
const MAX_NETWORK_RETRIES = 1;

/** Cooldown (ms) after all cascade tiers return no-fill. */
export const INTERSTITIAL_NO_FILL_COOLDOWN_MS = 30_000;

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
 * Consumed through {@link useAds}.
 */
interface AdsContextType {
  /** Preloads an interstitial once the user demonstrates engaged intent. */
  prepareInterstitial: (surface?: string) => boolean;
  /**
   * Shows an interstitial when one is loaded and the cooldown allows it.
   *
   * @param surface Logical placement surface (default `"word_navigation"`).
   * @returns `true` when the ad was shown immediately.
   */
  playInterstitial: (surface?: string) => boolean;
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
  /** Whether the current load cycle exhausted retries. */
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
 * Loads and shows interstitials with a 2-tier High-Floor -> All-Prices cascade,
 * honouring the consent gate, connectivity, per-session cap, 30s no-fill
 * cooldown, and remote-configurable display cooldown.
 *
 * - Demand-driven only: never auto-loads on startup or on network resume.
 * - Eliminates background retry loops (at most 1 foreground network retry).
 * - Cascades automatically from High Floor (index 0) to All Prices (index 1)
 *   on `no-fill` without triggering cooldown, and resets to index 0 on close.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
export const AdsProvider = ({ children }: { children: ReactNode }) => {
  const { isAdSdkReady, consent } = useMonetization();
  const { canRequestAds, personalizedAdsAllowed } = consent;
  const { locale } = useLanguage();
  const {
    isOnline,
    connectionType = "unknown",
    refresh: refreshNetwork,
  } = useNetworkStatus();

  /** Ad requests are only allowed once connectivity is positively confirmed. */
  const isOnlineNow = isOnline === true;

  const [remoteConfig, setRemoteConfig] = useState(() => getRemoteAdsConfig());
  const [tierIndex, setTierIndex] = useState(0);
  const [networkRetryCount, setNetworkRetryCount] = useState(0);
  const [lastInterstitialShowTime, setLastInterstitialShowTime] = useState(0);
  const [sessionShownCount, setSessionShownCount] = useState(0);
  const [adFreeUntil, setAdFreeUntil] = useState<number>(() => getAdFreeUntil());
  const [now, setNow] = useState(() => Date.now());

  const minInterstitialInterval = remoteConfig.interstitialCooldownMs;
  const adFreeRemainingMs = Math.max(0, adFreeUntil - now);
  const isAdFreeActive = adFreeRemainingMs > 0;

  /** Synchronous mirror of `sessionShownCount` to enforce the cap within the same tick. */
  const sessionShownCountRef = useRef(0);
  /** Timestamp (ms) at which the current creative finished loading. */
  const loadTimeRef = useRef(0);
  /** Timestamp (ms) at which the current load request was dispatched. */
  const requestStartedAtRef = useRef(0);
  /** Guards callbacks that outlive the component. */
  const isMountedRef = useRef(true);
  /** Tracks the last connectivity verdict so reconnects reset retry counters without auto-loading. */
  const wasOnlineRef = useRef(isOnlineNow);
  /** Timestamp (ms) of the last connectivity probe triggered by a load failure. */
  const lastErrorRecheckRef = useRef(0);
  /** Prevents duplicate `ad_loaded` events for the same loaded state. */
  const lastLoadedLoggedRef = useRef(false);
  /** Timestamp (ms) until which new interstitial requests are suppressed after terminal no-fill. */
  const noFillCooldownUntilRef = useRef(0);
  /** Active placement surface for the current load/show cycle. */
  const activeSurfaceRef = useRef<string>(DEFAULT_INTERSTITIAL_SURFACE);
  /** Flag set when cascading from High Floor to All Prices so the next unit loads immediately. */
  const pendingCascadeLoadRef = useRef(false);

  const cascadeUnitIds = useMemo(
    () => getInterstitialCascadeUnitIds(),
    // Recompute if remote config toggles `enableHighFloorCascade`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [remoteConfig.enableHighFloorCascade]
  );

  const clampedTierIndex = Math.min(
    tierIndex,
    Math.max(0, cascadeUnitIds.length - 1)
  );
  const adUnitId = cascadeUnitIds[clampedTierIndex] ?? "";
  const floorTier: AdFloorTier =
    cascadeUnitIds.length > 1 && clampedTierIndex === 0
      ? "high_floor"
      : "all_prices";

  const requestOptions = useMemo(
    () =>
      buildAdRequestOptions({
        personalizedAdsAllowed,
        locale,
      }),
    [personalizedAdsAllowed, locale]
  );

  const { status, error, load, show, destroy, revenue } = useInterstitialAd({
    adUnitId,
    requestOptions,
    autoLoad: false,
  });

  const dispatchLoad = useCallback(
    (surface?: string) => {
      if (surface) {
        activeSurfaceRef.current = surface;
      }
      requestStartedAtRef.current = Date.now();
      lastLoadedLoggedRef.current = false;
      AnalyticsService.logAdRequest({
        format: "interstitial",
        surface: activeSurfaceRef.current,
        connectionType,
        personalized: personalizedAdsAllowed,
      });
      load();
    },
    [connectionType, personalizedAdsAllowed, load]
  );

  const reload = useCallback(
    (surface?: string) => {
      destroy();
      dispatchLoad(surface);
    },
    [destroy, dispatchLoad]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /** Subscribe to remote config updates. */
  useEffect(() => {
    return subscribeRemoteAdsConfig((next) => {
      setRemoteConfig(next);
    });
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

  /** Trigger the All-Prices tier load immediately after cascading from High Floor. */
  useEffect(() => {
    if (!pendingCascadeLoadRef.current) return;
    if (status !== "idle") return;
    if (!isOnlineNow || !canRequestAds || isAdFreeActive) {
      pendingCascadeLoadRef.current = false;
      return;
    }

    pendingCascadeLoadRef.current = false;
    dispatchLoad();
  }, [status, tierIndex, isOnlineNow, canRequestAds, isAdFreeActive, dispatchLoad]);

  /**
   * Handles load failures and High-Floor -> All-Prices cascade.
   *
   * - `no-fill` on High Floor cascades silently to All Prices without cooldown.
   * - `no-fill` on the final tier sets a 30s no-fill cooldown (no background retry loop).
   * - `error` logs failure telemetry and allows at most 1 foreground retry.
   */
  const lastFailedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (status !== "error" && status !== "no-fill") {
      lastFailedKeyRef.current = null;
      return;
    }

    const failKey = `${status}:${clampedTierIndex}:${adUnitId}`;
    if (lastFailedKeyRef.current === failKey) return;
    lastFailedKeyRef.current = failKey;

    const classified = classifyAdError(error, status);
    const isNoFill =
      status === "no-fill" ||
      classified.reason === "no_fill" ||
      classified.reason === "mediation_no_fill";

    // Cascade from High Floor (tier 0) -> All Prices (tier 1) on no-fill.
    if (isNoFill && clampedTierIndex + 1 < cascadeUnitIds.length) {
      pendingCascadeLoadRef.current = true;
      const timer = setTimeout(() => {
        if (isMountedRef.current) {
          setTierIndex(clampedTierIndex + 1);
        }
      }, 0);
      return () => clearTimeout(timer);
    }

    if (isNoFill) {
      noFillCooldownUntilRef.current =
        Date.now() + INTERSTITIAL_NO_FILL_COOLDOWN_MS;
    }

    const latencyMs = requestStartedAtRef.current
      ? Date.now() - requestStartedAtRef.current
      : 0;
    AnalyticsService.logEvent("interstitial_failed", {
      reason: status,
      retry_count: networkRetryCount,
    });
    AnalyticsService.logAdLoadFailed({
      format: "interstitial",
      surface: activeSurfaceRef.current,
      failureReason: classified.reason,
      errorCode: classified.errorCode,
      latencyMs,
      connectionType,
      personalized: personalizedAdsAllowed,
    });
  }, [
    status,
    error,
    clampedTierIndex,
    adUnitId,
    cascadeUnitIds.length,
    networkRetryCount,
    connectionType,
    personalizedAdsAllowed,
  ]);

  /** Reset cascade tier to High Floor (0) after an interstitial closes. */
  useEffect(() => {
    if (status !== "closed") return undefined;
    const timer = setTimeout(() => {
      if (!isMountedRef.current) return;
      setTierIndex(0);
      setNetworkRetryCount(0);
    }, 0);
    return () => clearTimeout(timer);
  }, [status]);

  /** Reports impression-level revenue once per paid event using `paid_ad_impression`. */
  const lastRevenueKey = useRef<string | null>(null);
  useEffect(() => {
    if (!revenue) return;

    const key =
      revenue.responseInfo?.responseId ?? `${revenue.value}:${revenue.currency}`;
    if (lastRevenueKey.current === key) return;

    lastRevenueKey.current = key;
    AnalyticsService.logPaidAdImpression({
      valueMicros: toValueMicros(revenue),
      currency: revenue.currency,
      format: "interstitial",
      surface: activeSurfaceRef.current,
      adSource: extractAdSourceName(revenue.responseInfo),
      floorTier,
      personalized: personalizedAdsAllowed,
      adUnitId,
    });
  }, [revenue, adUnitId, floorTier, personalizedAdsAllowed]);

  /** Records a fresh fill as proof that connectivity and delivery work. */
  useEffect(() => {
    if (status !== "loaded") {
      lastLoadedLoggedRef.current = false;
      return;
    }

    const loadedAt = Date.now();
    loadTimeRef.current = loadedAt;
    noFillCooldownUntilRef.current = 0;
    markAdDeliveryHealthy();

    if (!lastLoadedLoggedRef.current) {
      lastLoadedLoggedRef.current = true;
      const latencyMs = requestStartedAtRef.current
        ? loadedAt - requestStartedAtRef.current
        : 0;
      AnalyticsService.logAdLoaded({
        format: "interstitial",
        surface: activeSurfaceRef.current,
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
    if (timestamp - lastErrorRecheckRef.current < ERROR_RECHECK_COOLDOWN_MS) {
      return;
    }

    lastErrorRecheckRef.current = timestamp;
    void refreshNetwork(true);
  }, [status, refreshNetwork]);

  /** Keeps the cooldown moving only while it is active, then clears the timer. */
  useEffect(() => {
    if (!lastInterstitialShowTime) return;
    const end = lastInterstitialShowTime + minInterstitialInterval;
    if (Date.now() >= end) return;

    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= end) {
        clearInterval(interval);
      }
    }, COOLDOWN_TICK);
    return () => clearInterval(interval);
  }, [lastInterstitialShowTime, minInterstitialInterval]);

  /**
   * Preloads a single interstitial on demand when the user actively navigates
   * or nears quiz round completion.
   */
  const prepareInterstitial = useCallback(
    (surface: string = DEFAULT_INTERSTITIAL_SURFACE): boolean => {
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
          surface,
          gateReason,
          connectionType,
          personalized: personalizedAdsAllowed,
        });
        return false;
      }
      if (sessionShownCountRef.current >= MAX_INTERSTITIALS_PER_SESSION) {
        AnalyticsService.logAdGateBlocked({
          format: "interstitial",
          surface,
          gateReason: "session_cap",
          connectionType,
          personalized: personalizedAdsAllowed,
        });
        return false;
      }
      if (Date.now() < noFillCooldownUntilRef.current) {
        AnalyticsService.logAdGateBlocked({
          format: "interstitial",
          surface,
          gateReason: "no_fill_cooldown",
          connectionType,
          personalized: personalizedAdsAllowed,
        });
        return false;
      }
      if (status === "loading" || status === "loaded" || status === "showing") {
        return false;
      }
      setTierIndex(0);
      setNetworkRetryCount(0);
      dispatchLoad(surface);
      AnalyticsService.logEvent("interstitial_prepared", { trigger: surface });
      return true;
    },
    [
      isAdSdkReady,
      canRequestAds,
      isOnlineNow,
      isAdFreeActive,
      status,
      connectionType,
      personalizedAdsAllowed,
      dispatchLoad,
    ]
  );

  /**
   * Allows at most 1 foreground retry after a real network error (never on no-fill
   * and never while backgrounded).
   */
  useEffect(() => {
    if (status !== "error") return;
    if (!isOnlineNow || isAdFreeActive) return;
    if (networkRetryCount >= MAX_NETWORK_RETRIES) return;
    if (AppState.currentState !== "active") return;

    const classified = classifyAdError(error, status);
    if (
      classified.reason === "no_fill" ||
      classified.reason === "mediation_no_fill"
    ) {
      return;
    }

    const timeout = setTimeout(() => {
      if (!isMountedRef.current || AppState.currentState !== "active") return;

      setNetworkRetryCount((previous) => previous + 1);
      dispatchLoad();
    }, NETWORK_RETRY_DELAY_MS);

    return () => clearTimeout(timeout);
  }, [status, error, networkRetryCount, isOnlineNow, isAdFreeActive, dispatchLoad]);

  /**
   * Resets retry counters on connectivity recovery WITHOUT firing a speculative
   * auto-load (prevents Show Rate drops on every background -> foreground resume).
   */
  useEffect(() => {
    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnlineNow;

    if (!isOnlineNow || wasOnline) return;

    setNetworkRetryCount(0);
    setTierIndex(0);
  }, [isOnlineNow]);

  const adCooldownRemaining = lastInterstitialShowTime
    ? Math.max(0, lastInterstitialShowTime + minInterstitialInterval - now)
    : 0;

  const playInterstitial = useCallback(
    (surface: string = DEFAULT_INTERSTITIAL_SURFACE): boolean => {
      if (!isMountedRef.current) return false;

      if (!isAdSdkReady || !canRequestAds || isAdFreeActive) {
        const gateReason: AdGateReason = isAdFreeActive
          ? "ad_free_active"
          : !isAdSdkReady
            ? "sdk_not_ready"
            : "consent_pending";
        AnalyticsService.logAdGateBlocked({
          format: "interstitial",
          surface,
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
          surface,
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
          surface,
          gateReason: "cooldown",
          connectionType,
          personalized: personalizedAdsAllowed,
        });
        return false;
      }

      const currentTs = Date.now();
      const isExpired = currentTs - loadTimeRef.current > AD_EXPIRATION_TIME;

      if (status === "loaded" && !isExpired) {
        const adAgeMs = loadTimeRef.current
          ? currentTs - loadTimeRef.current
          : 0;
        activeSurfaceRef.current = surface;
        try {
          show();
        } catch {
          AnalyticsService.logAdShowFailed({
            format: "interstitial",
            surface,
            failureReason: "show_exception",
          });
          return false;
        }

        AnalyticsService.logEvent("interstitial_shown", { ad_unit: adUnitId });
        AnalyticsService.logAdShown({
          format: "interstitial",
          surface,
          wasFallback: floorTier === "all_prices" && cascadeUnitIds.length > 1,
          adAgeMs,
        });

        sessionShownCountRef.current += 1;
        setSessionShownCount(sessionShownCountRef.current);

        setLastInterstitialShowTime(currentTs);
        setNow(currentTs);
        setNetworkRetryCount(0);
        setTierIndex(0);
        return true;
      }

      /** Showing a loaded creative is safe offline; requesting one is not. */
      if (!isOnlineNow) {
        AnalyticsService.logAdGateBlocked({
          format: "interstitial",
          surface,
          gateReason: "offline",
          connectionType,
          personalized: personalizedAdsAllowed,
        });
        return false;
      }

      if (Date.now() < noFillCooldownUntilRef.current) {
        AnalyticsService.logAdGateBlocked({
          format: "interstitial",
          surface,
          gateReason: "no_fill_cooldown",
          connectionType,
          personalized: personalizedAdsAllowed,
        });
        return false;
      }

      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface,
        gateReason: status === "loaded" ? "expired" : "not_preloaded",
        connectionType,
        personalized: personalizedAdsAllowed,
      });

      setTierIndex(0);
      setNetworkRetryCount(0);
      if (status === "loaded") {
        reload(surface);
      } else {
        dispatchLoad(surface);
      }

      return false;
    },
    [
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
      floorTier,
      cascadeUnitIds.length,
      connectionType,
      personalizedAdsAllowed,
    ]
  );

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
      minInterstitialInterval,
      interstitialLoadFailed:
        status === "error" && networkRetryCount >= MAX_NETWORK_RETRIES,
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
      minInterstitialInterval,
      networkRetryCount,
      adCooldownRemaining,
      isOnline,
      connectionType,
      isAdFreeActive,
      adFreeRemainingMs,
    ]
  );

  return (
    <AdsContext.Provider value={contextValue}>{children}</AdsContext.Provider>
  );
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
