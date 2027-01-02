import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import {
  REWARDED_FALLBACK_TIMEOUT_MS,
  REWARDED_PRIMARY_TIMEOUT_CELLULAR_MS,
  REWARDED_PRIMARY_TIMEOUT_MS,
} from "@/constants/ads";
import { useRewardedAdFree } from "./use-rewarded-ad-free";

jest.mock("react-native-google-mobile-ads", () => ({
  TestIds: {
    REWARDED: "test-rewarded",
    REWARDED_INTERSTITIAL: "test-rewarded-interstitial",
  },
  NativeAdChoicesPlacement: { TOP_RIGHT: 1 },
  useRewardedAd: jest.fn(),
  useRewardedInterstitialAd: jest.fn(),
}));

jest.mock("@/context/monetization-context", () => ({
  useMonetization: jest.fn(),
}));

jest.mock("@/context/language-context", () => ({
  useLanguage: jest.fn(() => ({ locale: "pt", t: {} })),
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
    logPaidAdImpression: jest.fn(),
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
    valueMicros?: string;
    currency: string;
    precision: number;
    responseInfo?: {
      responseId?: string;
      loadedAdapterResponse?: { adSourceName?: string };
    };
  } | null;
  load: jest.Mock;
  show: jest.Mock;
  destroy: jest.Mock;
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
      destroy: jest.fn(),
    };
    fallbackAd = {
      status: "idle",
      error: null,
      earnedReward: null,
      revenue: null,
      load: jest.fn(),
      show: jest.fn(),
      destroy: jest.fn(),
    };

    adsModule.useRewardedAd.mockImplementation(() => primaryAd);
    adsModule.useRewardedInterstitialAd.mockImplementation(() => fallbackAd);
  });

  afterEach(() => {
    appStateSpy.mockRestore();
    jest.useRealTimers();
  });

  it("does NOT speculatively preload on mount or reload after closing", async () => {
    const { rerender } = await renderHook(() => useRewardedAdFree());

    expect(primaryAd.load).not.toHaveBeenCalled();

    primaryAd.status = "closed";
    await act(async () => {
      await rerender({});
    });

    expect(primaryAd.load).not.toHaveBeenCalled();
  });

  it("cascades from Tier 1 no-fill to Tier 2 Rewarded Interstitial and grants 1h ad-free", async () => {
    primaryAd.status = "loading";

    const { result, rerender } = await renderHook(() => useRewardedAdFree());

    let started = false;
    await act(() => {
      started = result.current.watchAdForAdFree();
    });
    expect(started).toBe(true);

    // Tier 1 fails with no-fill -> destroys Tier 1 and loads Tier 2.
    primaryAd.status = "no-fill";
    await act(async () => {
      await rerender({});
    });

    expect(primaryAd.destroy).toHaveBeenCalledTimes(1);
    expect(fallbackAd.load).toHaveBeenCalledTimes(1);

    // Stale Tier 1 error while Tier 2 is active must NOT cancel Tier 2.
    primaryAd.status = "error";
    primaryAd.error = { code: 2 };
    await act(async () => {
      await rerender({});
    });

    // Tier 2 loads -> shows immediately.
    fallbackAd.status = "loaded";
    await act(async () => {
      await rerender({});
    });

    expect(fallbackAd.show).toHaveBeenCalledTimes(1);
    expect(
      analytics.AnalyticsService.logAdRewardedFallbackShown
    ).toHaveBeenCalledWith("ad_free_1h");

    // Tier 2 earns reward -> grants 1-hour ad-free session and logs paid_ad_impression.
    fallbackAd.earnedReward = { type: "ad_free", amount: 1 };
    fallbackAd.revenue = {
      value: 0.015,
      valueMicros: "15000",
      currency: "USD",
      precision: 1,
      responseInfo: {
        responseId: "resp-tier2",
        loadedAdapterResponse: { adSourceName: "AdMob" },
      },
    };
    await act(async () => {
      await rerender({});
    });

    expect(adFreeSession.grantAdFreeSession).toHaveBeenCalledWith(
      60 * 60 * 1000
    );
    expect(analytics.AnalyticsService.logPaidAdImpression).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "rewarded_interstitial",
        valueMicros: 15_000,
        currency: "USD",
        floorTier: "fallback",
        adSource: "AdMob",
      })
    );
  });

  it("destroys Tier 1 on 5s Wi-Fi timeout (6.5s cellular) before cascading to Tier 2", async () => {
    jest.useFakeTimers();
    adsContext.useAds.mockReturnValue({
      isOffline: false,
      isAdFreeActive: false,
      adFreeRemainingMs: 0,
      connectionType: "cellular",
    });
    primaryAd.status = "loading";

    const { result, rerender } = await renderHook(() => useRewardedAdFree());

    await act(() => {
      result.current.watchAdForAdFree();
    });

    // At 5s on cellular, should NOT have timed out yet.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(REWARDED_PRIMARY_TIMEOUT_MS);
    });
    expect(primaryAd.destroy).not.toHaveBeenCalled();

    // At 6.5s on cellular, destroys Tier 1 and cascades to Tier 2.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(
        REWARDED_PRIMARY_TIMEOUT_CELLULAR_MS - REWARDED_PRIMARY_TIMEOUT_MS
      );
    });

    expect(primaryAd.destroy).toHaveBeenCalledTimes(1);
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

  it("destroys active requests and cancels pending Tier 2 attempt when backgrounded", async () => {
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

    await act(() => {
      appStateListener?.("background");
    });
    expect(fallbackAd.destroy).toHaveBeenCalled();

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
