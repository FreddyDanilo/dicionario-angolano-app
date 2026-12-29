import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import {
  REWARDED_FALLBACK_TIMEOUT_MS,
  REWARDED_PRIMARY_TIMEOUT_MS,
} from "@/constants/ads";
import { useRewardedAdFree } from "./use-rewarded-ad-free";

jest.mock("react-native-google-mobile-ads", () => ({
  TestIds: {
    REWARDED: "test-rewarded",
    REWARDED_INTERSTITIAL: "test-rewarded-interstitial",
  },
  useRewardedAd: jest.fn(),
  useRewardedInterstitialAd: jest.fn(),
}));

jest.mock("@/context/monetization-context", () => ({
  useMonetization: jest.fn(),
}));

jest.mock("@/context/ads-context", () => ({
  useAds: jest.fn(),
}));

jest.mock("@/services/ad-free-session", () => ({
  AD_FREE_DURATION_MS: 60 * 60 * 1000,
  grantAdFreeSession: jest.fn(),
}));

jest.mock("@/services/analytics", () => ({
  AnalyticsService: {
    logEvent: jest.fn(),
    logAdGateBlocked: jest.fn(),
    logAdRequest: jest.fn(),
    logAdLoaded: jest.fn(),
    logAdLoadFailed: jest.fn(),
    logAdShown: jest.fn(),
    logAdShowFailed: jest.fn(),
    logAdRewardedFallbackShown: jest.fn(),
    logAdRewardedFallbackFailed: jest.fn(),
  },
}));

const adsModule = jest.requireMock("react-native-google-mobile-ads");
const monetization = jest.requireMock("@/context/monetization-context");
const adsContext = jest.requireMock("@/context/ads-context");
const adFreeSession = jest.requireMock("@/services/ad-free-session");
const analytics = jest.requireMock("@/services/analytics");

interface MockRewardedHook {
  status: string;
  error: unknown;
  earnedReward: { type: string; amount: number } | null;
  revenue: {
    value: number;
    currency: string;
    precision: number;
    responseInfo?: { responseId?: string };
  } | null;
  load: jest.Mock;
  show: jest.Mock;
}

let primaryAd: MockRewardedHook;
let fallbackAd: MockRewardedHook;
let appStateListener: ((state: AppStateStatus) => void) | null = null;
let appStateSpy: jest.SpyInstance;

