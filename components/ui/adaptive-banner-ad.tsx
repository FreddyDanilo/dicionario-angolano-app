import { getBannerAdUnitId } from "@/constants/ads";
import { useAds } from "@/context/ads-context";
import { useMonetization } from "@/context/monetization-context";
import { useKeyboardVisible } from "@/hooks/use-keyboard-visible";
import { AnalyticsService } from "@/services/analytics";
import { memo, useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BannerAd, BannerAdSize } from "react-native-google-mobile-ads";

interface AdaptiveBannerAdProps {
  screen?: string;
  hideOnKeyboard?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Anchored adaptive banner ad for Dicionário Angolano.
 *
 * - Never requests ads while offline or before SDK/consent are ready (protects fill rate).
 * - Automatically hides while the keyboard is open to avoid crowding inputs.
 * - Collapses cleanly to zero height on load failure.
 */
export const AdaptiveBannerAd = memo(function AdaptiveBannerAd({
  screen = "home",
  hideOnKeyboard = true,
  style,
}: AdaptiveBannerAdProps) {
  const { isAdSdkReady, consent } = useMonetization();
  const { isOffline } = useAds();
  const keyboardVisible = useKeyboardVisible();
  const [failed, setFailed] = useState(false);

  if (
    !isAdSdkReady ||
    !consent.canRequestAds ||
    isOffline ||
    (hideOnKeyboard && keyboardVisible) ||
    failed
  ) {
    return null;
  }

  const unitId = getBannerAdUnitId(0);
  if (!unitId) return null;

  return (
    <View style={[styles.container, style]} testID="adaptive-banner-ad">
      <BannerAd
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{
          requestNonPersonalizedAdsOnly: !consent.personalizedAdsAllowed,
        }}
        onAdLoaded={() => {
          AnalyticsService.logEvent("ad_banner_loaded", { screen });
        }}
        onAdFailedToLoad={(error) => {
          setFailed(true);
          AnalyticsService.logEvent("ad_banner_failed", {
            screen,
            code: (error as { code?: string | number } | undefined)?.code,
          });
        }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
});
