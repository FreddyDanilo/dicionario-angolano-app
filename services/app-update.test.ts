import { AppState, Platform } from "react-native";

import { storage } from "@/services/storage-kv";
import {
  checkAppUpdate,
  checkOtaUpdateInBackground,
  extractPlayStoreVersion,
  FAILURE_BACKOFF_STEPS_MS,
  fetchLatestStoreVersion,
  getAppUpdateSnapshot,
  getDeviceRegionCode,
  OTA_CHECK_TTL_MS,
  resetAppUpdateForTests,
  startAppUpdateMonitoring,
  STORE_CHECK_TTL_MS,
  subscribeAppUpdate,
  UPDATE_FAIL_COUNT_KEY,
  UPDATE_LAST_CHECK_KEY,
  UPDATE_LAST_VERSION_KEY,
} from "./app-update";

jest.mock("@/utils/app-version", () => {
  const actual = jest.requireActual("@/utils/app-version");
  return {
    ...actual,
    appVersionInfo: jest.fn(),
  };
});

jest.mock("expo-localization", () => ({
  getLocales: jest.fn(),
}));

jest.mock("expo-updates", () => {
  const state = { isEnabled: false };

  return {
    get isEnabled() {
      return state.isEnabled;
    },
    setEnabledForTests: (enabled: boolean) => {
      state.isEnabled = enabled;
    },
    checkForUpdateAsync: jest.fn(),
    fetchUpdateAsync: jest.fn(),
  };
});

jest.mock("@/services/network-status", () => ({
  checkConnectivity: jest.fn(),
}));

jest.mock("@/services/analytics", () => ({
  AnalyticsService: {
    logEvent: jest.fn(),
  },
}));

jest.mock("@/services/storage-kv", () => {
  const values = new Map<string, string | number>();

  return {
    storage: {
      getString: (key: string) => {
        const value = values.get(key);
        return typeof value === "string" ? value : undefined;
      },
      getNumber: (key: string) => {
        const value = values.get(key);
        return typeof value === "number" ? value : undefined;
      },
      set: (key: string, value: string | number) => {
        values.set(key, value);
      },
      remove: (key: string) => {
        values.delete(key);
      },
      clearAll: () => {
        values.clear();
      },
    },
  };
});

jest.mock("@/utils/event-loop", () => ({
  afterInteractions: jest.fn(() => new Promise<void>(() => undefined)),
}));

const appVersion = jest.requireMock<{
  appVersionInfo: jest.Mock;
}>("@/utils/app-version");
const localization = jest.requireMock<{
  getLocales: jest.Mock;
}>("expo-localization");
const updates = jest.requireMock<{
  isEnabled: boolean;
  setEnabledForTests: (enabled: boolean) => void;
  checkForUpdateAsync: jest.Mock;
  fetchUpdateAsync: jest.Mock;
}>("expo-updates");
const network = jest.requireMock<{
  checkConnectivity: jest.Mock;
}>("@/services/network-status");
const storageMock = storage as typeof storage & { clearAll: () => void };

/**
 * Installs a fetch mock on the global object.
 *
 * @param mock Fetch mock.
 */
function setFetch(mock: jest.Mock): void {
  Object.assign(globalThis, { fetch: mock });
}

