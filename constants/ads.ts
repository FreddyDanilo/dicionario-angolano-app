import { Platform } from "react-native";
import { TestIds, type RequestOptions } from "react-native-google-mobile-ads";

import { getRemoteAdsConfig } from "@/services/remote-config-sync";
import {
  DEFAULT_AD_CONTENT_URL,
  DEFAULT_AD_KEYWORDS_EN,
  DEFAULT_AD_KEYWORDS_PT,
  buildScreenContentUrl,
  buildTargetedAdRequestOptions,
  type AdTargetingLocale,
  type AdTargetingOptions,
} from "@/utils/ad-targeting";

const parseUnitIds = (raw: string | undefined): string[] =>
  (raw || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

// ============================================================================
// High-Floor AdMob Unit IDs (Index 0 in 2-tier High-Floor -> All-Prices cascade)
// Plug in the 6 newly created High-Floor IDs below (or via EXPO_PUBLIC_ADMOB_*).
// Empty strings gracefully fall back to the All-Prices unit until populated.
// ============================================================================

/** Android Interstitial High-Floor ad unit ID (index 0). */
export const ANDROID_INTERSTITIAL_HIGH_FLOOR_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_HIGH_FLOOR_ID ??
  "ca-app-pub-7375529848779450/5605046702"
).trim();

/** iOS Interstitial High-Floor ad unit ID (index 0). */
export const IOS_INTERSTITIAL_HIGH_FLOOR_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_HIGH_FLOOR_ID ??
  "ca-app-pub-7375529848779450/2032011080"
).trim();

/** Android Rewarded High-Floor ad unit ID (index 0). */
export const ANDROID_REWARDED_HIGH_FLOOR_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED_HIGH_FLOOR_ID ??
  "ca-app-pub-7375529848779450/1177406054"
).trim();

/** iOS Rewarded High-Floor ad unit ID (index 0). */
export const IOS_REWARDED_HIGH_FLOOR_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED_HIGH_FLOOR_ID ??
  "ca-app-pub-7375529848779450/7551242711"
).trim();

/** Android Native High-Floor ad unit ID (index 0). */
export const ANDROID_NATIVE_HIGH_FLOOR_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_NATIVE_HIGH_FLOOR_ID ??
  "ca-app-pub-7375529848779450/6123921457"
).trim();

/** iOS Native High-Floor ad unit ID (index 0). */
export const IOS_NATIVE_HIGH_FLOOR_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_NATIVE_HIGH_FLOOR_ID ??
  "ca-app-pub-7375529848779450/8864324381"
).trim();

// ============================================================================
// Production All-Prices Defaults (never fall back to Google TestIds in release)
// ============================================================================

const DEFAULT_ANDROID_INTERSTITIAL_ID =
  "ca-app-pub-7375529848779450/1395865696";
const DEFAULT_IOS_INTERSTITIAL_ID =
  "ca-app-pub-7375529848779450/1012722315";

const DEFAULT_ANDROID_BANNER_ID =
  "ca-app-pub-7375529848779450/3446646052";
const DEFAULT_IOS_BANNER_ID =
  "ca-app-pub-7375529848779450/6072809397";

const DEFAULT_ANDROID_NATIVE_ID =
  "ca-app-pub-7375529848779450/2133564387";
const DEFAULT_IOS_NATIVE_ID =
  "ca-app-pub-7375529848779450/4759727727";

const DEFAULT_IOS_REWARDED_INTERSTITIAL_ID =
  "ca-app-pub-7375529848779450/9758870554";
const DEFAULT_ANDROID_REWARDED_INTERSTITIAL_ID =
  "ca-app-pub-7375529848779450/8533418790";

const IOS_INTERSTITIAL_ALL_PRICES_IDS = parseUnitIds(
  process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID ||
    DEFAULT_IOS_INTERSTITIAL_ID,
);
const ANDROID_INTERSTITIAL_ALL_PRICES_IDS = parseUnitIds(
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID ||
    DEFAULT_ANDROID_INTERSTITIAL_ID,
);

const DEFAULT_IOS_REWARDED_ID =
  "ca-app-pub-7375529848779450/1454380872";
const DEFAULT_ANDROID_REWARDED_ID =
  "ca-app-pub-7375529848779450/6515135863";

const IOS_REWARDED_ALL_PRICES_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED_ID ?? DEFAULT_IOS_REWARDED_ID
).trim();
const ANDROID_REWARDED_ALL_PRICES_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED_ID ??
  DEFAULT_ANDROID_REWARDED_ID
).trim();

const IOS_REWARDED_INTERSTITIAL_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED_INTERSTITIAL_ID ??
  DEFAULT_IOS_REWARDED_INTERSTITIAL_ID
).trim();
const ANDROID_REWARDED_INTERSTITIAL_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED_INTERSTITIAL_ID ??
  DEFAULT_ANDROID_REWARDED_INTERSTITIAL_ID
).trim();

