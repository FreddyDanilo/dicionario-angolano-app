import { getAnalytics, logEvent, logScreenView, setUserProperties } from "@react-native-firebase/analytics";

import { AnalyticsService } from "./analytics-service";

jest.mock("@react-native-firebase/analytics", () => ({
  getAnalytics: jest.fn(() => ({ app: "test" })),
  logEvent: jest.fn(),
  logScreenView: jest.fn().mockResolvedValue(undefined),
  setUserProperties: jest.fn().mockResolvedValue(undefined),
}));

describe("Service/Analytics", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AnalyticsService.reset();
  });

  it("drops events until consent enables collection", () => {
    AnalyticsService.logEvent("app_open", {});

    expect(logEvent).not.toHaveBeenCalled();
    expect(getAnalytics).not.toHaveBeenCalled();
  });

  it("sends typed events once collection is enabled", () => {
    AnalyticsService.setEnabled(true);

    AnalyticsService.logEvent("word_viewed", {
      word: "kuanza",
      source: "search",
      has_audio: true,
      has_examples: false,
      is_sensitive: false,
    });

    expect(logEvent).toHaveBeenCalledWith(
      { app: "test" },
      "word_viewed",
      expect.objectContaining({ word: "kuanza", source: "search" })
    );
  });

  it("caches the analytics instance across events", () => {
    AnalyticsService.setEnabled(true);

    AnalyticsService.logEvent("app_open", {});
    AnalyticsService.logEvent("privacy_options_opened", {});

    expect(getAnalytics).toHaveBeenCalledTimes(1);
  });

  it("truncates long string parameters", () => {
    AnalyticsService.setEnabled(true);

    AnalyticsService.logEvent("search", { search_term: "a".repeat(200) });

    expect(logEvent).toHaveBeenCalledWith(
      { app: "test" },
      "search",
      expect.objectContaining({ search_term: "a".repeat(100) })
    );
  });

  it("reports screens through logScreenView", () => {
    AnalyticsService.setEnabled(true);

    AnalyticsService.logScreen("word", "/word/kuanza");

    expect(logScreenView).toHaveBeenCalledWith(
      { app: "test" },
      { screen_name: "word", screen_class: "/word/kuanza" }
    );
  });

  it("sets user properties only when enabled", () => {
    AnalyticsService.setUserProperties({ locale: "pt" });
    expect(setUserProperties).not.toHaveBeenCalled();

    AnalyticsService.setEnabled(true);
    AnalyticsService.setUserProperties({ locale: "pt" });

    expect(setUserProperties).toHaveBeenCalledWith({ app: "test" }, { locale: "pt" });
  });

  it("maps recordError to a non-fatal app_exception", () => {
    AnalyticsService.setEnabled(true);

    AnalyticsService.recordError("app_initialization", new Error("boom"));

    expect(logEvent).toHaveBeenCalledWith(
      { app: "test" },
      "app_exception",
      { description: "boom", fatal: false, context: "app_initialization" }
    );
  });

  it("never throws when the native module fails", () => {
    AnalyticsService.setEnabled(true);
    (logEvent as jest.Mock).mockImplementationOnce(() => {
      throw new Error("native failure");
    });

    expect(() => AnalyticsService.logEvent("app_open", {})).not.toThrow();
  });

  it("stops sending after consent is revoked", () => {
    AnalyticsService.setEnabled(true);
    AnalyticsService.setEnabled(false);

    AnalyticsService.logEvent("app_open", {});

    expect(logEvent).not.toHaveBeenCalled();
  });

  it("throttles ad_gate_blocked per format|surface|gateReason key for 15 seconds", () => {
    jest.useFakeTimers();
    try {
      AnalyticsService.setEnabled(true);

      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: "word_navigation",
        gateReason: "cooldown",
        connectionType: "wifi",
        personalized: true,
      });
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: "word_navigation",
        gateReason: "cooldown",
        connectionType: "wifi",
        personalized: true,
      });

      expect(logEvent).toHaveBeenCalledTimes(1);

      // Different gateReason is not throttled by the first key.
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: "word_navigation",
        gateReason: "offline",
        connectionType: "none",
        personalized: false,
      });
      expect(logEvent).toHaveBeenCalledTimes(2);

      // After 15 seconds, the original key can fire again.
      jest.advanceTimersByTime(15_000);
      AnalyticsService.logAdGateBlocked({
        format: "interstitial",
        surface: "word_navigation",
        gateReason: "cooldown",
        connectionType: "wifi",
        personalized: true,
      });
      expect(logEvent).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });
});
