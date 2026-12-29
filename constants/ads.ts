import { Platform } from "react-native";
import { TestIds, type RequestOptions } from "react-native-google-mobile-ads";

const parseUnitIds = (raw: string | undefined): string[] =>
  (raw || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

const IOS_INTERSTITIAL_IDS = parseUnitIds(
  process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID,
);
const ANDROID_INTERSTITIAL_IDS = parseUnitIds(
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID,
);

const IOS_APP_OPEN_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_APP_OPEN_ID ?? ""
).trim();
const ANDROID_APP_OPEN_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_OPEN_ID ?? ""
).trim();

const IOS_REWARDED_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED_ID ?? ""
).trim();
const ANDROID_REWARDED_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED_ID ?? ""
).trim();

const DEFAULT_IOS_REWARDED_INTERSTITIAL_ID =
  "ca-app-pub-7375529848779450/9758870554";
const DEFAULT_ANDROID_REWARDED_INTERSTITIAL_ID =
  "ca-app-pub-7375529848779450/8533418790";

const IOS_REWARDED_INTERSTITIAL_ID = (
  process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED_INTERSTITIAL_ID ??
  DEFAULT_IOS_REWARDED_INTERSTITIAL_ID
).trim();
const ANDROID_REWARDED_INTERSTITIAL_ID = (
  process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED_INTERSTITIAL_ID ??
  DEFAULT_ANDROID_REWARDED_INTERSTITIAL_ID
).trim();

/** Maximum wait (ms) for a Tier 1 Rewarded ad before cascading to Tier 2. */
export const REWARDED_PRIMARY_TIMEOUT_MS = 5_000;

/** Maximum wait (ms) for a Tier 2 Rewarded Interstitial fallback ad. */
export const REWARDED_FALLBACK_TIMEOUT_MS = 5_000;

/**
 * Default lexical and cultural keywords sent with every ad request to improve
 * contextual relevance and eCPM across Angola and Portuguese-speaking markets.
 */
export const DEFAULT_AD_KEYWORDS = [
  "dicionário",
  "angola",
  "português",
  "educação",
  "idioma",
  "cultura angolana",
  "calão",
  "kimbundu",
  "estudo",
  "palavras",
] as const;

/** Default canonical website URL used as `contentUrl` for general screens. */
export const DEFAULT_AD_CONTENT_URL = "https://dicionarioangolano.com/pt";

/** Contextual inputs used to build AdMob `RequestOptions`. */
export interface AdContextOptions {
  /** Whether personalized ads are allowed by UMP consent and user preference. */
  personalizedAdsAllowed: boolean;
  /** Optional dictionary headword currently being viewed. */
  word?: string;
  /** Optional grammatical class or thematic category for the current screen. */
  category?: string;
  /** Optional extra keywords to append to the default lexical set. */
  extraKeywords?: string[];
}

/**
 * Builds the canonical web `contentUrl` for a dictionary word or falls back to
 * the Portuguese homepage when no word is provided.
 *
 * @param word Optional dictionary headword.
 * @returns Canonical URL suitable for AdMob `RequestOptions.contentUrl`.
 */
export const buildWordContentUrl = (word?: string): string => {
  const trimmed = word?.trim();
  if (!trimmed) return DEFAULT_AD_CONTENT_URL;
  return `https://dicionarioangolano.com/pt/word/${encodeURIComponent(trimmed)}`;
};

/**
 * Builds contextual `RequestOptions` shared by Banner, Native, and Interstitial
 * ad requests.
 *
 * @param options Contextual targeting and consent options.
 * @returns Ready-to-use Google Mobile Ads `RequestOptions`.
 */
export const buildAdRequestOptions = ({
  personalizedAdsAllowed,
  word,
  category,
  extraKeywords,
}: AdContextOptions): RequestOptions => {
  const dynamicKeywords = [
    word?.trim(),
    category?.trim(),
    ...(extraKeywords ?? []).map((item) => item.trim()),
  ].filter((item): item is string => Boolean(item));

  const keywords = Array.from(new Set([...DEFAULT_AD_KEYWORDS, ...dynamicKeywords]));

  return {
    requestNonPersonalizedAdsOnly: !personalizedAdsAllowed,
    keywords,
    contentUrl: buildWordContentUrl(word),
  };
};