const IOS_NATIVE_ALL_PRICES_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_NATIVE_ID ?? DEFAULT_IOS_NATIVE_ID
).trim();
const ANDROID_NATIVE_ALL_PRICES_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_NATIVE_ID ?? DEFAULT_ANDROID_NATIVE_ID
).trim();

/** Maximum wait (ms) on Wi-Fi for a Tier 1 Rewarded ad before cascading to Tier 2. */
export const REWARDED_PRIMARY_TIMEOUT_MS = 5_000;

/** Maximum wait (ms) on cellular for a Tier 1 Rewarded ad before cascading to Tier 2. */
export const REWARDED_PRIMARY_TIMEOUT_CELLULAR_MS = 6_500;

/** Maximum wait (ms) for a Tier 2 Rewarded Interstitial fallback ad. */
export const REWARDED_FALLBACK_TIMEOUT_MS = 5_000;

/** Default timeout (ms) for Native High-Floor tier before cascading to All-Prices. */
export const NATIVE_HIGH_FLOOR_TIMEOUT_MS = 2_200;

/**
 * Default lexical and cultural keywords sent with every ad request to improve
 * contextual relevance and eCPM across Angola and Portuguese-speaking markets.
 */
export const DEFAULT_AD_KEYWORDS = DEFAULT_AD_KEYWORDS_PT;

export { DEFAULT_AD_CONTENT_URL, DEFAULT_AD_KEYWORDS_EN, DEFAULT_AD_KEYWORDS_PT };

/** Contextual inputs used to build AdMob `RequestOptions`. */
export type AdContextOptions = AdTargetingOptions;

/**
 * Builds the canonical web `contentUrl` for a dictionary word or falls back to
 * the localized homepage when no word is provided.
 *
 * @param word Optional dictionary headword.
 * @param locale Optional UI locale (`"pt"` or `"en"`).
 * @returns Canonical URL suitable for AdMob `RequestOptions.contentUrl`.
 */
export const buildWordContentUrl = (
  word?: string,
  locale: AdTargetingLocale = "pt",
): string => buildScreenContentUrl({ locale, word });

/**
 * Builds contextual `RequestOptions` shared by Banner, Native, Rewarded, and
 * Interstitial ad requests (includes locale-aware keywords, IAB Content 2.2
 * Publisher Provided Signals, and consent-gated PPID).
 *
 * @param options Contextual targeting and consent options.
 * @returns Ready-to-use Google Mobile Ads `RequestOptions`.
 */
export const buildAdRequestOptions = (
  options: AdContextOptions,
): RequestOptions => buildTargetedAdRequestOptions(options);

function buildCascadeList(
  highFloorId: string,
  allPricesIds: string[],
  enableHighFloorCascade: boolean,
): string[] {
  const ordered: string[] = [];
  if (enableHighFloorCascade && highFloorId) {
    ordered.push(highFloorId);
  }
  for (const id of allPricesIds) {
    if (id && !ordered.includes(id)) {
      ordered.push(id);
    }
  }
  return ordered;
}

const AD_UNIT_IDS = {
  /** Anchored adaptive banner units (AdMob + Meta Bidding). */
  BANNER: Platform.select({
    ios: [DEFAULT_IOS_BANNER_ID],
    android: [DEFAULT_ANDROID_BANNER_ID],
    default: [],
  }),
};

/**
 * Returns the ordered 2-tier Interstitial cascade `[HighFloor, AllPrices]`.
 *
 * Gracefully falls back to `[AllPrices]` when High-Floor is unconfigured or
 * disabled via Remote Config, and returns `[TestIds.INTERSTITIAL]` in `__DEV__`.
 *
 * @returns Non-empty ordered list of Interstitial ad unit IDs.
 */
export const getInterstitialCascadeUnitIds = (): string[] => {
  if (__DEV__) return [TestIds.INTERSTITIAL];
  const { enableHighFloorCascade } = getRemoteAdsConfig();
  return Platform.select({
    ios: buildCascadeList(
      IOS_INTERSTITIAL_HIGH_FLOOR_ID,
      IOS_INTERSTITIAL_ALL_PRICES_IDS,
      enableHighFloorCascade,
    ),
    android: buildCascadeList(
      ANDROID_INTERSTITIAL_HIGH_FLOOR_ID,
      ANDROID_INTERSTITIAL_ALL_PRICES_IDS,
      enableHighFloorCascade,
    ),
    default: [],
  });
};

/**
 * Returns the ordered 2-tier Rewarded cascade `[HighFloor, AllPrices]`.
 *
 * Returns `[TestIds.REWARDED]` in `__DEV__`, or `[]` in release when no
 * Tier 1 Rewarded units are configured yet (allowing Tier 2 Rewarded
 * Interstitial to serve seamlessly).
 *
 * @returns Ordered list of Tier 1 Rewarded ad unit IDs.
 */