describe("Service/AppUpdate", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storageMock.clearAll();
    resetAppUpdateForTests();

    appVersion.appVersionInfo.mockReturnValue({
      version: "11.2.0",
      build: "112",
      platform: "ios",
    });
    localization.getLocales.mockReturnValue([{ regionCode: "AO" }]);
    network.checkConnectivity.mockResolvedValue({ isOnline: true, timestamp: 0 });
    updates.setEnabledForTests(false);
    updates.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
    updates.fetchUpdateAsync.mockResolvedValue({ isNew: false });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe("extractPlayStoreVersion", () => {
    it("extracts the version from the primary AF_initDataCallback markup", () => {
      expect(extractPlayStoreVersion(`...[[["11.3.0"]]]...`)).toBe("11.3.0");
    });

    it("extracts the version from softwareVersion metadata", () => {
      expect(extractPlayStoreVersion(`{"softwareVersion": "11.4.1"}`)).toBe("11.4.1");
    });

    it("extracts the version from the Current Version DOM fallback", () => {
      const html = `<div>Current Version</div><span><div><span>11.5</span></div></span>`;
      expect(extractPlayStoreVersion(html)).toBe("11.5.0");
    });

    it("rejects non-version strings like Varies with device", () => {
      expect(extractPlayStoreVersion(`[[["Varies with device"]]]`)).toBeNull();
      expect(extractPlayStoreVersion(`<html><body>No version</body></html>`)).toBeNull();
    });
  });

  describe("getDeviceRegionCode", () => {
    it("reads the 2-letter region code and falls back to US", () => {
      expect(getDeviceRegionCode()).toBe("AO");

      localization.getLocales.mockReturnValue([{ regionCode: "invalid" }]);
      expect(getDeviceRegionCode()).toBe("US");

      localization.getLocales.mockImplementation(() => {
        throw new Error("boom");
      });
      expect(getDeviceRegionCode()).toBe("US");
    });
  });

  describe("fetchLatestStoreVersion", () => {
    it("queries the iTunes Lookup with the device region and falls back to US", async () => {
      jest.replaceProperty(Platform, "OS", "ios");
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ resultCount: 0, results: [] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ resultCount: 1, results: [{ version: "11.3.0" }] }),
        });
      setFetch(fetchMock);

      const version = await fetchLatestStoreVersion();

      expect(version).toBe("11.3.0");
      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        "https://itunes.apple.com/lookup?id=6754894580&country=ao",
        expect.objectContaining({ headers: { "Cache-Control": "no-cache" } })
      );
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "https://itunes.apple.com/lookup?id=6754894580&country=us",
        expect.any(Object)
      );
    });

    it("returns null on non-ok HTTP responses", async () => {
      jest.replaceProperty(Platform, "OS", "ios");
      setFetch(jest.fn().mockResolvedValue({ ok: false, status: 503 }));

      await expect(fetchLatestStoreVersion()).resolves.toBeNull();
    });

    it("queries the Play Store with the device region and rejects oversized payloads", async () => {
      jest.replaceProperty(Platform, "OS", "android");
      const text = jest.fn();
      setFetch(
        jest.fn().mockResolvedValue({
          ok: true,
          headers: { get: () => String(10 * 1024 * 1024) },
          text,
        })
      );

      await expect(fetchLatestStoreVersion()).resolves.toBeNull();
      expect(text).not.toHaveBeenCalled();
    });

    it("aborts a stalled lookup after five seconds", async () => {
      jest.useFakeTimers();
      jest.replaceProperty(Platform, "OS", "ios");
      const signals: AbortSignal[] = [];

      setFetch(
        jest.fn((_url: string, init?: RequestInit) => {
          const signal = init?.signal;
          if (signal) {
            signals.push(signal);
          }
          return new Promise((_resolve, reject) => {
            signal?.addEventListener("abort", () => reject(new Error("aborted")));
          });
        })
      );

      const pending = fetchLatestStoreVersion();
      await jest.advanceTimersByTimeAsync(4000);
      expect(signals[0]?.aborted).toBe(false);

      await jest.advanceTimersByTimeAsync(1000);
      expect(signals[0]?.aborted).toBe(true);
      await expect(pending).resolves.toBeNull();
    });
  });

  describe("checkAppUpdate", () => {
    it("marks an update immediately when the store has a newer version", async () => {
      jest.replaceProperty(Platform, "OS", "ios");
      setFetch(
        jest.fn().mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({ resultCount: 1, results: [{ version: "11.3.0" }] }),
        })
      );
      const listener = jest.fn();
      const unsubscribe = subscribeAppUpdate(listener);

      expect(getAppUpdateSnapshot().hasAppUpdate).toBe(false);

      const result = await checkAppUpdate({ now: 1_000_000 });

      expect(result).toMatchObject({ hasAppUpdate: true, latestVersion: "11.3.0" });
      expect(getAppUpdateSnapshot().hasAppUpdate).toBe(true);
      expect(listener).toHaveBeenCalled();

      unsubscribe();
    });

    it("never marks a beta build that is ahead of the store", async () => {
      appVersion.appVersionInfo.mockReturnValue({ version: "11.4.0", build: "120", platform: "ios" });
      storage.set(UPDATE_LAST_VERSION_KEY, "11.3.0");
      jest.replaceProperty(Platform, "OS", "ios");
      setFetch(
        jest.fn().mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({ resultCount: 1, results: [{ version: "11.3.0" }] }),
        })
      );

      await expect(checkAppUpdate({ now: 1_000_000 })).resolves.toMatchObject({
        hasAppUpdate: false,
      });
    });

    it("skips the network while the six-hour TTL is fresh", async () => {
      const now = 100_000_000;
      storage.set(UPDATE_LAST_CHECK_KEY, String(now - STORE_CHECK_TTL_MS + 60_000));
      storage.set(UPDATE_LAST_VERSION_KEY, "11.3.0");
      const fetchMock = jest.fn();
      setFetch(fetchMock);

      const result = await checkAppUpdate({ now });

      expect(result.hasAppUpdate).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("applies backoff (15m -> 1h -> 6h) after store lookup failures", async () => {
      jest.replaceProperty(Platform, "OS", "android");
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        text: () => Promise.resolve("<html>changed markup</html>"),
      });
      setFetch(fetchMock);

      const t0 = 100_000_000;
      await checkAppUpdate({ now: t0 });
      expect(storageMock.getString(UPDATE_FAIL_COUNT_KEY)).toBe("1");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await checkAppUpdate({ now: t0 + 10 * 60 * 1000 });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await checkAppUpdate({ now: t0 + FAILURE_BACKOFF_STEPS_MS[0] });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(storageMock.getString(UPDATE_FAIL_COUNT_KEY)).toBe("2");

      await checkAppUpdate({
        now: t0 + FAILURE_BACKOFF_STEPS_MS[0] + 30 * 60 * 1000,
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("skips the lookup silently while offline", async () => {
      network.checkConnectivity.mockResolvedValue({ isOnline: false, timestamp: 0 });
      const fetchMock = jest.fn();
      setFetch(fetchMock);

      await checkAppUpdate({ now: 1_000_000 });

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("checkOtaUpdateInBackground", () => {
    it("respects the one-hour throttle and never reloads", async () => {
      const originalDev = (globalThis as { __DEV__?: boolean }).__DEV__;
      Object.defineProperty(globalThis, "__DEV__", {
        value: false,
        configurable: true,
        writable: true,
      });
      updates.setEnabledForTests(true);
      updates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
      updates.fetchUpdateAsync.mockResolvedValue({ isNew: true });

      try {
        const t0 = 50_000_000;
        await checkOtaUpdateInBackground({ now: t0 });
        expect(updates.checkForUpdateAsync).toHaveBeenCalledTimes(1);
        expect(updates.fetchUpdateAsync).toHaveBeenCalledTimes(1);

        await checkOtaUpdateInBackground({ now: t0 + OTA_CHECK_TTL_MS - 1000 });
        expect(updates.checkForUpdateAsync).toHaveBeenCalledTimes(1);

        await checkOtaUpdateInBackground({ now: t0 + OTA_CHECK_TTL_MS });
        expect(updates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
      } finally {
        Object.defineProperty(globalThis, "__DEV__", {
          value: originalDev,
          configurable: true,
          writable: true,
        });
      }
    });
  });

  describe("startAppUpdateMonitoring", () => {
    it("subscribes to AppState and cleans up on unmount", () => {
      const remove = jest.fn();
      jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove });

      const stop = startAppUpdateMonitoring();

      stop();

      expect(remove).toHaveBeenCalledTimes(1);
    });
  });
});
