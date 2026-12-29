import { act, render, renderHook } from "@testing-library/react-native";
import { Text } from "react-native";

import {
  AdsProvider,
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
  },
}));

jest.mock("@/services/network-status", () => ({
  markAdDeliveryHealthy: jest.fn(),
}));

jest.mock("@/hooks/use-network-status", () => ({
  useNetworkStatus: jest.fn(),
}));

jest.mock("@/hooks/use-app-open-ad", () => ({
  useAppOpenAd: jest.fn(),
}));

jest.mock("@/services/ad-free-session", () => ({
  getAdFreeUntil: jest.fn(() => 0),
  subscribeAdFreeSession: jest.fn(() => jest.fn()),
}));

jest.mock("react-native-google-mobile-ads", () => ({
  TestIds: { INTERSTITIAL: "test-interstitial" },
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

/** Mutable stand-in for the interstitial hook result. */
interface MockAd {
  status: string;
  error: unknown;
  revenue: unknown;
  load: jest.Mock;
  show: jest.Mock;
  destroy: jest.Mock;
}

let ad: MockAd;

/**
 * Publishes the connectivity verdict returned by the mocked hook.
 *
 * @param isOnline Current connectivity state.
 */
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

  it("keeps auto-load disabled while connectivity is unknown", async () => {
    setNetwork(null);
    ad.status = "loaded";

    await renderHook(() => useAds(), { wrapper: AdsProvider });

    expect(adsModule.useInterstitialAd).toHaveBeenLastCalledWith(
      expect.objectContaining({ autoLoad: false })
    );
  });

  it("keeps auto-load disabled while offline", async () => {
    setNetwork(false);
    ad.status = "loaded";

    const { result } = await renderHook(() => useAds(), { wrapper: AdsProvider });

    expect(adsModule.useInterstitialAd).toHaveBeenLastCalledWith(
      expect.objectContaining({ autoLoad: false })
    );
    expect(result.current.isOffline).toBe(true);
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

  it("does not request a fill when playing offline with nothing loaded", async () => {
    setNetwork(false);
    ad.status = "idle";

    const { result } = await renderHook(() => useAds(), { wrapper: AdsProvider });

    let shown: boolean | undefined;
    await act(() => {
      shown = result.current.playInterstitial();
    });

    expect(shown).toBe(false);
    expect(ad.load).not.toHaveBeenCalled();
    expect(ad.show).not.toHaveBeenCalled();
  });

  it("does not schedule retries while offline", async () => {
    jest.useFakeTimers();
    try {
      setNetwork(false);
      ad.status = "error";

      await renderHook(() => useAds(), { wrapper: AdsProvider });

      await act(async () => {
        await jest.advanceTimersByTimeAsync(200_000);
      });

      expect(ad.load).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("retries with an explicit load after the backoff while online", async () => {
    jest.useFakeTimers();
    try {
      setNetwork(true);
      ad.status = "error";

      await renderHook(() => useAds(), { wrapper: AdsProvider });

      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });

      expect(ad.load).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("retries immediately when connectivity returns", async () => {
    setNetwork(false);
    ad.status = "error";

    const { rerender } = await renderHook(() => useAds(), { wrapper: AdsProvider });
    expect(ad.load).not.toHaveBeenCalled();

    setNetwork(true);
    await act(async () => {
      await rerender({});
    });

    expect(ad.load).toHaveBeenCalled();
  });

  it("marks a fresh fill as healthy delivery", async () => {
    setNetwork(true);
    ad.status = "loaded";

    await renderHook(() => useAds(), { wrapper: AdsProvider });

    expect(networkService.markAdDeliveryHealthy).toHaveBeenCalled();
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
      expect(analytics.AnalyticsService.logEvent).toHaveBeenCalledWith(
        "interstitial_skipped_session_cap",
        {
          shown_count: MAX_INTERSTITIALS_PER_SESSION,
          cap: MAX_INTERSTITIALS_PER_SESSION,
        }
      );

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

    ad.status = "idle";
    let prepared = true;
    await act(() => {
      prepared = result.current.prepareInterstitial();
    });
    expect(prepared).toBe(false);
    expect(ad.load).not.toHaveBeenCalled();
  });

  it("emits canonical ad_request, ad_loaded, ad_shown, and ad_gate_blocked events", async () => {
    setNetwork(true);
    ad.status = "idle";

    const { result, rerender } = await renderHook(() => useAds(), {
      wrapper: AdsProvider,
    });

    await act(() => {
      result.current.prepareInterstitial();
    });

    expect(analytics.AnalyticsService.logAdRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "interstitial",
        surface: "word_navigation",
        connectionType: "wifi",
        personalized: true,
      })
    );

    ad.status = "loaded";
    await act(async () => {
      await rerender({});
    });

    expect(analytics.AnalyticsService.logAdLoaded).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "interstitial",
        surface: "word_navigation",
        loadOrigin: "fresh",
      })
    );

    await act(() => {
      result.current.playInterstitial();
    });

    expect(analytics.AnalyticsService.logAdShown).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "interstitial",
        surface: "word_navigation",
        wasFallback: false,
      })
    );

    // Calling again immediately is blocked by cooldown.
    await act(() => {
      result.current.playInterstitial();
    });

    expect(analytics.AnalyticsService.logAdGateBlocked).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "interstitial",
        surface: "word_navigation",
        gateReason: "cooldown",
      })
    );
  });
});
