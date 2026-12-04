import { storage } from "@/services/storage-kv";

/**
 * Storage key for the analytics preference.
 *
 * The preference never grants consent on its own: it can only further restrict
 * what the UMP answer allows. `null` means "follow the UMP answer".
 */
const ANALYTICS_KEY = "privacy_analytics_enabled_v1";

/** Storage key for the ads personalisation preference. */
const ADS_PERSONALIZATION_KEY = "privacy_ads_personalization_enabled_v1";

/**
 * Reads the analytics preference.
 *
 * @returns `true`/`false` when the user made an explicit choice, `null` when the
 * app should follow the consent answer.
 */
export function getAnalyticsPreference(): boolean | null {
  try {
    if (!storage.contains(ANALYTICS_KEY)) return null;
    return storage.getBoolean(ANALYTICS_KEY) ?? null;
  } catch {
    return null;
  }
}

/**
 * Stores the analytics preference.
 *
 * @param enabled Whether usage analytics may be collected.
 */
export function setAnalyticsPreference(enabled: boolean): void {
  storage.set(ANALYTICS_KEY, enabled);
}

/**
 * Reads the ads personalisation preference.
 *
 * @returns `true`/`false` when the user made an explicit choice, `null` when the
 * app should follow the consent answer.
 */
export function getAdsPersonalizationPreference(): boolean | null {
  try {
    if (!storage.contains(ADS_PERSONALIZATION_KEY)) return null;
    return storage.getBoolean(ADS_PERSONALIZATION_KEY) ?? null;
  } catch {
    return null;
  }
}

/**
 * Stores the ads personalisation preference.
 *
 * @param enabled Whether ads may be personalised.
 */
export function setAdsPersonalizationPreference(enabled: boolean): void {
  storage.set(ADS_PERSONALIZATION_KEY, enabled);
}

/** Clears both preferences, returning the app to the consent default. */
export function resetPrivacyPreferences(): void {
  storage.remove(ANALYTICS_KEY);
  storage.remove(ADS_PERSONALIZATION_KEY);
}
