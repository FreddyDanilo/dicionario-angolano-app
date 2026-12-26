import { getNativeAdUnitId } from "@/constants/ads";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useAds } from "@/context/ads-context";
import { useLanguage } from "@/context/language-context";
import { useMonetization } from "@/context/monetization-context";
import { AnalyticsService } from "@/services/analytics";
import { memo, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  NativeAd,
  NativeAdView,
  NativeAsset,
  NativeAssetType,
  NativeMediaView,
} from "react-native-google-mobile-ads";

interface NativeWordAdCardProps {
  screen: string;
}

/**
 * Policy-compliant Native Ad card blended into the Dicionário Angolano word list.
 *
 * - Never loads while offline or before AdMob SDK + consent are ready.
 * - Uses 16:9 NativeMediaView for high AdMob + Meta Bidding eCPM.
 * - Collapses cleanly to zero height on no-fill or error.
 */
export const NativeWordAdCard = memo(function NativeWordAdCard({
  screen,
}: NativeWordAdCardProps) {
  const { isAdSdkReady, consent } = useMonetization();
  const { isOffline } = useAds();
  const { locale } = useLanguage();
  const [nativeAd, setNativeAd] = useState<NativeAd | null>(null);
  const [failed, setFailed] = useState(false);

  const canLoad = isAdSdkReady && consent.canRequestAds && !isOffline && !failed;

  useEffect(() => {
    if (!canLoad) return;

    const unitId = getNativeAdUnitId(0);
    if (!unitId) return;

    let cancelled = false;
    let loadedAd: NativeAd | null = null;

    NativeAd.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: !consent.personalizedAdsAllowed,
    })
      .then((ad) => {
        if (cancelled) {
          ad.destroy();
          return;
        }
        loadedAd = ad;
        setNativeAd(ad);
        AnalyticsService.logEvent("ad_native_loaded", { screen });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFailed(true);
        AnalyticsService.logEvent("ad_native_failed", {
          screen,
          code: (error as { code?: string | number } | undefined)?.code,
        });
      });

    return () => {
      cancelled = true;
      if (loadedAd) {
        loadedAd.destroy();
      }
    };
  }, [canLoad, consent.personalizedAdsAllowed, screen]);

  if (!canLoad || !nativeAd) {
    return null;
  }

  return (
    <NativeAdView nativeAd={nativeAd} style={styles.card} testID={`native-word-ad-${screen}`}>
      <View style={styles.mediaWrap}>
        <NativeMediaView style={styles.media} resizeMode="cover" />
        <View style={styles.adBadge}>
          <Text style={styles.adBadgeText}>{locale === "en" ? "Ad" : "Anúncio"}</Text>
        </View>
      </View>

      <View style={styles.body}>
        <NativeAsset assetType={NativeAssetType.HEADLINE}>
          <Text style={styles.headline} numberOfLines={2}>
            {nativeAd.headline}
          </Text>
        </NativeAsset>

        {nativeAd.body ? (
          <NativeAsset assetType={NativeAssetType.BODY}>
            <Text style={styles.description} numberOfLines={2}>
              {nativeAd.body}
            </Text>
          </NativeAsset>
        ) : null}

        {nativeAd.callToAction ? (
          <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
            <View style={styles.ctaButton}>
              <Text style={styles.ctaText} numberOfLines={1}>
                {nativeAd.callToAction}
              </Text>
            </View>
          </NativeAsset>
        ) : null}
      </View>
    </NativeAdView>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tailwindColors.gray["200"],
    backgroundColor: "#ffffff",
    overflow: "hidden",
  },
  mediaWrap: {
    width: "100%",
    aspectRatio: 16 / 9,
    position: "relative",
    backgroundColor: tailwindColors.gray["100"],
  },
  media: {
    width: "100%",
    height: "100%",
  },
  adBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(18, 18, 20, 0.7)",
  },
  adBadgeText: {
    color: "#F2C94C",
    fontSize: 10,
    fontFamily: "SpaceGrotesk_700Bold",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  body: {
    padding: 14,
    gap: 6,
  },
  headline: {
    fontSize: 16,
    fontFamily: "SpaceGrotesk_700Bold",
    color: "#111111",
    lineHeight: 21,
  },
  description: {
    fontSize: 13,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["600"],
    lineHeight: 18,
  },
  ctaButton: {
    marginTop: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: "#111111",
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: {
    color: "#ffffff",
    fontSize: 13,
    fontFamily: "SpaceGrotesk_600SemiBold",
  },
});
