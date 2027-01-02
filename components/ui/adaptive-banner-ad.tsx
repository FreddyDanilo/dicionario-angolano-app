import { buildAdRequestOptions, getBannerAdUnitId } from "@/constants/ads";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useAds } from "@/context/ads-context";
import { useLanguage } from "@/context/language-context";
import { useMonetization } from "@/context/monetization-context";
import { useKeyboardVisible } from "@/hooks/use-keyboard-visible";
import { AnalyticsService } from "@/services/analytics";
import {
  classifyAdError,
  extractAdSourceName,
  resolveBannerSurface,
  toValueMicros,
  type PaidEventLike,
} from "@/utils/ad-error-classifier";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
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
  const { locale } = useLanguage();
  const {
    isOffline,
    isAdFreeActive,
    connectionType = "unknown",
  } = useAds();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();

  const [retryCount, setRetryCount] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [hiddenUntilRetry, setHiddenUntilRetry] = useState(false);

  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOfflineRef = useRef(isOffline);
  const requestStartedAtRef = useRef<number>(0);

  const surface = useMemo(() => resolveBannerSurface(screen), [screen]);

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
        locale,
        screen,
        word,
        category,
      }),
    [consent.personalizedAdsAllowed, locale, screen, word, category]
  );

  const unitId = getBannerAdUnitId(0);

  const shouldRenderBanner =
    isAdSdkReady &&
    consent.canRequestAds &&
    !isOffline &&
    !isAdFreeActive &&
    !(hideOnKeyboard && keyboardVisible) &&
    !hiddenUntilRetry &&
    Boolean(unitId);

  /** Record `ad_request` each time a banner mount/retry dispatches a fresh request. */
  useEffect(() => {
    if (!shouldRenderBanner) return;
    requestStartedAtRef.current = Date.now();
    AnalyticsService.logAdRequest({
      format: "banner",
      surface,
      connectionType,
      personalized: consent.personalizedAdsAllowed,
    });
  }, [
    shouldRenderBanner,
    attempt,
    surface,
    connectionType,
    consent.personalizedAdsAllowed,
  ]);

  const handleLoaded = useCallback(() => {
    clearRetryTimer();
    setRetryCount(0);
    setHiddenUntilRetry(false);
    const latencyMs = requestStartedAtRef.current
      ? Date.now() - requestStartedAtRef.current
      : 0;
    AnalyticsService.logEvent("ad_banner_loaded", { screen });
    AnalyticsService.logAdLoaded({
      format: "banner",
      surface,
      latencyMs,
      loadOrigin: "fresh",
      connectionType,
    });
    AnalyticsService.logAdShown({
      format: "banner",
      surface,
      wasFallback: false,
      adAgeMs: 0,
    });
  }, [clearRetryTimer, screen, surface, connectionType]);

  const handleFailed = useCallback(
    (error: unknown) => {
      const classified = classifyAdError(error);
      const latencyMs = requestStartedAtRef.current
        ? Date.now() - requestStartedAtRef.current
        : 0;

      AnalyticsService.logEvent("ad_banner_failed", {
        screen,
        code: (error as { code?: string | number } | undefined)?.code,
      });
      AnalyticsService.logAdLoadFailed({
        format: "banner",
        surface,
        failureReason: classified.reason,
        errorCode: classified.errorCode,
        latencyMs,
        connectionType,
        personalized: consent.personalizedAdsAllowed,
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
    [
      clearRetryTimer,
      retryCount,
      screen,
      surface,
      connectionType,
      consent.personalizedAdsAllowed,
    ]
  );

  const handlePaid = useCallback(
    (paid: PaidEventLike & { currency: string }) => {
      AnalyticsService.logPaidAdImpression({
        valueMicros: toValueMicros(paid),
        currency: paid.currency,
        format: "banner",
        surface,
        adSource: extractAdSourceName(paid.responseInfo),
        floorTier: "all_prices",
        personalized: consent.personalizedAdsAllowed,
        adUnitId: unitId,
      });
    },
    [unitId, surface, consent.personalizedAdsAllowed]
  );

  if (!shouldRenderBanner) {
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
