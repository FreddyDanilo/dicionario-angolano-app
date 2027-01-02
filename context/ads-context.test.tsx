import { act, render, renderHook } from "@testing-library/react-native";
import { AppState, Text } from "react-native";

import {
  AdsProvider,
  INTERSTITIAL_NO_FILL_COOLDOWN_MS,
  MAX_INTERSTITIALS_PER_SESSION,
  useAds,
} from "./ads-context";

jest.mock("@/services/analytics", () => ({
  AnalyticsService: {
    logEvent: jest.fn(),
    recordError: jest.fn(),
    setUserProperties: jest.fn(),
    setEnabled: jest.fn(),
    isEnabled: jest.fn(() => false),
    logScreen: jest.fn(),
    logAdGateBlocked: jest.fn(),
    logAdRequest: jest.fn(),
    logAdLoaded: jest.fn(),
    logAdLoadFailed: jest.fn(),
    logAdShown: jest.fn(),
    logAdShowFailed: jest.fn(),
    logPaidAdImpression: jest.fn(),
  },
}));

jest.mock("@/services/network-status", () => ({
  markAdDeliveryHealthy: jest.fn(),
}));

jest.mock("@/hooks/use-network-status", () => ({
  useNetworkStatus: jest.fn(),
}));

jest.mock("@/context/language-context", () => ({
  useLanguage: jest.fn(() => ({ locale: "pt", t: {} })),
}));

jest.mock("@/services/ad-free-session", () => ({
  getAdFreeUntil: jest.fn(() => 0),
  subscribeAdFreeSession: jest.fn(() => jest.fn()),
}));

jest.mock("react-native-google-mobile-ads", () => ({
  TestIds: { INTERSTITIAL: "test-interstitial" },
  NativeAdChoicesPlacement: { TOP_RIGHT: 1 },
  useInterstitialAd: jest.fn(),
}));

jest.mock("@/context/monetization-context", () => ({
  useMonetization: jest.fn(),
}));

const analytics = jest.requireMock("@/services/analytics");
const networkService = jest.requireMock("@/services/network-status");
const networkHook = jest.requireMock("@/hooks/use-network-status");
const adFreeSession = jest.requireMock("@/services/ad-free-session");
const adsModule = jest.requireMock("react-native-google-mobile-ads");
const monetization = jest.requireMock("@/context/monetization-context");

const mockConsent = {
  canRequestAds: true,
  analyticsAllowed: true,
  personalizedAdsAllowed: true,
  privacyOptionsRequired: false,
};

interface MockAd {
  status: string;
  error: unknown;
  revenue: unknown;
  load: jest.Mock;
  show: jest.Mock;
  destroy: jest.Mock;
}

let ad: MockAd;

const setNetwork = (isOnline: boolean | null) => {
  networkHook.useNetworkStatus.mockReturnValue({
    isOnline,
    isOffline: isOnline === false,
    connectionType: isOnline === false ? "none" : "wifi",
    refresh: jest.fn().mockResolvedValue(isOnline === true),
  });
};

const DummyComponent = () => <Text>Ads Ready</Text>;

