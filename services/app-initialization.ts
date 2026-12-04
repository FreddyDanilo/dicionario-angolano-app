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

/**
 * Registers the notification channel, listeners and schedules.
 *
 * Local notifications are not personal data collection, so this runs before
 * the consent flow instead of waiting for it.
 */
export const initializeNotifications = async (): Promise<void> => {
  try {
    await setupNotifications();
    await setupNotificationListeners();
    await optimizeNotifications();
  } catch (error) {
    if (__DEV__) console.warn("[AppInitialization] notifications failed:", error);
  }
};

/** Hides the native splash screen once the first screen is ready. */
export const hideSplashScreen = async (): Promise<void> => {
  try {
    await SplashScreen.hideAsync();
  } catch (error) {
    if (__DEV__) console.warn("[AppInitialization] splash hide failed:", error);
  }
};

/**
 * Logs the `app_open` event.
 *
 * Separated from the local setup because analytics must stay off until the
 * user has consented.
 */
export const logAppOpenEvent = (): Promise<void> => {
  AnalyticsService.logEvent("app_open", {});
  return Promise.resolve();
};

/**
 * Starts everything that does not need consent.
 *
 * Runs on every cold start: empties the cache, refreshes the streak and
 * registers notifications. It deliberately does not touch analytics or ads.
 */
export const initializeLocalServices = async (): Promise<void> => {
  try {
    clearAppCache();
    await updateUserStreak();
    await hideSplashScreen();
    await initializeNotifications();
    setAppReady();

    setTimeout(() => {
      void handleInitialNotification();
    }, 500);
  } catch (error) {
    AnalyticsService.recordError("app_initialization", error);
  }
};
