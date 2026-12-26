import { fireEvent, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Linking, Platform } from "react-native";

import { URL } from "@/constants/urls";
import { UpdateButton } from "./update-button";

let mockHasAppUpdate = false;

jest.mock("@/context/app-context", () => ({
  useApp: () => ({ hasAppUpdate: mockHasAppUpdate }),
}));

jest.mock("@/services/app-update", () => ({
  useAppUpdate: () => ({
    hasAppUpdate: mockHasAppUpdate,
    latestVersion: null,
    inAppUpdateStatus: "idle",
    inAppUpdateProgress: null,
    canUseInAppUpdate: false,
  }),
  startAndroidFlexibleUpdate: jest.fn(() => Promise.resolve("fallback_store")),
  completeAndroidFlexibleUpdate: jest.fn(() => Promise.resolve(false)),
}));

jest.mock("@/context/language-context", () => ({
  useLanguage: () => ({
    t: {
      updateAvailable: "Atualização disponível",
      updateNow: "Atualizar",
    },
  }),
}));

jest.mock("lucide-react-native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");

  return {
    Download: () => React.createElement(View),
  };
});

jest.mock("@/components/ui/header-pressable", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { Pressable } = jest.requireActual<typeof import("react-native")>("react-native");

  return {
    HeaderPressable: ({ children, ...props }: { children?: ReactNode }) =>
      React.createElement(Pressable, props, children),
  };
});

describe("Components/UpdateButton", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHasAppUpdate = false;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("draws nothing while the installed build is current", async () => {
    const { queryByLabelText } = await render(<UpdateButton />);

    expect(queryByLabelText("Atualização disponível")).toBeNull();
  });

  it("opens the App Store on iOS when a newer build exists", async () => {
    mockHasAppUpdate = true;
    jest.replaceProperty(Platform, "OS", "ios");
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);

    const { getByLabelText } = await render(<UpdateButton />);
    await fireEvent.press(getByLabelText("Atualização disponível"));

    await waitFor(() => expect(openURL).toHaveBeenCalledWith(URL.apple_store));
  });

  it("opens Google Play on Android", async () => {
    mockHasAppUpdate = true;
    jest.replaceProperty(Platform, "OS", "android");
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);

    const { getByLabelText } = await render(<UpdateButton />);
    await fireEvent.press(getByLabelText("Atualização disponível"));

    await waitFor(() => expect(openURL).toHaveBeenCalledWith(URL.play_store));
  });

  it("falls back to market:// on Android and never throws", async () => {
    mockHasAppUpdate = true;
    jest.replaceProperty(Platform, "OS", "android");
    const openURL = jest
      .spyOn(Linking, "openURL")
      .mockRejectedValueOnce(new Error("browser unavailable"))
      .mockRejectedValueOnce(new Error("play store unavailable"));

    const { getByLabelText } = await render(<UpdateButton />);
    await fireEvent.press(getByLabelText("Atualização disponível"));

    await waitFor(() =>
      expect(openURL).toHaveBeenNthCalledWith(
        2,
        "market://details?id=com.freddudo.dicionariodeportuguesangola"
      )
    );
  });
});
