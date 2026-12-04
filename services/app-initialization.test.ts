import * as SplashScreen from "expo-splash-screen";

import { AnalyticsService } from "@/services/analytics";

import { clearAppCache } from "@/services/cache-cleanup";
import {
  handleInitialNotification,
  optimizeNotifications,
  setAppReady,
  setupNotificationListeners,
  setupNotifications,
  updateUserStreak,
} from "@/services/notification-service";

import {
  hideSplashScreen,
  initializeLocalServices,
  initializeNotifications,
  logAppOpenEvent,
} from "./app-initialization";

jest.mock("expo-splash-screen", () => ({
  hideAsync: jest.fn(),
}));

jest.mock("@/services/analytics", () => ({
  AnalyticsService: {
    logEvent: jest.fn(),
  },
}));

jest.mock("@/services/cache-cleanup", () => ({
  clearAppCache: jest.fn(),
}));

jest.mock("@/services/notification-service", () => ({
  setupNotificationListeners: jest.fn(),
  setupNotifications: jest.fn(),
  handleInitialNotification: jest.fn(),
  updateUserStreak: jest.fn(),
  optimizeNotifications: jest.fn(),
  setAppReady: jest.fn(),
}));

describe("app-initialization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("hides the splash screen", async () => {
    await hideSplashScreen();
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
  });

  it("logs the app open event", async () => {
    await logAppOpenEvent();

    expect(AnalyticsService.logEvent).toHaveBeenCalledWith("app_open", {});
  });

  it("initialises notifications", async () => {
    await initializeNotifications();

    expect(setupNotifications).toHaveBeenCalled();
    expect(setupNotificationListeners).toHaveBeenCalled();
    expect(optimizeNotifications).toHaveBeenCalled();
  });

  it("starts every service that does not need consent", async () => {
    await initializeLocalServices();

    expect(clearAppCache).toHaveBeenCalled();
    expect(updateUserStreak).toHaveBeenCalled();
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
    expect(setupNotifications).toHaveBeenCalled();
    expect(setAppReady).toHaveBeenCalled();

    jest.runAllTimers();
    expect(handleInitialNotification).toHaveBeenCalled();
  });
});
