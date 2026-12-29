import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import {
  useRewardedAd,
  useRewardedInterstitialAd,
} from "react-native-google-mobile-ads";

import {
  REWARDED_FALLBACK_TIMEOUT_MS,
  REWARDED_PRIMARY_TIMEOUT_MS,
  buildAdRequestOptions,
  getRewardedAdUnitId,
  getRewardedInterstitialAdUnitId,
} from "@/constants/ads";
import { useAds } from "@/context/ads-context";
import { useMonetization } from "@/context/monetization-context";
import { AnalyticsService } from "@/services/analytics";
import {
  AD_FREE_DURATION_MS,
  grantAdFreeSession,
} from "@/services/ad-free-session";
import {
  classifyAdError,
  type AdConnectionType,
  type AdGateReason,
} from "@/utils/ad-error-classifier";

type AttemptStage = "idle" | "primary" | "fallback";

/** Return shape of {@link useRewardedAdFree}. */
export interface UseRewardedAdFreeResult {
  /** Whether a rewarded or fallback rewarded-interstitial ad unit is usable. */
  isRewardedAvailable: boolean;
  /** Whether an ad-free session is currently active. */
  isAdFreeActive: boolean;
  /** Remaining milliseconds in the active ad-free session (`0` when inactive). */
  adFreeRemainingMs: number;
  /** Whether a rewarded or fallback rewarded-interstitial ad is currently loading. */
  isLoading: boolean;
  /** Whether a rewarded or fallback creative is loaded and ready to display immediately. */
  isReady: boolean;
  /** Starts a rewarded ad flow that grants 60 minutes without ads on completion. */
  watchAdForAdFree: () => boolean;
  /** Starts a rewarded ad flow that invokes `onEarned` once the reward is granted. */
  watchAdForReward: (
    onEarned: () => void,
    surface?: "ad_free_1h" | "quiz_hint"
  ) => boolean;
  /** Cancels any pending load/show attempt cleanly (e.g. modal close or background). */
  cancelPending: () => void;
}

/**
 * Manages rewarded ads for the 1-hour ad-free mode and optional quiz hints,
 * with a policy-safe Tier 1 (`Rewarded`, 5s timeout) -> Tier 2
 * (`Rewarded Interstitial`, 5s timeout) automatic fallback cascade.
 *
 * - Both tiers use Google AdMob Network exclusively (no Meta Audience Network).
 * - Protects active Tier 2 attempts from stale Tier 1 errors via `stageRef`.
 * - Cancels pending show attempts immediately on unmount or app backgrounding.
 * - Reports all 6 canonical ad health events plus fallback and revenue telemetry.
 *
 * @returns Rewarded ad state and triggers.
 */
