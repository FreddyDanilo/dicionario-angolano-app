import {
  bucketLatencyMs,
  classifyAdError,
  mapNetworkStateToConnectionType,
  resolveBannerSurface,
  resolveNativeSurface,
} from "./ad-error-classifier";

describe("Utils/ad-error-classifier", () => {
  describe("classifyAdError", () => {
    it("classifies v17 no-fill hook status immediately", () => {
      expect(classifyAdError(null, "no-fill")).toEqual({
        reason: "no_fill",
        errorCode: "no_fill",
      });
    });

    it("classifies numeric and string GMA SDK error codes", () => {
      expect(classifyAdError({ code: 3 })).toEqual({
        reason: "no_fill",
        errorCode: "code_3",
      });
      expect(
        classifyAdError({ code: "googleMobileAds/mediation-no-fill" })
      ).toEqual({
        reason: "mediation_no_fill",
        errorCode: "mediation-no-fill",
      });
      expect(classifyAdError({ code: 2 })).toEqual({
        reason: "network_error",
        errorCode: "code_2",
      });
      expect(classifyAdError({ code: 0 })).toEqual({
        reason: "internal_error",
        errorCode: "code_0",
      });
      expect(classifyAdError({ code: 1 })).toEqual({
        reason: "invalid_request",
        errorCode: "code_1",
      });
      expect(classifyAdError({ code: 8 })).toEqual({
        reason: "app_id_missing",
        errorCode: "code_8",
      });
    });

    it("classifies errors by message when code is absent", () => {
      expect(
        classifyAdError(new Error("Mediation no fill from adapter"))
      ).toEqual({
        reason: "mediation_no_fill",
        errorCode: "mediation_no_fill",
      });
      expect(classifyAdError(new Error("No ad config available"))).toEqual({
        reason: "no_fill",
        errorCode: "no_fill",
      });
      expect(
        classifyAdError(new Error("Unable to resolve host googleads"))
      ).toEqual({
        reason: "network_error",
        errorCode: "network_error",
      });
    });

    it("sanitizes and truncates unknown error codes to <= 40 chars without PII", () => {
      const result = classifyAdError({
        code: "googleMobileAds/CUSTOM ERROR!! " + "x".repeat(60),
      });
      expect(result.reason).toBe("unknown");
      expect(result.errorCode.length).toBeLessThanOrEqual(40);
      expect(result.errorCode).toMatch(/^[a-z0-9_.-]+$/);
    });

    it("handles null or empty error payloads safely", () => {
      expect(classifyAdError(null)).toEqual({
        reason: "unknown",
        errorCode: "unknown",
      });
      expect(classifyAdError(undefined)).toEqual({
        reason: "unknown",
        errorCode: "unknown",
      });
    });
  });

  describe("bucketLatencyMs", () => {
    it("rounds positive durations and clamps out-of-range values", () => {
      expect(bucketLatencyMs(-5)).toBe(0);
      expect(bucketLatencyMs(Number.NaN)).toBe(0);
      expect(bucketLatencyMs(123.6)).toBe(124);
      expect(bucketLatencyMs(9_999_999)).toBe(3_600_000);
    });
  });

  describe("mapNetworkStateToConnectionType", () => {
    it("maps expo-network states to canonical connection types", () => {
      expect(mapNetworkStateToConnectionType(null)).toBe("unknown");
      expect(
        mapNetworkStateToConnectionType({
          type: "WIFI",
          isConnected: false,
          isInternetReachable: false,
        })
      ).toBe("none");
      expect(
        mapNetworkStateToConnectionType({
          type: "WIFI",
          isConnected: true,
          isInternetReachable: true,
        })
      ).toBe("wifi");
      expect(
        mapNetworkStateToConnectionType({
          type: "CELLULAR",
          isConnected: true,
          isInternetReachable: true,
        })
      ).toBe("cellular");
      expect(
        mapNetworkStateToConnectionType({
          type: "VPN",
          isConnected: true,
          isInternetReachable: true,
        })
      ).toBe("vpn");
      expect(
        mapNetworkStateToConnectionType({
          type: "BLUETOOTH",
          isConnected: true,
          isInternetReachable: true,
        })
      ).toBe("unknown");
    });
  });

  describe("surface resolvers", () => {
    it("resolves banner surfaces with banner_ prefix and length cap", () => {
      expect(resolveBannerSurface("home")).toBe("banner_home");
      expect(resolveBannerSurface("word_detail")).toBe("banner_word_detail");
      expect(resolveBannerSurface("banner_favorites")).toBe("banner_favorites");
      expect(resolveBannerSurface("   ")).toBe("banner_home");
    });

    it("resolves native surfaces for list and detail screens", () => {
      expect(resolveNativeSurface("home")).toBe("native_word_list");
      expect(resolveNativeSurface("search")).toBe("native_word_list");
      expect(resolveNativeSurface("word_detail")).toBe("native_word_detail");
      expect(resolveNativeSurface("other")).toBe("unknown");
    });
  });
});
