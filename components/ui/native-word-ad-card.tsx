import { tailwindColors } from "@/constants/tailwind-colors";
import { useAds } from "@/context/ads-context";
import { useLanguage } from "@/context/language-context";
import { useMonetization } from "@/context/monetization-context";
import { AnalyticsService } from "@/services/analytics";
import { nativeAdPool } from "@/services/native-ad-pool";
import {
  classifyAdError,
  resolveNativeSurface,
} from "@/utils/ad-error-classifier";
import { memo, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import {
  NativeAd,
  NativeAdEventType,
  NativeAdView,
  NativeAsset,
  NativeAssetType,
  NativeMediaView,
} from "react-native-google-mobile-ads";

/** Props for {@link NativeWordAdCard}. */
export interface NativeWordAdCardProps {
  /** Logical screen identifier used for analytics and testIDs. */
  screen: string;
  /** Optional dictionary headword for contextual `contentUrl` and `keywords`. */
  word?: string;
  /** Optional category or grammatical class for contextual `keywords`. */
  category?: string;
}

/**
 * Policy-compliant Native Ad card blended into the Dicionário Angolano word
 * list and word detail footer.
 *
 * - Draws from {@link nativeAdPool} and releases fresh instances back on
 *   unmount, avoiding wasted requests during `FlashList` recycling or search.
 * - Keeps `screen` out of the acquisition effect dependencies so switching
 *   between `"home"` and `"search"` never destroys a loaded creative.
 * - Reports impression-level revenue (`NativeAdEventType.PAID`) to GA4.
 * - Collapses cleanly to zero height on no-fill or error.
 */
export const NativeWordAdCard = memo(function NativeWordAdCard({
  screen,
  word,
  category,
}: NativeWordAdCardProps) {
  const { isAdSdkReady, consent } = useMonetization();
  const {
    isOffline,
    isAdFreeActive,
    connectionType = "unknown",
  } = useAds();
  const { locale } = useLanguage();
  const [nativeAd, setNativeAd] = useState<NativeAd | null>(null);
  const [failed, setFailed] = useState(false);

  const screenRef = useRef(screen);
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  const wordRef = useRef(word);
  const categoryRef = useRef(category);
  useEffect(() => {
    wordRef.current = word;
    categoryRef.current = category;
  }, [word, category]);

  /** Reset failure state when connectivity returns. */
  const wasOfflineRef = useRef(isOffline);
  useEffect(() => {
    const wasOffline = wasOfflineRef.current;
    wasOfflineRef.current = isOffline;
    if (wasOffline && !isOffline && failed) {
      setFailed(false);
    }
  }, [isOffline, failed]);

  const canLoad =
    isAdSdkReady &&
    consent.canRequestAds &&
    !isOffline &&
    !isAdFreeActive &&
    !failed;
  const personalized = consent.personalizedAdsAllowed;

  useEffect(() => {
    if (!canLoad) return;

    let cancelled = false;
    let acquiredAd: NativeAd | null = null;
    const acquiredAt = Date.now();

    void nativeAdPool
      .acquire({
        personalizedAdsAllowed: personalized,
        word: wordRef.current,
        category: categoryRef.current,
        surface: screenRef.current,
        connectionType,
      })
      .then((ad) => {
        if (cancelled) {
          if (ad) {
            nativeAdPool.release(ad, personalized, acquiredAt);
          }
          return;
        }

        if (!ad) {
          setFailed(true);
          AnalyticsService.logEvent("ad_native_failed", {
            screen: screenRef.current,
          });
          return;
        }

        acquiredAd = ad;
        setNativeAd(ad);
        AnalyticsService.logEvent("ad_native_loaded", {
          screen: screenRef.current,
        });
        if (ad.headline?.trim()) {
          AnalyticsService.logAdShown({
            format: "native",
            surface: resolveNativeSurface(screenRef.current),
            wasFallback: false,
            adAgeMs: Math.max(0, Date.now() - acquiredAt),
          });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFailed(true);
        const classified = classifyAdError(error);
        AnalyticsService.logEvent("ad_native_failed", {
          screen: screenRef.current,
          code: (error as { code?: string | number } | undefined)?.code,
        });
        AnalyticsService.logAdLoadFailed({
          format: "native",
          surface: resolveNativeSurface(screenRef.current),
          failureReason: classified.reason,
          errorCode: classified.errorCode,
          latencyMs: Date.now() - acquiredAt,
          connectionType,
          personalized,
        });
      });

    return () => {
      cancelled = true;
      if (acquiredAd) {
        nativeAdPool.release(acquiredAd, personalized, acquiredAt);
      }
    };
  }, [canLoad, personalized, connectionType]);

  /** Forward impression-level revenue from the active NativeAd to GA4. */
  useEffect(() => {
    if (!nativeAd || typeof nativeAd.addAdEventListener !== "function") {
      return undefined;
    }

    const subscription = nativeAd.addAdEventListener(
      NativeAdEventType.PAID,
      (paid) => {
        AnalyticsService.logEvent("ad_impression", {
          value: paid.value,
          currency: paid.currency,
          precision: paid.precision,
          ad_format: "native",
          ad_unit_id: nativeAd.adUnitId,
          ad_platform: Platform.OS,
        });
      }
    );

    return () => {
      subscription?.remove();
    };
  }, [nativeAd]);

  if (!canLoad || !nativeAd || !nativeAd.headline?.trim()) {
    return null;
  }

  return (
    <NativeAdView
      nativeAd={nativeAd}
      collapsable={false}
      style={styles.card}
      testID={`native-word-ad-${screen}`}
    >
      <View style={styles.mediaWrap} collapsable={false}>
        <NativeMediaView style={styles.media} resizeMode="cover" collapsable={false} />
        <View style={styles.adBadge}>
          <Text style={styles.adBadgeText}>
            {locale === "en" ? "Ad" : "Anúncio"}
          </Text>
        </View>
      </View>

      <View style={styles.body} collapsable={false}>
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
            <View style={styles.ctaButton} collapsable={false}>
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