export const getRewardedCascadeUnitIds = (): string[] => {
  if (__DEV__) return [TestIds.REWARDED];
  const { enableHighFloorCascade } = getRemoteAdsConfig();
  return Platform.select({
    ios: buildCascadeList(
      IOS_REWARDED_HIGH_FLOOR_ID,
      IOS_REWARDED_ALL_PRICES_ID ? [IOS_REWARDED_ALL_PRICES_ID] : [],
      enableHighFloorCascade,
    ),
    android: buildCascadeList(
      ANDROID_REWARDED_HIGH_FLOOR_ID,
      ANDROID_REWARDED_ALL_PRICES_ID ? [ANDROID_REWARDED_ALL_PRICES_ID] : [],
      enableHighFloorCascade,
    ),
    default: [],
  });
};

/**
 * Returns the ordered 2-tier Native cascade `[HighFloor, AllPrices]`.
 *
 * Gracefully falls back to `[AllPrices]` when High-Floor is unconfigured or
 * disabled via Remote Config, and returns `[TestIds.NATIVE]` in `__DEV__`.
 *
 * @returns Non-empty ordered list of Native ad unit IDs.
 */
export const getNativeCascadeUnitIds = (): string[] => {
  if (__DEV__) return [TestIds.NATIVE];
  const { enableHighFloorCascade } = getRemoteAdsConfig();
  return Platform.select({
    ios: buildCascadeList(
      IOS_NATIVE_HIGH_FLOOR_ID,
      [IOS_NATIVE_ALL_PRICES_ID],
      enableHighFloorCascade,
    ),
    android: buildCascadeList(
      ANDROID_NATIVE_HIGH_FLOOR_ID,
      [ANDROID_NATIVE_ALL_PRICES_ID],
      enableHighFloorCascade,
    ),
    default: [],
  });
};

/**
 * Returns the interstitial ad unit id for a cascade index.
 *
 * @param index Cascade tier index (`0` = High Floor when configured, `1` = All Prices).
 * @returns A platform ad unit id or Google's official test id in `__DEV__`.
 */
export const getInterstitialAdUnitId = (index = 0): string => {
  const ids = getInterstitialCascadeUnitIds();
  if (ids.length === 0) return __DEV__ ? TestIds.INTERSTITIAL : DEFAULT_ANDROID_INTERSTITIAL_ID;
  return ids[Math.min(Math.max(0, index), ids.length - 1)];
};

/**
 * Returns the adaptive banner ad unit id for a rotation index.
 *
 * @param index Rotation index; wraps around available units.
 * @returns A platform banner ad unit id or Google's official test id in `__DEV__`.
 */
export const getBannerAdUnitId = (index = 0): string => {
  if (__DEV__) return TestIds.ADAPTIVE_BANNER;
  const ids = AD_UNIT_IDS.BANNER;
  if (!ids || ids.length === 0) return DEFAULT_ANDROID_BANNER_ID;
  return ids[index % ids.length];
};

/**
 * Returns the native ad unit id for a cascade index.
 *
 * @param index Cascade tier index (`0` = High Floor when configured, `1` = All Prices).
 * @returns A platform native ad unit id or Google's official test id in `__DEV__`.
 */
export const getNativeAdUnitId = (index = 0): string => {
  const ids = getNativeCascadeUnitIds();
  if (ids.length === 0) return __DEV__ ? TestIds.NATIVE : DEFAULT_ANDROID_NATIVE_ID;
  return ids[Math.min(Math.max(0, index), ids.length - 1)];
};

/**
 * Returns the primary Rewarded ad unit id for the current platform, or `null`
 * when no Tier 1 Rewarded unit is configured in production.
 *
 * @param index Optional cascade index (`0` = High Floor, `1` = All Prices).
 * @returns Platform Rewarded ad unit id, Google's test id in dev, or `null`.
 */
export const getRewardedAdUnitId = (index = 0): string | null => {
  const ids = getRewardedCascadeUnitIds();
  if (ids.length === 0) return null;
  return ids[Math.min(Math.max(0, index), ids.length - 1)] ?? null;
};

/**
 * Returns the Rewarded Interstitial ad unit id for the current platform, used
 * as the policy-safe Tier 2 fallback when Tier 1 Rewarded returns no-fill or
 * times out.
 *
 * @returns Platform Rewarded Interstitial ad unit id, Google's test id in dev, or `null`.
 */
export const getRewardedInterstitialAdUnitId = (): string | null => {
  if (__DEV__) return TestIds.REWARDED_INTERSTITIAL;
  const id = Platform.select({
    ios: IOS_REWARDED_INTERSTITIAL_ID,
    android: ANDROID_REWARDED_INTERSTITIAL_ID,
    default: "",
  });
  return id || null;
};
