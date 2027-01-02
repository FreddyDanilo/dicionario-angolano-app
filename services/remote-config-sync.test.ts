import {
  DEFAULT_REMOTE_ADS_CONFIG,
  getRemoteAdsConfig,
  resetRemoteAdsConfigForTesting,
  sanitizeRemoteAdsConfig,
  syncRemoteAdsConfig,
} from "./remote-config-sync";

describe("Services/remote-config-sync", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRemoteAdsConfigForTesting();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("clamps out-of-range values safely in sanitizeRemoteAdsConfig", () => {
    const sanitized = sanitizeRemoteAdsConfig({
      interstitialCooldownMs: 5_000,
      interstitialEveryNWords: 1,
      enableHighFloorCascade: false,
      highFloorLoadTimeoutMs: 99_999,
      nativePositions: [1, 4, 14, 24, 999],
      nativeRefreshAfterImpressionSec: 5,
      exercisesInterstitialEnabled: false,
    });

    expect(sanitized).toEqual({
      interstitialCooldownMs: 30_000,
      interstitialEveryNWords: 2,
      enableHighFloorCascade: false,
      highFloorLoadTimeoutMs: 6_000,
      nativePositions: [4, 14, 24],
      nativeRefreshAfterImpressionSec: 15,
      exercisesInterstitialEnabled: false,
    });
  });

  it("syncs remote adsConfig from /api/app-config and falls back cleanly on errors", async () => {
    globalThis.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          version: 1,
          adsConfig: {
            interstitialCooldownMs: 45_000,
            enableHighFloorCascade: true,
            exercisesInterstitialEnabled: true,
          },
        }),
    });

    const synced = await syncRemoteAdsConfig({ force: true });
    expect(synced.interstitialCooldownMs).toBe(45_000);
    expect(getRemoteAdsConfig().interstitialCooldownMs).toBe(45_000);

    // Network failure preserves the last valid config without throwing.
    globalThis.fetch = jest.fn().mockRejectedValueOnce(new Error("offline"));
    const preserved = await syncRemoteAdsConfig({ force: true });
    expect(preserved.interstitialCooldownMs).toBe(45_000);
  });

  it("returns built-in defaults before first sync", () => {
    expect(getRemoteAdsConfig()).toEqual(DEFAULT_REMOTE_ADS_CONFIG);
  });
});
