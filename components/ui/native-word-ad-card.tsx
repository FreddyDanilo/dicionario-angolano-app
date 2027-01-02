import { tailwindColors } from "@/constants/tailwind-colors";
import { useAds } from "@/context/ads-context";
import { useLanguage } from "@/context/language-context";
import { useMonetization } from "@/context/monetization-context";
import { AnalyticsService } from "@/services/analytics";
import {
  markNativeAdImpressed,
  nativeAdPool,
  releaseNativeAdSlot,
  retainNativeAdSlot,
} from "@/services/native-ad-pool";
import {
  classifyAdError,
  extractAdSourceName,
  resolveNativeSurface,
  toValueMicros,
  type AdFloorTier,
} from "@/utils/ad-error-classifier";
import { memo, useEffect, useRef, useState } from "react";
import {
  Image,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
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
  /** Stable slot identifier isolating creatives inside {@link nativeAdPool}. */
  slotId?: string;
  /** Lazy viewport gate; acquisition is deferred until `true`. Defaults to `true`. */
  nearViewport?: boolean;
  /** Optional dictionary headword for contextual `contentUrl` and `keywords`. */
  word?: string;
  /** Optional category or grammatical class for contextual `keywords`. */
  category?: string;
  /** Optional outer container style applied ONLY when the card is visible. */
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Policy-compliant Native Ad card blended into the Dicionário Angolano word
 * list and word detail footer.
 *
 * - Draws from the slot-indexed {@link nativeAdPool} with ref-counting
 *   (`retainNativeAdSlot` / `releaseNativeAdSlot`) and zero speculative refills.
 * - Defers acquisition until `nearViewport` is `true` for >80% real Show Rate.
 * - Logs `ad_shown` ONLY on real `NativeAdEventType.IMPRESSION`, `ad_native_clicked`
 *   on `CLICKED`, and `paid_ad_impression` on `PAID`.
 * - Renders `ICON` and `ADVERTISER` assets to unlock full Meta Bidding demand.
 * - Collapses cleanly to `null` (zero height, zero margin) on no-fill or error.
 */
export const NativeWordAdCard = memo(function NativeWordAdCard({
  screen,
  slotId,
  nearViewport = true,
  word,
  category,
  containerStyle,
}: NativeWordAdCardProps) {
  const { isAdSdkReady, consent } = useMonetization();
  const {
    isOffline,
    isAdFreeActive,
    connectionType = "unknown",
  } = useAds();
  const { locale } = useLanguage();

  const resolvedSlotId = slotId ?? screen;
  const [nativeAd, setNativeAd] = useState<NativeAd | null>(null);
  const [floorTier, setFloorTier] = useState<AdFloorTier>("all_prices");
  const [failed, setFailed] = useState(false);

  const screenRef = useRef(screen);
  const wordRef = useRef(word);
  const categoryRef = useRef(category);
  const localeRef = useRef(locale);
  const connectionTypeRef = useRef(connectionType);
  const loadedAtRef = useRef<number>(0);

  useEffect(() => {
    screenRef.current = screen;
    wordRef.current = word;
    categoryRef.current = category;
    localeRef.current = locale;
    connectionTypeRef.current = connectionType;
  }, [screen, word, category, locale, connectionType]);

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
    nearViewport &&
    isAdSdkReady &&
    consent.canRequestAds &&
    !isOffline &&
    !isAdFreeActive &&
    !failed;
  const personalized = consent.personalizedAdsAllowed;

  useEffect(() => {
    if (!canLoad) return;

    let cancelled = false;
    let retained = false;
    const requestedAt = Date.now();

    void nativeAdPool
      .acquireSlot({
        slotId: resolvedSlotId,
        personalizedAdsAllowed: personalized,
        locale: localeRef.current,
        word: wordRef.current,
        category: categoryRef.current,
        surface: screenRef.current,
        connectionType: connectionTypeRef.current,
      })
      .then((result) => {
        if (cancelled) return;

        if (!result) {
          setFailed(true);
          AnalyticsService.logEvent("ad_native_failed", {
            screen: screenRef.current,
          });
          return;
        }

        retainNativeAdSlot(resolvedSlotId);
        retained = true;
        loadedAtRef.current = result.loadedAt;
        setFloorTier(result.floorTier);
        setNativeAd(result.ad);
        AnalyticsService.logEvent("ad_native_loaded", {
          screen: screenRef.current,
        });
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
          latencyMs: Date.now() - requestedAt,
          connectionType: connectionTypeRef.current,
          personalized,
        });
      });

    return () => {
      cancelled = true;
      if (retained) {
        releaseNativeAdSlot(resolvedSlotId);
      }
    };
  }, [canLoad, personalized, resolvedSlotId]);

  /** Listen to real SDK IMPRESSION, CLICKED, and PAID events on the active NativeAd. */
  useEffect(() => {
    if (
      !nativeAd ||
      typeof nativeAd.addAdEventListener !== "function" ||
      (nativeAd as unknown as { destroyed?: boolean }).destroyed
    ) {
      return undefined;
    }

    const surface = resolveNativeSurface(screenRef.current);

    let impressionSub: ReturnType<NativeAd["addAdEventListener"]> | undefined;
    let clickedSub: ReturnType<NativeAd["addAdEventListener"]> | undefined;
    let paidSub: ReturnType<NativeAd["addAdEventListener"]> | undefined;

    try {
      impressionSub = nativeAd.addAdEventListener(
        NativeAdEventType.IMPRESSION,
        () => {
          markNativeAdImpressed(resolvedSlotId);
          AnalyticsService.logAdShown({
            format: "native",
            surface,
            wasFallback: floorTier === "all_prices",
            adAgeMs: loadedAtRef.current
              ? Math.max(0, Date.now() - loadedAtRef.current)
              : 0,
          });
        }
      );

      clickedSub = nativeAd.addAdEventListener(
        NativeAdEventType.CLICKED,
        () => {
          AnalyticsService.logEvent("ad_native_clicked", {
            screen: screenRef.current,
            slot_id: resolvedSlotId,
          });
        }
      );

      paidSub = nativeAd.addAdEventListener(
        NativeAdEventType.PAID,
        (paid) => {
          AnalyticsService.logPaidAdImpression({
            valueMicros: toValueMicros(paid),
            currency: paid.currency,
            format: "native",
            surface,
            adSource: extractAdSourceName(
              paid.responseInfo ?? nativeAd.responseInfo
            ),
            floorTier,
            personalized,
            adUnitId: nativeAd.adUnitId,
          });
        }
      );
    } catch {
      impressionSub?.remove();
      clickedSub?.remove();
      paidSub?.remove();
      return undefined;
    }

    return () => {
      impressionSub?.remove();
      clickedSub?.remove();
      paidSub?.remove();
    };
  }, [nativeAd, resolvedSlotId, floorTier, personalized]);

  if (
    !canLoad ||
    !nativeAd ||
    (nativeAd as unknown as { destroyed?: boolean }).destroyed ||
    !nativeAd.headline?.trim()
  ) {
    return null;
  }

  const iconUrl = nativeAd.icon?.url;
  const advertiser = nativeAd.advertiser?.trim();

  return (
    <View style={containerStyle} collapsable={false}>
      <NativeAdView
        nativeAd={nativeAd}
        collapsable={false}
        style={styles.card}
        testID={`native-word-ad-${screen}`}
      >
        <View style={styles.mediaWrap} collapsable={false}>
          <NativeMediaView
            style={styles.media}
            resizeMode="cover"
            collapsable={false}
          />
          <View style={styles.adBadge}>
            <Text style={styles.adBadgeText}>
              {locale === "en" ? "Ad" : "Anúncio"}
            </Text>
          </View>
        </View>

        <View style={styles.body} collapsable={false}>
          {iconUrl || advertiser ? (
            <View style={styles.attributionRow} collapsable={false}>
              {iconUrl ? (
                <NativeAsset assetType={NativeAssetType.ICON}>
                  <Image
                    source={{ uri: iconUrl }}
                    style={styles.icon}
                    resizeMode="cover"
                  />
                </NativeAsset>
              ) : null}
              {advertiser ? (
                <NativeAsset assetType={NativeAssetType.ADVERTISER}>
                  <Text style={styles.advertiser} numberOfLines={1}>
                    {advertiser}
                  </Text>
                </NativeAsset>
              ) : null}
            </View>
          ) : null}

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
    </View>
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
  attributionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 2,
  },
  icon: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: tailwindColors.gray["100"],
  },
  advertiser: {
    flex: 1,
    fontSize: 12,
    fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["500"],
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
