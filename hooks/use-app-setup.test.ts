import { renderHook, waitFor } from "@testing-library/react-native";

import { useAppSetup } from "./use-app-setup";

const mockCheckConsent = jest.fn();
const mockInitializeAdsSdk = jest.fn();
const mockInitializeLocalServices = jest.fn();
const mockInitializeNotifications = jest.fn();
const mockLogAppOpenEvent = jest.fn();

jest.mock("@/helpers/consent", () => ({
  checkConsent: () => mockCheckConsent(),
  initializeAdsSdk: (...args: unknown[]) => mockInitializeAdsSdk(...args),
  DENIED_CONSENT: {
    canRequestAds: false,
    analyticsAllowed: false,
    personalizedAdsAllowed: false,
    privacyOptionsRequired: false,
  },
}));

jest.mock("@/context/language-context", () => ({
  useLanguage: () => ({ locale: "pt" }),
}));

jest.mock("@/services/analytics", () => ({
  AnalyticsService: {
    setUserProperties: jest.fn(),
    logEvent: jest.fn(),
  },
}));

jest.mock("@/services/legal-consent", () => ({
  legalConsentGateSettled: () => Promise.resolve(),
}));

jest.mock("@/services/app-update", () => ({
  checkOtaUpdateInBackground: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/services/app-initialization", () => ({
  initializeLocalServices: () => mockInitializeLocalServices(),
  initializeNotifications: () => mockInitializeNotifications(),
  logAppOpenEvent: () => mockLogAppOpenEvent(),
}));

const allowedConsent = {
  canRequestAds: true,
  analyticsAllowed: true,
  personalizedAdsAllowed: true,
  privacyOptionsRequired: false,
};

describe("useAppSetup", () => {
  const setIsAdSdkReady = jest.fn();
  const setConsent = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockInitializeLocalServices.mockResolvedValue(undefined);
    mockInitializeNotifications.mockResolvedValue(undefined);
    mockLogAppOpenEvent.mockResolvedValue(undefined);
    mockCheckConsent.mockResolvedValue(allowedConsent);
    mockInitializeAdsSdk.mockResolvedValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("does nothing while the fonts are not ready", async () => {
    await renderHook(() => useAppSetup(false, null, setIsAdSdkReady, setConsent));

    jest.runAllTimers();

    expect(mockCheckConsent).not.toHaveBeenCalled();
    expect(setIsAdSdkReady).not.toHaveBeenCalled();
  });

  it("runs the local services and the consent flow when loaded", async () => {
    await renderHook(() => useAppSetup(true, null, setIsAdSdkReady, setConsent));

    jest.advanceTimersByTime(0);

    await waitFor(() => {
      expect(mockInitializeLocalServices).toHaveBeenCalled();
      expect(mockCheckConsent).toHaveBeenCalled();
      expect(setConsent).toHaveBeenCalledWith(allowedConsent);
      expect(setIsAdSdkReady).toHaveBeenCalledWith(true);
      expect(mockLogAppOpenEvent).toHaveBeenCalled();
    });
  });

  it("runs when font loading failed", async () => {
    await renderHook(() =>
      useAppSetup(false, new Error("font"), setIsAdSdkReady, setConsent)
    );

    jest.advanceTimersByTime(0);

    await waitFor(() => {
      expect(mockCheckConsent).toHaveBeenCalled();
      expect(setIsAdSdkReady).toHaveBeenCalledWith(true);
    });
  });

  it("does not log app open when analytics is denied", async () => {
    mockCheckConsent.mockResolvedValue({
      ...allowedConsent,
      analyticsAllowed: false,
      personalizedAdsAllowed: false,
    });

    await renderHook(() => useAppSetup(true, null, setIsAdSdkReady, setConsent));

    jest.advanceTimersByTime(0);

    await waitFor(() => {
      expect(setConsent).toHaveBeenCalledWith(
        expect.objectContaining({ analyticsAllowed: false })
      );
    });
    expect(mockLogAppOpenEvent).not.toHaveBeenCalled();
  });

  it("initializes notifications strictly after consent and ads SDK (UMP/ATT)", async () => {
    const order: string[] = [];
    mockCheckConsent.mockImplementation(() => {
      order.push("consent");
      return Promise.resolve(allowedConsent);
    });
    mockInitializeAdsSdk.mockImplementation(() => {
      order.push("ads_sdk");
      return Promise.resolve(true);
    });
    mockInitializeNotifications.mockImplementation(() => {
      order.push("notifications");
      return Promise.resolve();
    });

    await renderHook(() => useAppSetup(true, null, setIsAdSdkReady, setConsent));

    jest.advanceTimersByTime(0);

    await waitFor(() => {
      expect(mockInitializeNotifications).toHaveBeenCalledTimes(1);
    });

    expect(order).toEqual(["consent", "ads_sdk", "notifications"]);
  });
});
