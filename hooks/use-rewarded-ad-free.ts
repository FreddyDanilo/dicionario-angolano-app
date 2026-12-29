import { useCallback, useEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import { useRewardedAd } from "react-native-google-mobile-ads";

import { buildAdRequestOptions, getRewardedAdUnitId } from "@/constants/ads";
import { useAds } from "@/context/ads-context";
import { useMonetization } from "@/context/monetization-context";
import { AnalyticsService } from "@/services/analytics";
import {
  AD_FREE_DURATION_MS,
  grantAdFreeSession,
} from "@/services/ad-free-session";

/** Return shape of {@link useRewardedAdFree}. */
export interface UseRewardedAdFreeResult {
  /** Whether a rewarded ad unit is configured and currently usable. */
  isRewardedAvailable: boolean;
  /** Whether an ad-free session is currently active. */
  isAdFreeActive: boolean;
  /** Remaining milliseconds in the active ad-free session (`0` when inactive). */
  adFreeRemainingMs: number;
  /** Whether a rewarded ad is currently loading. */
  isLoading: boolean;
  /** Whether a rewarded ad creative is loaded and ready to display immediately. */
  isReady: boolean;
  /** Starts a rewarded ad flow that grants 60 minutes without ads on completion. */
  watchAdForAdFree: () => boolean;
  /** Starts a rewarded ad flow that invokes `onEarned` once the reward is granted. */
  watchAdForReward: (onEarned: () => void) => boolean;
}

/**
 * Manages rewarded ads for the 1-hour ad-free mode and optional quiz hints.
 *
 * When `EXPO_PUBLIC_ADMOB_*_REWARDED_ID` is absent in production,
 * `isRewardedAvailable` is `false` and no ad request is ever made so buttons
 * remain cleanly hidden.
 *
 * @returns Rewarded ad state and triggers.
 */
export function useRewardedAdFree(): UseRewardedAdFreeResult {
  const { isAdSdkReady, consent } = useMonetization();
  const { canRequestAds, personalizedAdsAllowed } = consent;
  const { isOffline, isAdFreeActive, adFreeRemainingMs } = useAds();

  const adUnitId = useMemo(() => getRewardedAdUnitId(), []);

  const isRewardedAvailable =
    Boolean(adUnitId) && isAdSdkReady && canRequestAds && !isOffline;

  const requestOptions = useMemo(
    () => buildAdRequestOptions({ personalizedAdsAllowed }),
    [personalizedAdsAllowed]
  );

  const { status, load, show, earnedReward, revenue } = useRewardedAd({
    adUnitId: isRewardedAvailable ? adUnitId : null,
    requestOptions,
    autoLoad: false,
  });

  const pendingShowRef = useRef(false);
  const pendingRewardCallbackRef = useRef<(() => void) | null>(null);
  const lastRevenueKeyRef = useRef<string | null>(null);

  /** Warm a single rewarded creative while the screen is mounted and eligible. */
  useEffect(() => {
    if (!isRewardedAvailable) return;
    if (status === "idle") {
      load();
    }
  }, [isRewardedAvailable, status, load]);

  /** Show immediately once a user-initiated load finishes. */
  useEffect(() => {
    if (status !== "loaded" || !pendingShowRef.current) return;
    pendingShowRef.current = false;
    show();
  }, [status, show]);

  /** Deliver the pending reward as soon as the SDK confirms `earnedReward`. */
  useEffect(() => {
    if (!earnedReward || !pendingRewardCallbackRef.current) return;
    const callback = pendingRewardCallbackRef.current;
    pendingRewardCallbackRef.current = null;
    callback();
  }, [earnedReward]);

  /** Clean up pending state on failure or dismissal, and reload after close. */
  useEffect(() => {
    if (status === "error" || status === "no-fill") {
      pendingShowRef.current = false;
      pendingRewardCallbackRef.current = null;
      return;
    }

    if (status === "closed") {
      pendingShowRef.current = false;
      pendingRewardCallbackRef.current = null;
      if (isRewardedAvailable) {
        load();
      }
    }
  }, [status, isRewardedAvailable, load]);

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
      ad_format: "rewarded",
      ad_unit_id: adUnitId,
      ad_platform: Platform.OS,
    });
  }, [revenue, adUnitId]);

  const watchAdForReward = useCallback(
    (onEarned: () => void): boolean => {
      if (!isRewardedAvailable) return false;

      pendingRewardCallbackRef.current = onEarned;

      if (status === "loaded") {
        pendingShowRef.current = false;
        show();
        return true;
      }

      pendingShowRef.current = true;
      load();
      return true;
    },
    [isRewardedAvailable, status, show, load]
  );

  const watchAdForAdFree = useCallback((): boolean => {
    return watchAdForReward(() => {
      grantAdFreeSession(AD_FREE_DURATION_MS);
      AnalyticsService.logEvent("ad_free_session_granted", {
        duration_minutes: Math.round(AD_FREE_DURATION_MS / 60_000),
      });
    });
  }, [watchAdForReward]);

  return {
    isRewardedAvailable,
    isAdFreeActive,
    adFreeRemainingMs,
    isLoading: status === "loading",
    isReady: status === "loaded",
    watchAdForAdFree,
    watchAdForReward,
  };
}
