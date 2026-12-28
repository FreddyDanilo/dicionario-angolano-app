import { Platform } from "react-native";
import {
  getTrackingPermissionsAsync,
  requestTrackingPermissionsAsync,
} from "expo-tracking-transparency";

import { setMetaAdvertiserTrackingEnabled } from "@/modules/meta-audience-network-bridge";

import {
  ATT_TIMEOUT_MS,
  ensureTrackingPermission,
  hasShownAttPrePrompt,
  registerAttPrePromptPresenter,
  resetAttPrePromptState,
  syncMetaAdvertiserTracking,
} from "./att";

jest.mock("expo-tracking-transparency", () => ({
  getTrackingPermissionsAsync: jest.fn(),
  requestTrackingPermissionsAsync: jest.fn(),
}));

jest.mock("@/modules/meta-audience-network-bridge", () => ({
  setMetaAdvertiserTrackingEnabled: jest.fn(() => true),
}));

const mockStorageMap = new Map<string, boolean>();
jest.mock("@/services/storage-kv", () => ({
  storage: {
    getBoolean: jest.fn((key: string) => mockStorageMap.get(key)),
    set: jest.fn((key: string, value: boolean) => {
      mockStorageMap.set(key, value);
    }),
    remove: jest.fn((key: string) => {
      mockStorageMap.delete(key);
    }),
  },
}));

const originalOS = Platform.OS;

const setPlatformOS = (os: "ios" | "android") => {
  Object.defineProperty(Platform, "OS", {
    configurable: true,
    value: os,
  });
};

describe("Helper/ATT", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStorageMap.clear();
    resetAttPrePromptState();
    setPlatformOS("ios");
  });

  afterAll(() => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: originalOS,
    });
  });

  it("uses a 60 second safety ceiling instead of an aggressive timeout", () => {
    expect(ATT_TIMEOUT_MS).toBe(60_000);
  });

  it("returns unavailable and skips Meta bridge on Android", async () => {
    setPlatformOS("android");

    await expect(ensureTrackingPermission()).resolves.toBe("unavailable");
    expect(getTrackingPermissionsAsync).not.toHaveBeenCalled();
    expect(setMetaAdvertiserTrackingEnabled).not.toHaveBeenCalled();
  });

  it("propagates granted status to Meta bridge when already determined", async () => {
    (getTrackingPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "granted",
      granted: true,
    });

    const presenter = jest.fn().mockResolvedValue(undefined);
    registerAttPrePromptPresenter(presenter);

    await expect(ensureTrackingPermission()).resolves.toBe("granted");
    expect(presenter).not.toHaveBeenCalled();
    expect(requestTrackingPermissionsAsync).not.toHaveBeenCalled();
    expect(setMetaAdvertiserTrackingEnabled).toHaveBeenCalledWith(true);
  });

  it("shows the ATT pre-prompt once when undetermined, then calls native ATT and Meta bridge", async () => {
    const order: string[] = [];
    (getTrackingPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "undetermined",
      granted: false,
    });
    (requestTrackingPermissionsAsync as jest.Mock).mockImplementation(() => {
      order.push("native_att");
      return Promise.resolve({ status: "granted", granted: true });
    });

    const presenter = jest.fn(() => {
      order.push("preprompt");
      return Promise.resolve();
    });
    registerAttPrePromptPresenter(presenter);

    const status = await ensureTrackingPermission();

    expect(status).toBe("granted");
    expect(order).toEqual(["preprompt", "native_att"]);
    expect(hasShownAttPrePrompt()).toBe(true);
    expect(setMetaAdvertiserTrackingEnabled).toHaveBeenCalledWith(true);

    // Second call while still undetermined must not repeat the pre-prompt.
    presenter.mockClear();
    await ensureTrackingPermission();
    expect(presenter).not.toHaveBeenCalled();
  });

  it("passes false to Meta bridge when ATT is denied", async () => {
    (getTrackingPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "undetermined",
      granted: false,
    });
    (requestTrackingPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "denied",
      granted: false,
    });

    await expect(ensureTrackingPermission()).resolves.toBe("denied");
    expect(setMetaAdvertiserTrackingEnabled).toHaveBeenCalledWith(false);
  });

  it("never throws when Meta bridge throws", () => {
    (setMetaAdvertiserTrackingEnabled as jest.Mock).mockImplementationOnce(() => {
      throw new Error("native bridge unavailable");
    });

    expect(syncMetaAdvertiserTracking("granted")).toBe(false);
  });
});
