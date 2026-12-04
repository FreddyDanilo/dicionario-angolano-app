import {
  getAdsPersonalizationPreference,
  getAnalyticsPreference,
  resetPrivacyPreferences,
  setAdsPersonalizationPreference,
  setAnalyticsPreference,
} from "./privacy-preferences";

jest.mock("@/services/storage-kv", () => {
  const values = new Map<string, boolean>();

  return {
    storage: {
      contains: (key: string) => values.has(key),
      getBoolean: (key: string) => values.get(key),
      set: (key: string, value: boolean) => values.set(key, value),
      remove: (key: string) => values.delete(key),
    },
  };
});

describe("Service/PrivacyPreferences", () => {
  beforeEach(() => {
    resetPrivacyPreferences();
  });

  it("returns null until the user makes a choice", () => {
    expect(getAnalyticsPreference()).toBeNull();
    expect(getAdsPersonalizationPreference()).toBeNull();
  });

  it("stores and reads the analytics preference", () => {
    setAnalyticsPreference(false);
    expect(getAnalyticsPreference()).toBe(false);

    setAnalyticsPreference(true);
    expect(getAnalyticsPreference()).toBe(true);
  });

  it("stores and reads the ads personalisation preference", () => {
    setAdsPersonalizationPreference(false);
    expect(getAdsPersonalizationPreference()).toBe(false);
  });

  it("resets both preferences", () => {
    setAnalyticsPreference(false);
    setAdsPersonalizationPreference(false);

    resetPrivacyPreferences();

    expect(getAnalyticsPreference()).toBeNull();
    expect(getAdsPersonalizationPreference()).toBeNull();
  });
});
