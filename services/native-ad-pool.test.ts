import { AppState, type AppStateStatus } from "react-native";
import { NativeAd } from "react-native-google-mobile-ads";

import * as AdsConstants from "@/constants/ads";
import { DEFAULT_AD_KEYWORDS } from "@/constants/ads";
import {
  NATIVE_HIGH_FLOOR_BYPASS_MS,
  NATIVE_NO_FILL_COOLDOWN_MS,
  NativeAdPool,
  NATIVE_AD_TTL_MS,
} from "./native-ad-pool";

jest.mock("react-native-google-mobile-ads", () => ({
  TestIds: {
    NATIVE: "test-native",
    ADAPTIVE_BANNER: "test-banner",
    INTERSTITIAL: "test-interstitial",
  },
  NativeAdChoicesPlacement: { TOP_RIGHT: 1 },
  NativeAd: {
    createForAdRequest: jest.fn(),
  },
}));

jest.mock("@/services/analytics", () => ({
  AnalyticsService: {
    logAdGateBlocked: jest.fn(),
    logAdRequest: jest.fn(),
    logAdLoaded: jest.fn(),
    logAdLoadFailed: jest.fn(),
    logAdShown: jest.fn(),
    logAdShowFailed: jest.fn(),
    logPaidAdImpression: jest.fn(),
  },
}));

const analytics = jest.requireMock("@/services/analytics");

const createMockNativeAd = (id: string) =>
  ({
    adUnitId: "test-native",
    responseId: id,
    headline: `Ad ${id}`,
    body: "Body",
    callToAction: "Open",
    destroy: jest.fn(),
    addAdEventListener: jest.fn(() => ({ remove: jest.fn() })),
  }) as unknown as NativeAd;