export function useRewardedAdFree(): UseRewardedAdFreeResult {
  const { isAdSdkReady, consent } = useMonetization();
  const { canRequestAds, personalizedAdsAllowed } = consent;
  const {
    isOffline,
    isAdFreeActive,
    adFreeRemainingMs,
    connectionType = "unknown",
  } = useAds();

  const primaryAdUnitId = useMemo(() => getRewardedAdUnitId(), []);
  const fallbackAdUnitId = useMemo(() => getRewardedInterstitialAdUnitId(), []);

  const hasAnyUnit = Boolean(primaryAdUnitId || fallbackAdUnitId);
  const isRewardedAvailable =
    hasAnyUnit && isAdSdkReady && canRequestAds && !isOffline;

  const requestOptions = useMemo(
    () => buildAdRequestOptions({ personalizedAdsAllowed }),
    [personalizedAdsAllowed]
  );

  const primary = useRewardedAd({
    adUnitId: isRewardedAvailable && primaryAdUnitId ? primaryAdUnitId : null,
    requestOptions,
    autoLoad: false,
  });

  const fallback = useRewardedInterstitialAd({
    adUnitId: isRewardedAvailable && fallbackAdUnitId ? fallbackAdUnitId : null,
    requestOptions,
    autoLoad: false,
  });

  const [isCascading, setIsCascading] = useState(false);

  const stageRef = useRef<AttemptStage>("idle");
  const pendingShowRef = useRef(false);
  const pendingRewardCallbackRef = useRef<(() => void) | null>(null);
  const surfaceRef = useRef<"ad_free_1h" | "quiz_hint">("ad_free_1h");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const primaryRequestStartedAtRef = useRef<number>(0);
  const primaryLoadedAtRef = useRef<number>(0);
  const fallbackRequestStartedAtRef = useRef<number>(0);
  const fallbackLoadedAtRef = useRef<number>(0);

  const lastPrimaryRevenueKeyRef = useRef<string | null>(null);
  const lastFallbackRevenueKeyRef = useRef<string | null>(null);
  const lastPrimaryFailedStatusRef = useRef<string | null>(null);
  const lastFallbackFailedStatusRef = useRef<string | null>(null);
  const lastPrimaryLoadedRef = useRef<boolean>(false);
  const lastFallbackLoadedRef = useRef<boolean>(false);

  const connectionTypeRef = useRef<AdConnectionType>(connectionType);
  const personalizedRef = useRef<boolean>(personalizedAdsAllowed);

  useEffect(() => {
    connectionTypeRef.current = connectionType;
    personalizedRef.current = personalizedAdsAllowed;
  }, [connectionType, personalizedAdsAllowed]);

  const clearPendingTimeout = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const cancelPending = useCallback(() => {
    clearPendingTimeout();
    pendingShowRef.current = false;
    pendingRewardCallbackRef.current = null;
    stageRef.current = "idle";
    setIsCascading(false);
  }, [clearPendingTimeout]);

  /** Cancel pending attempts on unmount or when the app moves to background. */
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") {
        cancelPending();
      }
    });

    return () => {
      subscription.remove();
      clearPendingTimeout();
    };
  }, [cancelPending, clearPendingTimeout]);

  const showFallbackNow = useCallback(() => {
    const surface = surfaceRef.current;
    const adAgeMs = fallbackLoadedAtRef.current
      ? Date.now() - fallbackLoadedAtRef.current
      : 0;
    try {
      fallback.show();
      AnalyticsService.logAdShown({
        format: "rewarded_interstitial",
        surface,
        wasFallback: true,
        adAgeMs,
      });
      AnalyticsService.logAdRewardedFallbackShown(surface);
    } catch {
      AnalyticsService.logAdShowFailed({
        format: "rewarded_interstitial",
        surface,
        failureReason: "show_exception",
      });
      AnalyticsService.logAdRewardedFallbackFailed("show_exception", surface);
      cancelPending();
    }
  }, [fallback, cancelPending]);

  const startFallbackAttempt = useCallback(() => {
    const surface = surfaceRef.current;
    clearPendingTimeout();

    if (!fallbackAdUnitId) {
      AnalyticsService.logAdRewardedFallbackFailed("unconfigured", surface);
      cancelPending();
      return;
    }

    stageRef.current = "fallback";
    setIsCascading(true);

    if (fallback.status === "loaded") {
      pendingShowRef.current = false;
      showFallbackNow();
      return;
    }

    pendingShowRef.current = true;
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      if (stageRef.current !== "fallback" || !pendingShowRef.current) return;

      const latencyMs = fallbackRequestStartedAtRef.current
        ? Date.now() - fallbackRequestStartedAtRef.current
        : REWARDED_FALLBACK_TIMEOUT_MS;

      AnalyticsService.logAdLoadFailed({
        format: "rewarded_interstitial",
        surface,
        failureReason: "timeout",
        errorCode: "timeout",
        latencyMs,
        connectionType: connectionTypeRef.current,
        personalized: personalizedRef.current,
      });
      AnalyticsService.logAdRewardedFallbackFailed("timeout", surface);
      cancelPending();
    }, REWARDED_FALLBACK_TIMEOUT_MS);

    if (fallback.status !== "loading") {
      fallbackRequestStartedAtRef.current = Date.now();
      lastFallbackFailedStatusRef.current = null;
      lastFallbackLoadedRef.current = false;
      AnalyticsService.logAdRequest({
        format: "rewarded_interstitial",
        surface,
        connectionType: connectionTypeRef.current,
        personalized: personalizedRef.current,
      });
      fallback.load();
    }
  }, [
    fallbackAdUnitId,
    fallback,
    clearPendingTimeout,
    cancelPending,
    showFallbackNow,
  ]);

  const showPrimaryNow = useCallback(() => {
    const surface = surfaceRef.current;
    const adAgeMs = primaryLoadedAtRef.current
      ? Date.now() - primaryLoadedAtRef.current
      : 0;
    try {
      primary.show();
      AnalyticsService.logAdShown({
        format: "rewarded",
        surface,
        wasFallback: false,
        adAgeMs,
      });
    } catch {
      AnalyticsService.logAdShowFailed({
        format: "rewarded",
        surface,
        failureReason: "show_exception",
      });
      startFallbackAttempt();
    }
  }, [primary, startFallbackAttempt]);

  /** Warm a single Tier 1 rewarded creative while the screen is mounted and eligible. */
  useEffect(() => {
    if (!isRewardedAvailable || !primaryAdUnitId) return;
    if (primary.status === "idle") {
      primaryRequestStartedAtRef.current = Date.now();
      lastPrimaryFailedStatusRef.current = null;
      lastPrimaryLoadedRef.current = false;
      AnalyticsService.logAdRequest({
        format: "rewarded",
        surface: surfaceRef.current,
        connectionType: connectionTypeRef.current,
        personalized: personalizedRef.current,
      });
      primary.load();
    }
  }, [isRewardedAvailable, primaryAdUnitId, primary]);

  /** Handle Tier 1 (`rewarded`) loaded. */
  useEffect(() => {
    if (primary.status !== "loaded") {
      lastPrimaryLoadedRef.current = false;
      return;
    }

    if (!lastPrimaryLoadedRef.current) {
      lastPrimaryLoadedRef.current = true;
      const now = Date.now();
      primaryLoadedAtRef.current = now;
      const latencyMs = primaryRequestStartedAtRef.current
        ? now - primaryRequestStartedAtRef.current
        : 0;
      AnalyticsService.logAdLoaded({
        format: "rewarded",
        surface: surfaceRef.current,
        latencyMs,
        loadOrigin: "fresh",
        connectionType: connectionTypeRef.current,
      });
    }

    if (pendingShowRef.current && stageRef.current === "primary") {
      clearPendingTimeout();
      pendingShowRef.current = false;
      showPrimaryNow();
    }
  }, [primary.status, clearPendingTimeout, showPrimaryNow]);

  /** Handle Tier 1 (`rewarded`) failure/no-fill -> cascade to Tier 2 if user is waiting. */
  useEffect(() => {
    if (primary.status !== "error" && primary.status !== "no-fill") {
      lastPrimaryFailedStatusRef.current = null;
      return;
    }

    const classified = classifyAdError(primary.error, primary.status);
    const failKey = `${primary.status}:${classified.reason}:${classified.errorCode}`;
    if (lastPrimaryFailedStatusRef.current !== failKey) {
      lastPrimaryFailedStatusRef.current = failKey;
      const latencyMs = primaryRequestStartedAtRef.current
        ? Date.now() - primaryRequestStartedAtRef.current
        : 0;
      AnalyticsService.logAdLoadFailed({
        format: "rewarded",
        surface: surfaceRef.current,
        failureReason: classified.reason,
        errorCode: classified.errorCode,
        latencyMs,
        connectionType: connectionTypeRef.current,
        personalized: personalizedRef.current,
      });
    }

    /** Guard: never let a stale Tier 1 error disrupt an active Tier 2 attempt. */
    if (stageRef.current === "fallback") {
      return;
    }

    if (pendingShowRef.current && stageRef.current === "primary") {
      startFallbackAttempt();
    }
  }, [primary.status, primary.error, startFallbackAttempt]);

  /** Handle Tier 1 (`rewarded`) closed. */
  useEffect(() => {
    if (primary.status !== "closed") return;

    if (stageRef.current === "primary") {
      cancelPending();
    }

    if (isRewardedAvailable && primaryAdUnitId) {
      primaryRequestStartedAtRef.current = Date.now();
      lastPrimaryFailedStatusRef.current = null;
      lastPrimaryLoadedRef.current = false;
      AnalyticsService.logAdRequest({
        format: "rewarded",
        surface: surfaceRef.current,
        connectionType: connectionTypeRef.current,
        personalized: personalizedRef.current,
      });
      primary.load();
    }
  }, [primary.status, primary, isRewardedAvailable, primaryAdUnitId, cancelPending]);

  /** Handle Tier 2 (`rewarded_interstitial`) loaded. */
  useEffect(() => {
    if (fallback.status !== "loaded") {
      lastFallbackLoadedRef.current = false;
      return;
    }

    if (!lastFallbackLoadedRef.current) {
      lastFallbackLoadedRef.current = true;
      const now = Date.now();
      fallbackLoadedAtRef.current = now;
      const latencyMs = fallbackRequestStartedAtRef.current
        ? now - fallbackRequestStartedAtRef.current
        : 0;
      AnalyticsService.logAdLoaded({
        format: "rewarded_interstitial",
        surface: surfaceRef.current,
        latencyMs,
        loadOrigin: "fresh",
        connectionType: connectionTypeRef.current,
      });
    }

    if (pendingShowRef.current && stageRef.current === "fallback") {
      clearPendingTimeout();
      pendingShowRef.current = false;
      showFallbackNow();
    }
  }, [fallback.status, clearPendingTimeout, showFallbackNow]);

  /** Handle Tier 2 (`rewarded_interstitial`) failure/no-fill. */
  useEffect(() => {
    if (fallback.status !== "error" && fallback.status !== "no-fill") {
      lastFallbackFailedStatusRef.current = null;
      return;
    }

    const classified = classifyAdError(fallback.error, fallback.status);
    const failKey = `${fallback.status}:${classified.reason}:${classified.errorCode}`;
    if (lastFallbackFailedStatusRef.current !== failKey) {
      lastFallbackFailedStatusRef.current = failKey;
      const latencyMs = fallbackRequestStartedAtRef.current
        ? Date.now() - fallbackRequestStartedAtRef.current
        : 0;
      AnalyticsService.logAdLoadFailed({
        format: "rewarded_interstitial",
        surface: surfaceRef.current,
        failureReason: classified.reason,
        errorCode: classified.errorCode,
        latencyMs,
        connectionType: connectionTypeRef.current,
        personalized: personalizedRef.current,
      });
    }

    if (stageRef.current === "fallback") {
      AnalyticsService.logAdRewardedFallbackFailed(
        classified.reason,
        surfaceRef.current
      );
      cancelPending();
    }
  }, [fallback.status, fallback.error, cancelPending]);

  /** Handle Tier 2 (`rewarded_interstitial`) closed. */
  useEffect(() => {
    if (fallback.status !== "closed") return;

    if (stageRef.current === "fallback") {
      cancelPending();
    }
  }, [fallback.status, cancelPending]);

  /** Unified reward grant across Tier 1 (`rewarded`) and Tier 2 (`rewarded_interstitial`). */
  useEffect(() => {
    const earned = primary.earnedReward ?? fallback.earnedReward;
    if (!earned || !pendingRewardCallbackRef.current) return;

    const callback = pendingRewardCallbackRef.current;
    pendingRewardCallbackRef.current = null;
    callback();
  }, [primary.earnedReward, fallback.earnedReward]);

  /** Forward Tier 1 impression-level revenue to GA4 once per paid event. */
  useEffect(() => {
    if (!primary.revenue || !primaryAdUnitId) return;

    const key =
      primary.revenue.responseInfo?.responseId ??
      `${primary.revenue.value}:${primary.revenue.currency}`;
    if (lastPrimaryRevenueKeyRef.current === key) return;

    lastPrimaryRevenueKeyRef.current = key;
    AnalyticsService.logEvent("ad_impression", {
      value: primary.revenue.value,
      currency: primary.revenue.currency,
      precision: primary.revenue.precision,
      ad_format: "rewarded",
      ad_unit_id: primaryAdUnitId,
      ad_platform: Platform.OS,
    });
  }, [primary.revenue, primaryAdUnitId]);

  /** Forward Tier 2 impression-level revenue to GA4 once per paid event. */
  useEffect(() => {
    if (!fallback.revenue || !fallbackAdUnitId) return;

    const key =
      fallback.revenue.responseInfo?.responseId ??
      `${fallback.revenue.value}:${fallback.revenue.currency}`;
    if (lastFallbackRevenueKeyRef.current === key) return;

    lastFallbackRevenueKeyRef.current = key;
    AnalyticsService.logEvent("ad_impression", {
      value: fallback.revenue.value,
      currency: fallback.revenue.currency,
      precision: fallback.revenue.precision,
      ad_format: "rewarded_interstitial",
      ad_unit_id: fallbackAdUnitId,
      ad_platform: Platform.OS,
    });
  }, [fallback.revenue, fallbackAdUnitId]);

  const watchAdForReward = useCallback(
    (
      onEarned: () => void,
      surface: "ad_free_1h" | "quiz_hint" = "quiz_hint"
    ): boolean => {
      surfaceRef.current = surface;

      if (!isRewardedAvailable) {
        const gateReason: AdGateReason = !hasAnyUnit
          ? "unconfigured"
          : isOffline
            ? "offline"
            : !isAdSdkReady
              ? "sdk_not_ready"
              : "consent_pending";

        AnalyticsService.logAdGateBlocked({
          format: "rewarded",
          surface,
          gateReason,
          connectionType: connectionTypeRef.current,
          personalized: personalizedRef.current,
        });
        return false;
      }

      clearPendingTimeout();
      pendingRewardCallbackRef.current = onEarned;

      if (!primaryAdUnitId) {
        startFallbackAttempt();
        return true;
      }

      stageRef.current = "primary";

      if (primary.status === "loaded") {
        pendingShowRef.current = false;
        showPrimaryNow();
        return true;
      }

      pendingShowRef.current = true;
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        if (stageRef.current !== "primary" || !pendingShowRef.current) return;

        const latencyMs = primaryRequestStartedAtRef.current
          ? Date.now() - primaryRequestStartedAtRef.current
          : REWARDED_PRIMARY_TIMEOUT_MS;

        AnalyticsService.logAdLoadFailed({
          format: "rewarded",
          surface,
          failureReason: "timeout",
          errorCode: "timeout",
          latencyMs,
          connectionType: connectionTypeRef.current,
          personalized: personalizedRef.current,
        });
        startFallbackAttempt();
      }, REWARDED_PRIMARY_TIMEOUT_MS);

      if (primary.status !== "loading") {
        primaryRequestStartedAtRef.current = Date.now();
        lastPrimaryFailedStatusRef.current = null;
        lastPrimaryLoadedRef.current = false;
        AnalyticsService.logAdRequest({
          format: "rewarded",
          surface,
          connectionType: connectionTypeRef.current,
          personalized: personalizedRef.current,
        });
        primary.load();
      }

      return true;
    },
    [
      isRewardedAvailable,
      hasAnyUnit,
      isOffline,
      isAdSdkReady,
      primaryAdUnitId,
      primary,
      clearPendingTimeout,
      showPrimaryNow,
      startFallbackAttempt,
    ]
  );

  const watchAdForAdFree = useCallback((): boolean => {
    return watchAdForReward(() => {
      grantAdFreeSession(AD_FREE_DURATION_MS);
      AnalyticsService.logEvent("ad_free_session_granted", {
        duration_minutes: Math.round(AD_FREE_DURATION_MS / 60_000),
      });
    }, "ad_free_1h");
  }, [watchAdForReward]);

  return {
    isRewardedAvailable,
    isAdFreeActive,
    adFreeRemainingMs,
    isLoading:
      primary.status === "loading" ||
      fallback.status === "loading" ||
      isCascading,
    isReady: primary.status === "loaded" || fallback.status === "loaded",
    watchAdForAdFree,
    watchAdForReward,
    cancelPending,
  };
}
