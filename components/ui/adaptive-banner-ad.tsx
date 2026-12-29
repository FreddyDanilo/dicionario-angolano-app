import { buildAdRequestOptions, getBannerAdUnitId } from "@/constants/ads";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useAds } from "@/context/ads-context";
import { useMonetization } from "@/context/monetization-context";
import { useKeyboardVisible } from "@/hooks/use-keyboard-visible";
import { AnalyticsService } from "@/services/analytics";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BannerAd, BannerAdSize } from "react-native-google-mobile-ads";

/** Backoff delays (ms) before retrying a failed banner load (max 2 retries). */
export const BANNER_RETRY_DELAYS = [30_000, 60_000] as const;

/** Props for {@link AdaptiveBannerAd}. */
export interface AdaptiveBannerAdProps {
  /** Logical screen identifier for analytics. */
  screen?: string;
  /** Whether to hide the banner while the software keyboard is open. */
  hideOnKeyboard?: boolean;
  /** Whether to include the bottom safe-area inset in container padding. */
  safeBottom?: boolean;
  /** Optional dictionary headword for contextual `contentUrl` and `keywords`. */
  word?: string;
  /** Optional category or grammatical class for contextual `keywords`. */
  category?: string;
  /** Optional container style override. */
  style?: StyleProp<ViewStyle>;
}

/**
 * Anchored adaptive banner ad for Dicionário Angolano.
 *
 * - Never requests ads while offline or before SDK/consent are ready.
 * - Automatically hides while the keyboard is open to avoid crowding inputs.
 * - Retries transient load failures with backoff (30s, 60s, max 2 retries) and
 *   resets automatically when connectivity returns.
 * - Reports impression-level revenue (`onPaid`) to GA4.
 */
export const AdaptiveBannerAd = memo(function AdaptiveBannerAd({
  screen = "home",
  hideOnKeyboard = true,
  safeBottom = true,
  word,
  category,
  style,
}: AdaptiveBannerAdProps) {
  const { isAdSdkReady, consent } = useMonetization();
  const { isOffline, isAdFreeActive } = useAds();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();

  const [retryCount, setRetryCount] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [hiddenUntilRetry, setHiddenUntilRetry] = useState(false);

  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOfflineRef = useRef(isOffline);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearRetryTimer, [clearRetryTimer]);

  /** Reset backoff and retry automatically when the network returns online. */
  useEffect(() => {
    const wasOffline = wasOfflineRef.current;
    wasOfflineRef.current = isOffline;

    if (wasOffline && !isOffline) {
      clearRetryTimer();
      setRetryCount(0);
      setHiddenUntilRetry(false);
      setAttempt((previous) => previous + 1);
    }
  }, [isOffline, clearRetryTimer]);

  const requestOptions = useMemo(
    () =>
      buildAdRequestOptions({
        personalizedAdsAllowed: consent.personalizedAdsAllowed,
        word,
        category,
      }),
    [consent.personalizedAdsAllowed, word, category]
  );

  const unitId = getBannerAdUnitId(0);

  const handleLoaded = useCallback(() => {
    clearRetryTimer();
    setRetryCount(0);
    setHiddenUntilRetry(false);
    AnalyticsService.logEvent("ad_banner_loaded", { screen });
  }, [clearRetryTimer, screen]);

  const handleFailed = useCallback(
    (error: unknown) => {
      AnalyticsService.logEvent("ad_banner_failed", {
        screen,
        code: (error as { code?: string | number } | undefined)?.code,
      });

      setHiddenUntilRetry(true);
      clearRetryTimer();

      if (retryCount >= BANNER_RETRY_DELAYS.length) {
        return;
      }

      const delay = BANNER_RETRY_DELAYS[retryCount];
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        setRetryCount((previous) => previous + 1);
        setAttempt((previous) => previous + 1);
        setHiddenUntilRetry(false);
      }, delay);
    },
    [clearRetryTimer, retryCount, screen]
  );

  const handlePaid = useCallback(
    (paid: { value: number; currency: string; precision: number }) => {
      AnalyticsService.logEvent("ad_impression", {
        value: paid.value,
        currency: paid.currency,
        precision: paid.precision,
        ad_format: "banner",
        ad_unit_id: unitId,
        ad_platform: Platform.OS,
      });
    },
    [unitId]
  );

  if (
    !isAdSdkReady ||
    !consent.canRequestAds ||
    isOffline ||
    isAdFreeActive ||
    (hideOnKeyboard && keyboardVisible) ||
    hiddenUntilRetry ||
    !unitId
  ) {
    return null;
  }

  return (
    <View
      style={[
        styles.container,
        { paddingBottom: safeBottom ? Math.max(insets.bottom, 6) : 6 },
        style,
      ]}
      testID="adaptive-banner-ad"
    >
      <BannerAd
        key={`banner-${attempt}`}
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={requestOptions}
        onAdLoaded={handleLoaded}
        onAdFailedToLoad={handleFailed}
        onPaid={handlePaid}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tailwindColors.gray["200"],
    paddingTop: 6,
  },
});
