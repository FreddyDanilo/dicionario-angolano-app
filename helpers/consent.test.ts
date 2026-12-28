import { getAnalytics, setAnalyticsCollectionEnabled } from "@react-native-firebase/analytics";
import mobileAds, { AdsConsent } from "react-native-google-mobile-ads";

import {
  DENIED_CONSENT,
  checkConsent,
  disableAnalytics,
  initializeAdsSdk,
  resetConsentFlow,
} from "./consent";

jest.mock("react-native-google-mobile-ads", () => ({
  __esModule: true,
  default: jest.fn(() => ({
    initialize: jest.fn().mockResolvedValue([]),
  })),
  AdsConsent: {
    gatherConsent: jest.fn(),
  },
  AdsConsentStatus: {
    UNKNOWN: "UNKNOWN",
    REQUIRED: "REQUIRED",
    NOT_REQUIRED: "NOT_REQUIRED",
    OBTAINED: "OBTAINED",
  },
  AdsConsentPrivacyOptionsRequirementStatus: {
    UNKNOWN: "UNKNOWN",
    REQUIRED: "REQUIRED",
    NOT_REQUIRED: "NOT_REQUIRED",
  },
}));

jest.mock("@/services/privacy-preferences", () => ({
  getAnalyticsPreference: jest.fn(() => null),
  getAdsPersonalizationPreference: jest.fn(() => null),
}));

jest.mock("@/services/storage-kv", () => ({
  storage: {
    getBoolean: jest.fn(() => false),
    set: jest.fn(),
    remove: jest.fn(),
  },
}));

jest.mock("@/modules/meta-audience-network-bridge", () => ({
  setMetaAdvertiserTrackingEnabled: jest.fn(() => true),
}));

jest.mock("@react-native-firebase/analytics", () => ({
  getAnalytics: jest.fn(() => ({ app: "test" })),
  setAnalyticsCollectionEnabled: jest.fn().mockResolvedValue(undefined),
}));

const consentInfo = (overrides: Record<string, unknown> = {}) => ({
  status: "OBTAINED",
  canRequestAds: true,
  privacyOptionsRequirementStatus: "NOT_REQUIRED",
  isConsentFormAvailable: true,
  ...overrides,
});

describe("Helper/Consent", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetConsentFlow();
  });

  describe("checkConsent()", () => {
    it("enables analytics and ads when consent was obtained", async () => {
      (AdsConsent.gatherConsent as jest.Mock).mockResolvedValue(consentInfo());

      const resolution = await checkConsent();

      expect(resolution).toEqual({
        canRequestAds: true,
        consentGranted: true,
        analyticsAllowed: true,
        personalizedAdsAllowed: true,
        privacyOptionsRequired: false,
      });
      expect(setAnalyticsCollectionEnabled).toHaveBeenCalledWith({ app: "test" }, true);
    });

    it("keeps both on when no consent is required", async () => {
      (AdsConsent.gatherConsent as jest.Mock).mockResolvedValue(
        consentInfo({ status: "NOT_REQUIRED" })
      );

      const resolution = await checkConsent();

      expect(resolution.canRequestAds).toBe(true);
      expect(resolution.analyticsAllowed).toBe(true);
    });

    it("keeps the app free of personalized ads when the form was dismissed", async () => {
      (AdsConsent.gatherConsent as jest.Mock).mockResolvedValue(
        consentInfo({ status: "REQUIRED", canRequestAds: false })
      );

      const resolution = await checkConsent();

      expect(resolution.canRequestAds).toBe(false);
      expect(resolution.personalizedAdsAllowed).toBe(false);
      expect(setAnalyticsCollectionEnabled).toHaveBeenCalledWith({ app: "test" }, false);
    });

    it("fails closed when the flow throws", async () => {
      (AdsConsent.gatherConsent as jest.Mock).mockRejectedValue(new Error("network"));

      const resolution = await checkConsent();

      expect(resolution).toEqual(DENIED_CONSENT);
      expect(setAnalyticsCollectionEnabled).toHaveBeenCalledWith({ app: "test" }, false);
    });

    it("asks Google only once per process", async () => {
      (AdsConsent.gatherConsent as jest.Mock).mockResolvedValue(consentInfo());

      await Promise.all([checkConsent(), checkConsent()]);
      await checkConsent();

      expect(AdsConsent.gatherConsent).toHaveBeenCalledTimes(1);
    });

    it("respects an explicit analytics opt-out even with consent", async () => {
      (AdsConsent.gatherConsent as jest.Mock).mockResolvedValue(consentInfo());
      const preferences = jest.requireMock<{
        getAnalyticsPreference: jest.Mock;
      }>("@/services/privacy-preferences");
      preferences.getAnalyticsPreference.mockReturnValue(false);

      const resolution = await checkConsent();

      expect(resolution.analyticsAllowed).toBe(false);
      expect(resolution.personalizedAdsAllowed).toBe(true);

      preferences.getAnalyticsPreference.mockReturnValue(null);
    });

    it("reports when the privacy options entry point is required", async () => {
      (AdsConsent.gatherConsent as jest.Mock).mockResolvedValue(
        consentInfo({ privacyOptionsRequirementStatus: "REQUIRED" })
      );

      const resolution = await checkConsent();

      expect(resolution.privacyOptionsRequired).toBe(true);
    });
  });

  describe("initializeAdsSdk()", () => {
    it("initialises the SDK and reports success", async () => {
      await expect(initializeAdsSdk()).resolves.toBe(true);
      expect(mobileAds).toHaveBeenCalled();
    });

    it("reports failure without throwing", async () => {
      (mobileAds as unknown as jest.Mock).mockReturnValueOnce({
        initialize: jest.fn().mockRejectedValue(new Error("boom")),
      });

      await expect(initializeAdsSdk()).resolves.toBe(false);
    });
  });

  describe("disableAnalytics()", () => {
    it("turns collection off", async () => {
      await disableAnalytics();

      expect(setAnalyticsCollectionEnabled).toHaveBeenCalledWith({ app: "test" }, false);
      expect(getAnalytics).toHaveBeenCalled();
    });
  });
});
