import { Platform } from "react-native";
import { TestIds } from "react-native-google-mobile-ads";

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
 * @param index - Rotation index; it wraps around the available units.
 * @returns A platform ad unit id or Google's official test id.
 */
export const getInterstitialAdUnitId = (index = 0) => {
  if (__DEV__) return TestIds.INTERSTITIAL;
  const ids = AD_UNIT_IDS.INTERSTITIAL;
  if (!ids || ids.length === 0) return TestIds.INTERSTITIAL;
  return ids[index % ids.length];
};

export const getBannerAdUnitId = (index = 0) => {
  if (__DEV__) return TestIds.ADAPTIVE_BANNER;
  const ids = AD_UNIT_IDS.BANNER;
  if (!ids || ids.length === 0) return TestIds.ADAPTIVE_BANNER;
  return ids[index % ids.length];
};

export const getNativeAdUnitId = (index = 0) => {
  if (__DEV__) return TestIds.NATIVE;
  const ids = AD_UNIT_IDS.NATIVE;
  if (!ids || ids.length === 0) return TestIds.NATIVE;
  return ids[index % ids.length];
};
