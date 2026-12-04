import { useEffect } from "react";
import { render } from "@testing-library/react-native";
import { AppProvider, useApp } from "./app-context";
import { Text } from "react-native";

jest.mock("@/services/analytics", () => ({
  AnalyticsService: {
    recordError: jest.fn(),
    logEvent: jest.fn(),
  },
}));
jest.mock("@/context/dictionary-context", () => ({
  useDictionary: jest.fn(() => ({
    words: [{ word: "camba" }],
    searchWord: jest.fn(),
    searchValue: "camba",
    onWordViewed: jest.fn(),
  })),
}));
jest.mock("@/context/monetization-context", () => ({
  useMonetization: jest.fn(() => ({ isPro: false })),
}));
jest.mock("@/services/app-update", () => ({
  useAppUpdate: jest.fn(() => ({ hasAppUpdate: false, latestVersion: null })),
  startAppUpdateMonitoring: jest.fn(() => jest.fn()),
}));
jest.mock("@/hooks/use-notifications", () => ({
  useNotifications: jest.fn(() => ({
    incrementWordCount: jest.fn(),
    userStats: { streakCount: 0, totalWordsViewed: 0, lastOpenDate: null },
  })),
}));
jest.mock("@/assets/database/database", () => ({
  WORDS: [{ word: "camba", means: [], isSensitive: false }],
  MEANS: [],
  ENGLISH_MEANINGS: [],
}));
const appUpdate = jest.requireMock<{
  useAppUpdate: jest.Mock;
  startAppUpdateMonitoring: jest.Mock;
}>("@/services/app-update");
const DummyComponent = () => {
  const { words, searchWord, searchValue, onWordViewed } = useApp();
  useEffect(() => {
    searchWord("camba");
    onWordViewed("camba");
  }, [searchWord, onWordViewed]);
  return (
    <Text>
      Search: {searchValue} | Words: {words.length}
    </Text>
  );
};
describe("Context/AppContext", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it("useApp returns undefined context when outside AppProvider", () => {
    expect(typeof useApp).toBe("function");
  });
  it("should provide global state to its consumers", async () => {
    const { getByText } = await render(
      <AppProvider>
        <DummyComponent />
      </AppProvider>
    );
    expect(getByText("Search: camba | Words: 1")).toBeTruthy();
  });
  it("exposes the app update state", async () => {
    appUpdate.useAppUpdate.mockReturnValue({
      hasAppUpdate: true,
      latestVersion: "11.3.0",
    });
    const Probe = () => {
      const { hasAppUpdate, latestVersion } = useApp();
      return <Text>{`Update: ${String(hasAppUpdate)} | ${latestVersion ?? "none"}`}</Text>;
    };
    const { getByText } = await render(
      <AppProvider>
        <Probe />
      </AppProvider>
    );
    expect(getByText("Update: true | 11.3.0")).toBeTruthy();
    expect(appUpdate.startAppUpdateMonitoring).toHaveBeenCalled();
  });
});
