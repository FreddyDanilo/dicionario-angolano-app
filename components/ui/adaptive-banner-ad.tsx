import { getBannerAdUnitId } from "@/constants/ads";
import { useAds } from "@/context/ads-context";
import { useMonetization } from "@/context/monetization-context";
import { AnalyticsService } from "@/services/analytics";
import { memo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { BannerAd, BannerAdSize } from "react-native-google-mobile-ads";

interface AdaptiveBannerAdProps {
  screen?: string;
}

/**
 * Anchored adaptive banner ad for Dicionário Angolano.
 *
 * - Never requests ads while offline or before SDK/consent are ready (protects fill rate).
 * - Collapses cleanly to zero height on load failure.
 */
export const AdaptiveBannerAd = memo(function AdaptiveBannerAd({
  screen = "home",
}: AdaptiveBannerAdProps) {
  const { isAdSdkReady, consent } = useMonetization();
  const { isOffline } = useAds();
  const [failed, setFailed] = useState(false);

  if (!isAdSdkReady || !consent.canRequestAds || isOffline || failed) {
    return null;
  }

  const unitId = getBannerAdUnitId(0);
  if (!unitId) return null;

  return (
    <View style={styles.container} testID="adaptive-banner-ad">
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
