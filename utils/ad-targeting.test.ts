import {
  DEFAULT_AD_KEYWORDS_EN,
  DEFAULT_AD_KEYWORDS_PT,
  IAB_CONTENT_2_2_DICTIONARY_IDS,
  buildNativeAdRequestOptions,
  buildScreenContentUrl,
  buildTargetedAdRequestOptions,
  getOrCreateAdPpid,
  resetAdPpidForTesting,
} from "./ad-targeting";

jest.mock("react-native-google-mobile-ads", () => ({
  NativeAdChoicesPlacement: { TOP_RIGHT: 1 },
}));

describe("Utils/ad-targeting", () => {
  beforeEach(() => {
    resetAdPpidForTesting();
  });

  it("builds locale-aware contentUrl for words, exercises, and home", () => {
    expect(buildScreenContentUrl({ locale: "pt", word: "kamba" })).toBe(
      "https://dicionarioangolano.com/pt/word/kamba"
    );
    expect(buildScreenContentUrl({ locale: "en", word: "kamba" })).toBe(
      "https://dicionarioangolano.com/en/word/kamba"
    );
    expect(buildScreenContentUrl({ locale: "en", screen: "exercises" })).toBe(
      "https://dicionarioangolano.com/en/exercises"
    );
    expect(buildScreenContentUrl({ locale: "pt" })).toBe(
      "https://dicionarioangolano.com/pt"
    );
  });

  it("attaches IAB Content 2.2 signals and consent-gated 32-hex PPID", () => {
    const personalized = buildTargetedAdRequestOptions({
      personalizedAdsAllowed: true,
      locale: "en",
      screen: "exercises",
    });

    expect(personalized.requestNonPersonalizedAdsOnly).toBe(false);
    expect(personalized.keywords).toEqual(
      expect.arrayContaining([...DEFAULT_AD_KEYWORDS_EN, "quiz"])
    );
    expect(personalized.publisherProvidedSignals).toEqual({
      IAB_CONTENT_2_2: [...IAB_CONTENT_2_2_DICTIONARY_IDS],
    });
    expect(personalized.publisherProvidedId).toMatch(/^[0-9a-f]{32}$/);
    expect(personalized.publisherProvidedId).toBe(getOrCreateAdPpid());

    const nonPersonalized = buildTargetedAdRequestOptions({
      personalizedAdsAllowed: false,
      locale: "pt",
    });

    expect(nonPersonalized.requestNonPersonalizedAdsOnly).toBe(true);
    expect(nonPersonalized.keywords).toEqual(
      expect.arrayContaining([...DEFAULT_AD_KEYWORDS_PT])
    );
    expect(nonPersonalized.publisherProvidedId).toBeUndefined();
  });

  it("adds TOP_RIGHT adChoicesPlacement and startVideoMuted for Native requests", () => {
    const nativeOpts = buildNativeAdRequestOptions({
      personalizedAdsAllowed: true,
      locale: "pt",
    });
    expect(nativeOpts.adChoicesPlacement).toBe(1);
    expect(nativeOpts.startVideoMuted).toBe(true);
  });
});