describe("Services/NativeAdPool", () => {
  let appStateListener: ((state: AppStateStatus) => void) | null = null;
  let addEventListenerSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    (NativeAd.createForAdRequest as jest.Mock).mockReset();
    appStateListener = null;
    Object.defineProperty(AppState, "currentState", {
      configurable: true,
      value: "active",
    });
    addEventListenerSpy = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, handler) => {
        appStateListener = handler;
        return { remove: jest.fn() };
      });
  });

  afterEach(() => {
    addEventListenerSpy.mockRestore();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("passes targeted keywords, IAB PPS, adChoicesPlacement TOP_RIGHT, and startVideoMuted", async () => {
    const ad = createMockNativeAd("ctx-1");
    (NativeAd.createForAdRequest as jest.Mock).mockResolvedValueOnce(ad);

    const pool = new NativeAdPool();
    const acquired = await pool.acquire({
      slotId: "word-detail-kamba",
      personalizedAdsAllowed: true,
      locale: "pt",
      word: "kamba",
      category: "substantivo",
    });

    expect(acquired).toBe(ad);
    expect(NativeAd.createForAdRequest).toHaveBeenCalledTimes(1);
    expect(NativeAd.createForAdRequest).toHaveBeenCalledWith(
      "test-native",
      expect.objectContaining({
        requestNonPersonalizedAdsOnly: false,
        contentUrl: "https://dicionarioangolano.com/pt/word/kamba",
        adChoicesPlacement: 1,
        startVideoMuted: true,
        publisherProvidedSignals: { IAB_CONTENT_2_2: [132, 136, 210] },
        publisherProvidedId: expect.stringMatching(/^[0-9a-f]{32}$/),
        keywords: expect.arrayContaining([
          ...DEFAULT_AD_KEYWORDS,
          "kamba",
          "substantivo",
        ]),
      })
    );

    pool.dispose();
  });

  it("isolates creatives by slotId, protects mounted slots, and rotates impressed slots after 45s once unmounted", async () => {
    jest.useFakeTimers();
    const ad1 = createMockNativeAd("slot-0-v1");
    const ad2 = createMockNativeAd("slot-0-v2");
    (NativeAd.createForAdRequest as jest.Mock)
      .mockResolvedValueOnce(ad1)
      .mockResolvedValueOnce(ad2);

    const pool = new NativeAdPool();
    const first = await pool.acquireSlot({
      slotId: "words-list-0",
      personalizedAdsAllowed: true,
      surface: "home",
    });
    expect(first?.ad).toBe(ad1);
    pool.retainSlot("words-list-0");

    // Mark impressed and advance 50s while still mounted -> must NOT destroy.
    pool.markImpressed("words-list-0");
    jest.advanceTimersByTime(50_000);
    pool.pruneExpired();
    expect(ad1.destroy).not.toHaveBeenCalled();

    // Unmount -> immediately destroys stale impressed ad.
    pool.releaseSlot("words-list-0");
    expect(ad1.destroy).toHaveBeenCalledTimes(1);

    // Next acquire fetches a fresh creative.
    const second = await pool.acquireSlot({
      slotId: "words-list-0",
      personalizedAdsAllowed: true,
      surface: "home",
    });
    expect(second?.ad).toBe(ad2);

    pool.dispose();
  });

  it("cascades High-Floor timeout (2.2s) to All-Prices, destroys late response, and fast-bypasses after 2 misses", async () => {
    jest.useFakeTimers();
    jest
      .spyOn(AdsConstants, "getNativeCascadeUnitIds")
      .mockReturnValue(["unit-high-floor", "unit-all-prices"]);

    let resolveLateHighFloor!: (ad: NativeAd) => void;
    const lateHighFloorAd = createMockNativeAd("late-hf");
    const allPricesAd1 = createMockNativeAd("ap-1");
    const allPricesAd2 = createMockNativeAd("ap-2");
    const allPricesAd3 = createMockNativeAd("ap-3");

    (NativeAd.createForAdRequest as jest.Mock)
      // Attempt 1: HF hangs past 2.2s, AP fills.
      .mockImplementationOnce(
        () =>
          new Promise<NativeAd>((resolve) => {
            resolveLateHighFloor = resolve;
          })
      )
      .mockResolvedValueOnce(allPricesAd1)
      // Attempt 2: HF returns no-fill -> triggers 2nd consecutive miss -> 30s bypass.
      .mockRejectedValueOnce({ code: 3, message: "No fill" })
      .mockResolvedValueOnce(allPricesAd2)
      // Attempt 3 (during bypass window): goes straight to All Prices!
      .mockResolvedValueOnce(allPricesAd3);

    const pool = new NativeAdPool();

    const p1 = pool.acquireSlot({
      slotId: "words-list-0",
      personalizedAdsAllowed: true,
      surface: "home",
    });
    await jest.advanceTimersByTimeAsync(2_250);
    const res1 = await p1;
    expect(res1?.ad).toBe(allPricesAd1);
    expect(res1?.floorTier).toBe("all_prices");

    // Late HF response arrives after timeout -> destroyed immediately!
    resolveLateHighFloor(lateHighFloorAd);
    await Promise.resolve();
    expect(lateHighFloorAd.destroy).toHaveBeenCalledTimes(1);

    // 2nd miss on High Floor -> bypass activates for 30s.
    const res2 = await pool.acquireSlot({
      slotId: "words-list-1",
      personalizedAdsAllowed: true,
      surface: "home",
    });
    expect(res2?.ad).toBe(allPricesAd2);

    // 3rd request skips High Floor directly.
    (NativeAd.createForAdRequest as jest.Mock).mockClear();
    const res3 = await pool.acquireSlot({
      slotId: "words-list-2",
      personalizedAdsAllowed: true,
      surface: "home",
    });
    expect(res3?.ad).toBe(allPricesAd3);
    expect(NativeAd.createForAdRequest).toHaveBeenCalledTimes(1);
    expect(NativeAd.createForAdRequest).toHaveBeenCalledWith(
      "unit-all-prices",
      expect.any(Object)
    );

    // After 30s bypass expires, High Floor is tried again.
    jest.advanceTimersByTime(NATIVE_HIGH_FLOOR_BYPASS_MS + 1);
    pool.dispose();
  });

  it("enforces a 45s per-surface no_fill cooldown when all tiers fail", async () => {
    jest.useFakeTimers();
    (NativeAd.createForAdRequest as jest.Mock).mockRejectedValueOnce({
      code: 3,
      message: "No fill",
    });

    const pool = new NativeAdPool();
    const first = await pool.acquire({
      slotId: "word-detail-1",
      personalizedAdsAllowed: true,
      surface: "word_detail",
      connectionType: "cellular",
    });
    expect(first).toBeNull();

    // Immediately retrying on the same surface is gated by no_fill_cooldown.
    const second = await pool.acquire({
      slotId: "word-detail-2",
      personalizedAdsAllowed: true,
      surface: "word_detail",
      connectionType: "cellular",
    });
    expect(second).toBeNull();
    expect(NativeAd.createForAdRequest).toHaveBeenCalledTimes(1);
    expect(analytics.AnalyticsService.logAdGateBlocked).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "native",
        surface: "native_word_detail",
        gateReason: "no_fill_cooldown",
      })
    );

    // After 45s cooldown expires, requests are allowed again.
    jest.advanceTimersByTime(NATIVE_NO_FILL_COOLDOWN_MS + 1);
    const freshAd = createMockNativeAd("after-cooldown");
    (NativeAd.createForAdRequest as jest.Mock).mockResolvedValueOnce(freshAd);

    const third = await pool.acquire({
      slotId: "word-detail-3",
      personalizedAdsAllowed: true,
      surface: "word_detail",
    });
    expect(third).toBe(freshAd);

    pool.dispose();
  });

  it("pauses network requests while backgrounded and prunes unmounted TTL-expired slots", async () => {
    jest.useFakeTimers();
    const ad = createMockNativeAd("ttl-1");
    (NativeAd.createForAdRequest as jest.Mock).mockResolvedValueOnce(ad);

    const pool = new NativeAdPool(8, NATIVE_AD_TTL_MS);
    await pool.acquire({ slotId: "words-list-0", personalizedAdsAllowed: true });

    jest.advanceTimersByTime(NATIVE_AD_TTL_MS + 1);
    pool.pruneExpired();
    expect(ad.destroy).toHaveBeenCalledTimes(1);

    appStateListener?.("background");
    const blocked = await pool.acquire({
      slotId: "words-list-1",
      personalizedAdsAllowed: true,
    });
    expect(blocked).toBeNull();

    pool.dispose();
  });
});
