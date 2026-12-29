import { AppState, type AppStateStatus } from "react-native";
import { NativeAd } from "react-native-google-mobile-ads";

import { DEFAULT_AD_KEYWORDS } from "@/constants/ads";
import { NativeAdPool, NATIVE_AD_TTL_MS } from "./native-ad-pool";

jest.mock("react-native-google-mobile-ads", () => ({
  TestIds: {
    NATIVE: "test-native",
    ADAPTIVE_BANNER: "test-banner",
    INTERSTITIAL: "test-interstitial",
  },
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
  });

  it("passes contextual keywords and word contentUrl when loading an ad", async () => {
    const ad = createMockNativeAd("ctx-1");
    (NativeAd.createForAdRequest as jest.Mock).mockResolvedValue(ad);

    const pool = new NativeAdPool(1);
    const acquired = await pool.acquire({
      personalizedAdsAllowed: true,
      word: "kamba",
      category: "substantivo",
    });

    expect(acquired).toBe(ad);
    expect(NativeAd.createForAdRequest).toHaveBeenCalledWith(
      "test-native",
      expect.objectContaining({
        requestNonPersonalizedAdsOnly: false,
        contentUrl: "https://dicionarioangolano.com/pt/word/kamba",
        keywords: expect.arrayContaining([
          ...DEFAULT_AD_KEYWORDS,
          "kamba",
          "substantivo",
        ]),
      })
    );

    pool.dispose();
  });

  it("reuses a released fresh ad immediately from the pool", async () => {
    const ad1 = createMockNativeAd("reuse-1");
    (NativeAd.createForAdRequest as jest.Mock)
      .mockResolvedValueOnce(ad1)
      .mockImplementation(() => new Promise(() => {}));

    const pool = new NativeAdPool(1);
    const first = await pool.acquire({ personalizedAdsAllowed: true });
    expect(first).toBe(ad1);

    pool.release(ad1, true);
    expect(pool.getStats().ready).toBe(1);

    // Resolves immediately with the released ad even while refill is pending.
    const second = await pool.acquire({ personalizedAdsAllowed: true });
    expect(second).toBe(ad1);

    pool.dispose();
  });

  it("deduplicates concurrent acquire calls while a request is in flight", async () => {
    let resolveFirst!: (ad: NativeAd) => void;
    const pending = new Promise<NativeAd>((resolve) => {
      resolveFirst = resolve;
    });
    const ad = createMockNativeAd("dedup-1");
    (NativeAd.createForAdRequest as jest.Mock)
      .mockReturnValueOnce(pending)
      .mockRejectedValue(new Error("no-fill"));

    const pool = new NativeAdPool(2);
    const p1 = pool.acquire({ personalizedAdsAllowed: true });
    const p2 = pool.acquire({ personalizedAdsAllowed: true });

    expect(NativeAd.createForAdRequest).toHaveBeenCalledTimes(1);

    resolveFirst(ad);
    const [first, second] = await Promise.all([p1, p2]);
    expect(first).toBe(ad);
    expect(second).toBeNull();

    pool.dispose();
  });

  it("evicts and destroys ads older than the 50 minute TTL", () => {
    jest.useFakeTimers();
    try {
      const ad = createMockNativeAd("ttl-1");
      const pool = new NativeAdPool(2, NATIVE_AD_TTL_MS);

      pool.release(ad, true, Date.now());
      expect(pool.getStats().ready).toBe(1);

      jest.advanceTimersByTime(NATIVE_AD_TTL_MS + 1);
      pool.pruneExpired();

      expect(pool.getStats().ready).toBe(0);
      expect(ad.destroy).toHaveBeenCalledTimes(1);

      pool.dispose();
    } finally {
      jest.useRealTimers();
    }
  });

  it("pauses network requests while the app is backgrounded", async () => {
    const pool = new NativeAdPool(2);
    appStateListener?.("background");

    const acquired = await pool.acquire({ personalizedAdsAllowed: true });
    expect(acquired).toBeNull();
    expect(NativeAd.createForAdRequest).not.toHaveBeenCalled();

    pool.dispose();
  });

  it("flushes cached ads when personalization preference changes", async () => {
    const adPersonalized = createMockNativeAd("p-1");
    const adNpa = createMockNativeAd("npa-1");
    (NativeAd.createForAdRequest as jest.Mock).mockResolvedValueOnce(adNpa);

    const pool = new NativeAdPool(2);
    pool.release(adPersonalized, true);
    expect(pool.getStats().ready).toBe(1);

    const acquired = await pool.acquire({ personalizedAdsAllowed: false });
    expect(adPersonalized.destroy).toHaveBeenCalledTimes(1);
    expect(acquired).toBe(adNpa);

    pool.dispose();
  });

  it("logs ad_load_failed instead of swallowing native load errors", async () => {
    (NativeAd.createForAdRequest as jest.Mock).mockRejectedValueOnce({
      code: 3,
      message: "No fill",
    });

    const pool = new NativeAdPool(1);
    const acquired = await pool.acquire({
      personalizedAdsAllowed: true,
      surface: "word_detail",
      connectionType: "cellular",
    });

    expect(acquired).toBeNull();
    expect(analytics.AnalyticsService.logAdRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "native",
        surface: "native_word_detail",
        connectionType: "cellular",
      })
    );
    expect(analytics.AnalyticsService.logAdLoadFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "native",
        surface: "native_word_detail",
        failureReason: "no_fill",
        errorCode: "code_3",
        connectionType: "cellular",
      })
    );

    pool.dispose();
  });
});