describe("Context/AdsContext", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(AppState, "currentState", {
      configurable: true,
      value: "active",
    });
    adFreeSession.getAdFreeUntil.mockReturnValue(0);
    adFreeSession.subscribeAdFreeSession.mockImplementation(() => jest.fn());
    setNetwork(true);

    monetization.useMonetization.mockReturnValue({
      isAdSdkReady: true,
      consent: mockConsent,
    });

    ad = {
      status: "idle",
      error: null,
      revenue: null,
      load: jest.fn(),
      show: jest.fn(),
      destroy: jest.fn(),
    };
    adsModule.useInterstitialAd.mockImplementation(() => ad);
  });

  it("renders its children", async () => {
    const { getByText } = await render(
      <AdsProvider>
        <DummyComponent />
      </AdsProvider>
    );

    expect(getByText("Ads Ready")).toBeTruthy();
  });

  it("exposes a 60 second cooldown between interstitials", async () => {
    const { result } = await renderHook(() => useAds(), { wrapper: AdsProvider });

    expect(result.current.minInterstitialInterval).toBe(60_000);
  });

  it("refuses to play an interstitial before consent allows ads", async () => {
    monetization.useMonetization.mockReturnValue({
      isAdSdkReady: true,
      consent: { ...mockConsent, canRequestAds: false },
    });

    const { result } = await renderHook(() => useAds(), { wrapper: AdsProvider });

    expect(result.current.playInterstitial()).toBe(false);
  });

  it("keeps auto-load disabled and preloads on demand via prepareInterstitial once online", async () => {
    setNetwork(true);
    ad.status = "idle";

    const { result } = await renderHook(() => useAds(), { wrapper: AdsProvider });

    expect(adsModule.useInterstitialAd).toHaveBeenLastCalledWith(
      expect.objectContaining({ autoLoad: false })
    );

    let prepared = false;
    await act(() => {
      prepared = result.current.prepareInterstitial();
    });

    expect(prepared).toBe(true);
    expect(ad.load).toHaveBeenCalledTimes(1);
  });

  it("shows an already-loaded ad while offline without requesting a new one", async () => {
    setNetwork(false);
    ad.status = "loaded";

    const { result } = await renderHook(() => useAds(), { wrapper: AdsProvider });

    let shown: boolean | undefined;
    await act(() => {
      shown = result.current.playInterstitial();
    });

    expect(shown).toBe(true);
    expect(ad.show).toHaveBeenCalledTimes(1);
    expect(ad.load).not.toHaveBeenCalled();
    expect(analytics.AnalyticsService.logEvent).toHaveBeenCalledWith(
      "interstitial_shown",
      { ad_unit: "test-interstitial" }
    );
  });

  it("does not schedule retries while offline or backgrounded", async () => {
    jest.useFakeTimers();
    try {
      setNetwork(true);
      Object.defineProperty(AppState, "currentState", {
        configurable: true,
        value: "background",
      });
      ad.status = "error";
      ad.error = { code: 2 };

      await renderHook(() => useAds(), { wrapper: AdsProvider });

      await act(async () => {
        await jest.advanceTimersByTimeAsync(200_000);
      });

      expect(ad.load).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("allows at most 1 foreground network retry and never loops on no-fill", async () => {
    jest.useFakeTimers();
    try {
      setNetwork(true);
      ad.status = "error";
      ad.error = { code: 2 };

      await renderHook(() => useAds(), { wrapper: AdsProvider });

      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });

      expect(ad.load).toHaveBeenCalledTimes(1);

      await act(async () => {
        await jest.advanceTimersByTimeAsync(200_000);
      });

      expect(ad.load).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("applies a 30s no_fill cooldown without background retry loops", async () => {
    jest.useFakeTimers();
    try {
      setNetwork(true);
      ad.status = "no-fill";

      const { result } = await renderHook(() => useAds(), { wrapper: AdsProvider });

      // Must NOT auto-retry on no-fill.
      await act(async () => {
        await jest.advanceTimersByTimeAsync(15_000);
      });
      expect(ad.load).not.toHaveBeenCalled();

      // Preparing during the 30s cooldown is blocked with no_fill_cooldown.
      ad.status = "idle";
      let prepared = true;
      await act(() => {
        prepared = result.current.prepareInterstitial();
      });
      expect(prepared).toBe(false);
      expect(analytics.AnalyticsService.logAdGateBlocked).toHaveBeenCalledWith(
        expect.objectContaining({
          format: "interstitial",
          gateReason: "no_fill_cooldown",
        })
      );

      // After 30s cooldown expires, prepare succeeds again.
      await act(async () => {
        await jest.advanceTimersByTimeAsync(INTERSTITIAL_NO_FILL_COOLDOWN_MS);
      });
      await act(() => {
        prepared = result.current.prepareInterstitial();
      });
      expect(prepared).toBe(true);
      expect(ad.load).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("does NOT fire speculative auto-loads on network reconnect", async () => {
    setNetwork(false);
    ad.status = "error";

    const { rerender } = await renderHook(() => useAds(), { wrapper: AdsProvider });
    expect(ad.load).not.toHaveBeenCalled();

    setNetwork(true);
    await act(async () => {
      await rerender({});
    });

    expect(ad.load).not.toHaveBeenCalled();
  });

  it("marks a fresh fill as healthy delivery and logs paid_ad_impression on revenue", async () => {
    setNetwork(true);
    ad.status = "loaded";
    ad.revenue = {
      value: 0.025,
      valueMicros: "25000",
      currency: "USD",
      precision: 1,
      responseInfo: {
        responseId: "resp-int-1",
        loadedAdapterResponse: { adSourceName: "AdMob" },
      },
    };

    await renderHook(() => useAds(), { wrapper: AdsProvider });

    expect(networkService.markAdDeliveryHealthy).toHaveBeenCalled();
    expect(analytics.AnalyticsService.logPaidAdImpression).toHaveBeenCalledWith(
      expect.objectContaining({
        valueMicros: 25_000,
        currency: "USD",
        format: "interstitial",
        adSource: "AdMob",
        floorTier: "all_prices",
        personalized: true,
      })
    );
  });

  it("enforces the per-session interstitial cap and stops preloading once reached", async () => {
    jest.useFakeTimers();
    try {
      setNetwork(true);
      ad.status = "loaded";

      const { result } = await renderHook(() => useAds(), {
        wrapper: AdsProvider,
      });

      for (let i = 0; i < MAX_INTERSTITIALS_PER_SESSION; i++) {
        let shown = false;
        await act(() => {
          shown = result.current.playInterstitial();
        });
        expect(shown).toBe(true);

        await act(async () => {
          await jest.advanceTimersByTimeAsync(61_000);
        });
      }

      expect(ad.show).toHaveBeenCalledTimes(MAX_INTERSTITIALS_PER_SESSION);

      let blockedPlay = true;
      await act(() => {
        blockedPlay = result.current.playInterstitial();
      });
      expect(blockedPlay).toBe(false);

      ad.status = "idle";
      ad.load.mockClear();
      let blockedPrepare = true;
      await act(() => {
        blockedPrepare = result.current.prepareInterstitial();
      });
      expect(blockedPrepare).toBe(false);
      expect(ad.load).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("pauses interstitial preloading and playback while 1h ad-free mode is active", async () => {
    setNetwork(true);
    ad.status = "loaded";
    adFreeSession.getAdFreeUntil.mockReturnValue(Date.now() + 60 * 60 * 1000);

    const { result } = await renderHook(() => useAds(), { wrapper: AdsProvider });

    expect(result.current.isAdFreeActive).toBe(true);
    expect(result.current.isInterstitialReady).toBe(false);

    let shown = true;
    await act(() => {
      shown = result.current.playInterstitial();
    });
    expect(shown).toBe(false);
    expect(ad.show).not.toHaveBeenCalled();
  });
});