/**
 * Ad unit identifiers available on each platform.
 *
 * Read from `EXPO_PUBLIC_ADMOB_*_INTERSTITIAL_ID` in production builds.
 * Public clones without private AdMob env vars safely fall back to Google's
 * official test ad unit (`TestIds.INTERSTITIAL`) so ads still work locally
 * without generating invalid traffic on any real publisher account.
 */
const AD_UNIT_IDS = {
  /** Full-screen interstitial units rotated between retry attempts. */
  INTERSTITIAL: Platform.select({
    ios: IOS_INTERSTITIAL_IDS,
    android: ANDROID_INTERSTITIAL_IDS,
    default: [],
  }),
  /** Anchored adaptive banner units (AdMob + Meta Bidding). */
  BANNER: Platform.select({
    ios: ["ca-app-pub-7375529848779450/6072809397"],
    android: ["ca-app-pub-7375529848779450/3446646052"],
    default: [],
  }),
  /** Native advanced units (AdMob + Meta Bidding). */
  NATIVE: Platform.select({
    ios: ["ca-app-pub-7375529848779450/4759727727"],
    android: ["ca-app-pub-7375529848779450/2133564387"],
    default: [],
  }),
};

/**
 * Returns the interstitial ad unit id for a rotation index.
 *
 * Returns Google's test unit in development builds or whenever no production
 * ad unit ids are configured. Never throws.
 *
 * @param index Rotation index; it wraps around the available units.
 * @returns A platform ad unit id or Google's official test id.
 */
export const getInterstitialAdUnitId = (index = 0) => {
  if (__DEV__) return TestIds.INTERSTITIAL;
  const ids = AD_UNIT_IDS.INTERSTITIAL;
  if (!ids || ids.length === 0) return TestIds.INTERSTITIAL;
  return ids[index % ids.length];
};

/**
 * Returns the adaptive banner ad unit id for a rotation index.
 *
 * @param index Rotation index; it wraps around the available units.
 * @returns A platform banner ad unit id or Google's official test id.
 */
export const getBannerAdUnitId = (index = 0) => {
  if (__DEV__) return TestIds.ADAPTIVE_BANNER;
  const ids = AD_UNIT_IDS.BANNER;
  if (!ids || ids.length === 0) return TestIds.ADAPTIVE_BANNER;
  return ids[index % ids.length];
};

/**
 * Returns the native ad unit id for a rotation index.
 *
 * @param index Rotation index; it wraps around the available units.
 * @returns A platform native ad unit id or Google's official test id.
 */
export const getNativeAdUnitId = (index = 0) => {
  if (__DEV__) return TestIds.NATIVE;
  const ids = AD_UNIT_IDS.NATIVE;
  if (!ids || ids.length === 0) return TestIds.NATIVE;
  return ids[index % ids.length];
};

/**
 * Returns the App Open ad unit id for the current platform, or `null` when
 * unconfigured in production so no ad request is ever made.
 *
 * @returns Platform App Open ad unit id, Google's test id in dev, or `null`.
 */
export const getAppOpenAdUnitId = (): string | null => {
  if (__DEV__) return TestIds.APP_OPEN;
  const id = Platform.select({
    ios: IOS_APP_OPEN_ID,
    android: ANDROID_APP_OPEN_ID,
    default: "",
  });
  return id || null;
};

/**
 * Returns the Rewarded ad unit id for the current platform, or `null` when
 * unconfigured in production so rewarded UI stays completely hidden.
 *
 * @returns Platform Rewarded ad unit id, Google's test id in dev, or `null`.
 */
export const getRewardedAdUnitId = (): string | null => {
  if (__DEV__) return TestIds.REWARDED;
  const id = Platform.select({
    ios: IOS_REWARDED_ID,
    android: ANDROID_REWARDED_ID,
    default: "",
  });
  return id || null;
};

/**
 * Returns the Rewarded Interstitial ad unit id for the current platform, used
 * as the policy-safe Tier 2 fallback when Tier 1 Rewarded returns no-fill or
 * times out.
 *
 * Reads `EXPO_PUBLIC_ADMOB_*_REWARDED_INTERSTITIAL_ID` with a safe production
 * default so OTA updates activate immediately without a new native build.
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
