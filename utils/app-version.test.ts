import { Platform } from "react-native";

import {
  appVersionInfo,
  compareSemver,
  isVersionOlderThan,
  normalizeSemver,
  parseSemver,
} from "./app-version";

/** Mutable stand-in for the values read from `expo-constants`. */
interface MockConstants {
  expoConfig:
    | {
        version?: string;
        ios?: { buildNumber?: string };
        android?: { versionCode?: number };
      }
    | undefined;
  nativeApplicationVersion: string | null;
  nativeBuildVersion: string | null;
}

const mockConstants: MockConstants = {
  expoConfig: undefined,
  nativeApplicationVersion: null,
  nativeBuildVersion: null,
};

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockConstants.expoConfig;
    },
    get nativeApplicationVersion() {
      return mockConstants.nativeApplicationVersion;
    },
    get nativeBuildVersion() {
      return mockConstants.nativeBuildVersion;
    },
  },
}));

describe("Utils/AppVersion", () => {
  beforeEach(() => {
    mockConstants.expoConfig = {
      version: "11.2.0",
      ios: { buildNumber: "112" },
      android: { versionCode: 112 },
    };
    mockConstants.nativeApplicationVersion = null;
    mockConstants.nativeBuildVersion = null;
  });

  describe("appVersionInfo", () => {
    it("reads the binary's version, which is the one the store shows", () => {
      mockConstants.nativeApplicationVersion = "11.2.1";
      mockConstants.nativeBuildVersion = "113";

      expect(appVersionInfo()).toEqual({
        version: "11.2.1",
        build: "113",
        platform: Platform.OS,
      });
    });

    it("falls back to the config's version and build number", () => {
      expect(appVersionInfo()).toEqual({
        version: "11.2.0",
        build: "112",
        platform: Platform.OS,
      });
    });

    it("falls back to the Android version code when there is no iOS build number", () => {
      mockConstants.expoConfig = { version: "11.2.0", android: { versionCode: 112 } };

      expect(appVersionInfo().build).toBe("112");
    });

    it("survives a build that carries no version at all", () => {
      mockConstants.expoConfig = undefined;

      expect(appVersionInfo()).toEqual({
        version: "0",
        build: null,
        platform: Platform.OS,
      });
    });
  });

  describe("SemVer helpers", () => {
    it("parses valid 2-part, 3-part, prefixed and pre-release versions", () => {
      expect(parseSemver("15.0.3")).toEqual([15, 0, 3]);
      expect(parseSemver("v15.10.2")).toEqual([15, 10, 2]);
      expect(parseSemver("15.1")).toEqual([15, 1, 0]);
      expect(parseSemver(" 15.0.4-beta.1+112 ")).toEqual([15, 0, 4]);
      expect(normalizeSemver("v15.1")).toBe("15.1.0");
    });

    it("rejects non-version and malformed values", () => {
      expect(parseSemver("")).toBeNull();
      expect(parseSemver("0")).toBeNull();
      expect(parseSemver("Varies with device")).toBeNull();
      expect(parseSemver("<html>15.0.3</html>")).toBeNull();
      expect(parseSemver(null)).toBeNull();
      expect(parseSemver(undefined)).toBeNull();
      expect(parseSemver(1503)).toBeNull();
      expect(parseSemver("1".repeat(70))).toBeNull();
      expect(normalizeSemver("Varies with device")).toBeNull();
    });

    it("compares versions numerically rather than lexicographically", () => {
      expect(compareSemver("15.0.3", "15.0.10")).toBe(-1);
      expect(compareSemver("15.0.10", "15.0.3")).toBe(1);
      expect(compareSemver("15.0.3", "15.0.3")).toBe(0);
      expect(compareSemver("15.1", "15.1.0")).toBe(0);
      expect(compareSemver("15.0.3", "invalid")).toBeNull();
    });

    it("reports an update only when the installed version is strictly older", () => {
      expect(isVersionOlderThan("15.0.3", "15.0.4")).toBe(true);
      expect(isVersionOlderThan("15.0.3", "15.0.10")).toBe(true);
      expect(isVersionOlderThan("15.0.3", "15.0.3")).toBe(false);
      /* TestFlight / beta build ahead of the store must NEVER trigger an update prompt. */
      expect(isVersionOlderThan("15.0.4", "15.0.3")).toBe(false);
      expect(isVersionOlderThan("0", "15.0.3")).toBe(false);
      expect(isVersionOlderThan("15.0.3", "Varies with device")).toBe(false);
    });
  });
});