describe("Hooks/useRewardedAdFree", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    appStateListener = null;
    appStateSpy = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, handler) => {
        appStateListener = handler;
        return { remove: jest.fn() };
      });

    monetization.useMonetization.mockReturnValue({
      isAdSdkReady: true,
      consent: {
        canRequestAds: true,
        analyticsAllowed: true,
        personalizedAdsAllowed: true,
        privacyOptionsRequired: false,
      },
    });

    adsContext.useAds.mockReturnValue({
      isOffline: false,
      isAdFreeActive: false,
      adFreeRemainingMs: 0,
      connectionType: "wifi",
    });

    primaryAd = {
      status: "idle",
      error: null,
      earnedReward: null,
      revenue: null,
      load: jest.fn(),
      show: jest.fn(),
    };
    fallbackAd = {
      status: "idle",
      error: null,
      earnedReward: null,
      revenue: null,
      load: jest.fn(),
      show: jest.fn(),
    };

    adsModule.useRewardedAd.mockImplementation(() => primaryAd);
    adsModule.useRewardedInterstitialAd.mockImplementation(() => fallbackAd);
  });

  afterEach(() => {
    appStateSpy.mockRestore();
    jest.useRealTimers();
  });

  it("cascades from Tier 1 no-fill to Tier 2 Rewarded Interstitial and grants the 1h ad-free session", async () => {
    primaryAd.status = "loading";

    const { result, rerender } = await renderHook(() => useRewardedAdFree());

    let started = false;
    await act(() => {
      started = result.current.watchAdForAdFree();
    });
    expect(started).toBe(true);

    // Tier 1 fails with no-fill -> Tier 2 loads automatically.
    primaryAd.status = "no-fill";
    await act(async () => {
      await rerender({});
    });

    expect(fallbackAd.load).toHaveBeenCalledTimes(1);
    expect(analytics.AnalyticsService.logAdLoadFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "rewarded",
        surface: "ad_free_1h",
        failureReason: "no_fill",
      })
    );
    expect(analytics.AnalyticsService.logAdRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "rewarded_interstitial",
        surface: "ad_free_1h",
      })
    );

    // Stale Tier 1 error while Tier 2 is active must NOT cancel Tier 2.
    primaryAd.status = "error";
    primaryAd.error = { code: 2 };
    await act(async () => {
      await rerender({});
    });

    // Tier 2 loads -> shows immediately and logs fallback shown.
    fallbackAd.status = "loaded";
    await act(async () => {
      await rerender({});
    });

    expect(fallbackAd.show).toHaveBeenCalledTimes(1);
    expect(analytics.AnalyticsService.logAdShown).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "rewarded_interstitial",
        surface: "ad_free_1h",
        wasFallback: true,
      })
    );
    expect(
      analytics.AnalyticsService.logAdRewardedFallbackShown
    ).toHaveBeenCalledWith("ad_free_1h");

    // Tier 2 earns reward -> grants 1-hour ad-free session.
    fallbackAd.earnedReward = { type: "ad_free", amount: 1 };
    fallbackAd.revenue = {
      value: 0.015,
      currency: "USD",
      precision: 1,
      responseInfo: { responseId: "resp-tier2" },
    };
    await act(async () => {
      await rerender({});
    });

    expect(adFreeSession.grantAdFreeSession).toHaveBeenCalledWith(
      60 * 60 * 1000
    );
    expect(analytics.AnalyticsService.logEvent).toHaveBeenCalledWith(
      "ad_free_session_granted",
      { duration_minutes: 60 }
    );
    expect(analytics.AnalyticsService.logEvent).toHaveBeenCalledWith(
      "ad_impression",
      expect.objectContaining({
        ad_format: "rewarded_interstitial",
        value: 0.015,
        currency: "USD",
      })
    );
  });

  it("cascades to Tier 2 on 5s primary timeout and logs fallback failure when both tiers fail", async () => {
    jest.useFakeTimers();
    primaryAd.status = "loading";

    const { result, rerender } = await renderHook(() => useRewardedAdFree());

    await act(() => {
      result.current.watchAdForAdFree();
    });

    // Primary times out after 5s -> triggers Tier 2 load.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(REWARDED_PRIMARY_TIMEOUT_MS);
    });

    expect(analytics.AnalyticsService.logAdLoadFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "rewarded",
        failureReason: "timeout",
        errorCode: "timeout",
      })
    );
    expect(fallbackAd.load).toHaveBeenCalledTimes(1);

    // Tier 2 also fails with no-fill.
    fallbackAd.status = "no-fill";
    await act(async () => {
      await rerender({});
    });

    expect(
      analytics.AnalyticsService.logAdRewardedFallbackFailed
    ).toHaveBeenCalledWith("no_fill", "ad_free_1h");
    expect(adFreeSession.grantAdFreeSession).not.toHaveBeenCalled();
  });

  it("cancels pending Tier 2 attempt when backgrounded or explicitly cancelled", async () => {
    jest.useFakeTimers();
    primaryAd.status = "loading";

    const { result, rerender } = await renderHook(() => useRewardedAdFree());

    await act(() => {
      result.current.watchAdForAdFree();
    });

    primaryAd.status = "no-fill";
    await act(async () => {
      await rerender({});
    });
    expect(fallbackAd.load).toHaveBeenCalledTimes(1);

    // App moves to background -> cancels pending show.
    await act(() => {
      appStateListener?.("background");
    });

    // Even if Tier 2 later finishes loading or timer elapses, it must NOT show.
    fallbackAd.status = "loaded";
    await act(async () => {
      await rerender({});
      await jest.advanceTimersByTimeAsync(REWARDED_FALLBACK_TIMEOUT_MS);
    });

    expect(fallbackAd.show).not.toHaveBeenCalled();
  });

  it("logs ad_gate_blocked when user taps while offline", async () => {
    adsContext.useAds.mockReturnValue({
      isOffline: true,
      isAdFreeActive: false,
      adFreeRemainingMs: 0,
      connectionType: "none",
    });

    const { result } = await renderHook(() => useRewardedAdFree());

    let started = true;
    await act(() => {
      started = result.current.watchAdForAdFree();
    });

    expect(started).toBe(false);
    expect(analytics.AnalyticsService.logAdGateBlocked).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "rewarded",
        surface: "ad_free_1h",
        gateReason: "offline",
        connectionType: "none",
      })
    );
  });
});
