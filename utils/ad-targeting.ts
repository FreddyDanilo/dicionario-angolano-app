import {
  NativeAdChoicesPlacement,
  type NativeAdRequestOptions,
  type RequestOptions,
} from "react-native-google-mobile-ads";

import { storage } from "@/services/storage-kv";

/** Supported UI locales for contextual ad targeting. */
export type AdTargetingLocale = "pt" | "en";

/**
 * Default Portuguese lexical and cultural keywords sent with ad requests
 * across Angola and Portuguese-speaking markets.
 */
export const DEFAULT_AD_KEYWORDS_PT = [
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

/**
 * Default English lexical and cultural keywords sent with ad requests when the
 * user switches the app interface to English.
 */
export const DEFAULT_AD_KEYWORDS_EN = [
  "dictionary",
  "angola",
  "portuguese",
  "education",
  "language",
  "angolan culture",
  "slang",
  "kimbundu",
  "learning",
  "vocabulary",
] as const;

/**
 * IAB Content Taxonomy 2.2 IDs describing Dicionário Angolano inventory:
 * - `132`: Education
 * - `136`: Language Learning
 * - `210`: Reference / Dictionaries
 */
export const IAB_CONTENT_2_2_DICTIONARY_IDS = [132, 136, 210] as const;

/** Default canonical website URL used as `contentUrl` for general Portuguese screens. */
export const DEFAULT_AD_CONTENT_URL = "https://dicionarioangolano.com/pt";

const AD_PPID_STORAGE_KEY = "angolino_ad_ppid_v1";
const PPID_HEX_PATTERN = /^[0-9a-f]{32}$/;

let cachedPpid: string | null = null;

/** Contextual inputs used to build targeted AdMob `RequestOptions`. */
export interface AdTargetingOptions {
  /** Whether personalized ads are allowed by UMP consent and user preference. */
  personalizedAdsAllowed: boolean;
  /** Active interface locale (`"pt"` or `"en"`). Defaults to `"pt"`. */
  locale?: AdTargetingLocale;
  /** Optional logical screen name (e.g. `"exercises"`, `"home"`, `"word_detail"`). */
  screen?: string;
  /** Optional dictionary headword currently being viewed. */
  word?: string;
  /** Optional grammatical class or thematic category for the current screen. */
  category?: string;
  /** Optional extra keywords to append to the locale default set. */
  extraKeywords?: string[];
}

function generateRandomHex32(): string {
  const bytes = new Uint8Array(16);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Returns a persistent anonymous 32-character lowercase hexadecimal
 * Publisher Provided Identifier (PPID) stored in MMKV.
 *
 * Contains zero PII and MUST only be attached to ad requests when
 * `personalizedAdsAllowed === true`.
 *
 * @returns 32-char lowercase hex PPID string.
 */
export function getOrCreateAdPpid(): string {
  if (cachedPpid && PPID_HEX_PATTERN.test(cachedPpid)) {
    return cachedPpid;
  }

  try {
    const existing = storage.getString(AD_PPID_STORAGE_KEY);
    if (existing && PPID_HEX_PATTERN.test(existing)) {
      cachedPpid = existing;
      return existing;
    }
  } catch {
    /** Storage read failure falls back to an in-memory generated PPID. */
  }

  const created = generateRandomHex32();
  cachedPpid = created;
  try {
    storage.set(AD_PPID_STORAGE_KEY, created);
  } catch {
    /** Storage write failure is non-fatal. */
  }
  return created;
}

/**
 * Builds the canonical locale-aware `contentUrl` for the current screen or word.
 *
 * @param params Screen and locale inputs.
 * @returns Canonical URL suitable for AdMob `RequestOptions.contentUrl`.
 */
export function buildScreenContentUrl({
  locale = "pt",
  screen,
  word,
}: {
  locale?: AdTargetingLocale;
  screen?: string;
  word?: string;
}): string {
  const lang: AdTargetingLocale = locale === "en" ? "en" : "pt";
  const trimmedWord = word?.trim();
  if (trimmedWord) {
    return `https://dicionarioangolano.com/${lang}/word/${encodeURIComponent(trimmedWord)}`;
  }
  if (screen === "exercises" || screen === "exercises_completion") {
    return `https://dicionarioangolano.com/${lang}/exercises`;
  }
  return `https://dicionarioangolano.com/${lang}`;
}

/**
 * Builds multilingual contextual `RequestOptions` with IAB Content Taxonomy 2.2
 * Publisher Provided Signals and consent-gated 32-hex PPID.
 *
 * @param options Contextual targeting and consent options.
 * @returns Ready-to-use Google Mobile Ads `RequestOptions`.
 */
export function buildTargetedAdRequestOptions({
  personalizedAdsAllowed,
  locale = "pt",
  screen,
  word,
  category,
  extraKeywords,
}: AdTargetingOptions): RequestOptions {
  const baseKeywords =
    locale === "en" ? DEFAULT_AD_KEYWORDS_EN : DEFAULT_AD_KEYWORDS_PT;

  const screenKeywords =
    screen === "exercises" || screen === "exercises_completion"
      ? locale === "en"
        ? ["quiz", "vocabulary exercises"]
        : ["quiz", "exercícios de vocabulário"]
      : [];

  const dynamicKeywords = [
    word?.trim(),
    category?.trim(),
    ...screenKeywords,
    ...(extraKeywords ?? []).map((item) => item.trim()),
  ].filter((item): item is string => Boolean(item));

  const keywords = Array.from(new Set([...baseKeywords, ...dynamicKeywords]));

  const requestOptions: RequestOptions = {
    requestNonPersonalizedAdsOnly: !personalizedAdsAllowed,
    keywords,
    contentUrl: buildScreenContentUrl({ locale, screen, word }),
    publisherProvidedSignals: {
      IAB_CONTENT_2_2: [...IAB_CONTENT_2_2_DICTIONARY_IDS],
    },
  };

  if (personalizedAdsAllowed) {
    requestOptions.publisherProvidedId = getOrCreateAdPpid();
  }

  return requestOptions;
}

/**
 * Builds `NativeAdRequestOptions` extending {@link buildTargetedAdRequestOptions}
 * with `adChoicesPlacement: TOP_RIGHT` and `startVideoMuted: true` to unlock
 * full Meta Audience Network and AdMob video/image bidding demand.
 *
 * @param options Contextual targeting and consent options.
 * @returns Ready-to-use `NativeAdRequestOptions`.
 */
export function buildNativeAdRequestOptions(
  options: AdTargetingOptions
): NativeAdRequestOptions {
  return {
    ...buildTargetedAdRequestOptions(options),
    adChoicesPlacement: NativeAdChoicesPlacement.TOP_RIGHT,
    startVideoMuted: true,
  };
}

/**
 * Clears the cached PPID in memory and storage. Only meant for unit tests.
 */
export function resetAdPpidForTesting(): void {
  cachedPpid = null;
  try {
    storage.remove(AD_PPID_STORAGE_KEY);
  } catch {
    /** Ignore in restricted test environments. */
  }
}
