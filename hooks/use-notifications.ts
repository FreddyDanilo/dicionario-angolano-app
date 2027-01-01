import { useState, useEffect } from "react";
import {
  schedulePersonalizedNotification,
  updateUserStreak,
  listScheduledNotifications,
} from "@/services/notification-service";
import { KVStore } from "@/services/storage-kv";
import { AnalyticsService } from "@/services/analytics";
/**
 * Notification schedule preferences persisted under `notificationPreferences`.
 */
interface NotificationPreferences {
  /** Whether the daily morning word reminder is scheduled. */
  morningEnabled: boolean;
  /** Whether the daily afternoon curiosity reminder is scheduled. */
  afternoonEnabled: boolean;
  /** Whether the weekly weekend special is scheduled. */
  weekendEnabled: boolean;
  /** Whether streak reminders are scheduled for users on a streak longer than two days. */
  streakEnabled: boolean;
  /** Hour of day (0-23) for the morning reminder; defaults to 9. */
  morningHour: number;
  /** Hour of day (0-23) for the afternoon reminder; defaults to 17. */
  afternoonHour: number;
}
/**
 * Provides notification preferences and the learning statistics behind them.
 *
 * Reads the persisted preferences and stats once on mount and mirrors them in
 * React state. The returned helpers persist preference changes to
 * AsyncStorage, reload the stats, and schedule milestone notifications when
 * the viewed-word count reaches 10, 50 or 100 and when the streak reaches 7
 * or 30 days.
 *
 * @returns The current `preferences` and `userStats`, plus the
 * `updatePreferences`, `loadUserStats`, `incrementWordCount`,
 * `celebrateStreak` and `getScheduledCount` helpers.
 */
export const useNotifications = () => {
  const [preferences, setPreferences] = useState<NotificationPreferences>({
    morningEnabled: true,
    afternoonEnabled: true,
    weekendEnabled: true,
    streakEnabled: true,
    morningHour: 9,
    afternoonHour: 17,
  });
  const [userStats, setUserStats] = useState({
    streakCount: 0,
    totalWordsViewed: 0,
    lastOpenDate: null as Date | null,
  });
  useEffect(() => {
    let active = true;

    void Promise.all([
      KVStore.getItem("notificationPreferences"),
      KVStore.getItem("learningStreak"),
      KVStore.getItem("totalWordsViewed"),
      KVStore.getItem("lastOpenDate"),
    ])
      .then(([savedPreferences, streak, totalWords, lastOpen]) => {
        if (!active) return;

        if (savedPreferences) {
          setPreferences((previous) => ({
            ...previous,
            ...(JSON.parse(savedPreferences) as Partial<NotificationPreferences>),
          }));
        }

        setUserStats({
          streakCount: parseInt(streak || "0", 10),
          totalWordsViewed: parseInt(totalWords || "0", 10),
          lastOpenDate: lastOpen ? new Date(lastOpen) : null,
        });
      })
      .catch((error) => {
        if (__DEV__) {
          console.warn("[Hooks/useNotifications] Failed to load preferences:", error);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const loadUserStats = async () => {
    try {
      const streak = await KVStore.getItem("learningStreak");
      const totalWords = await KVStore.getItem("totalWordsViewed");
      const lastOpen = await KVStore.getItem("lastOpenDate");
      setUserStats({
        streakCount: parseInt(streak || "0", 10),
        totalWordsViewed: parseInt(totalWords || "0", 10),
        lastOpenDate: lastOpen ? new Date(lastOpen) : null,
      });
    } catch (error) {
      if (__DEV__) {
        console.warn("[Hooks/useNotifications] Failed to load stats:", error);
      }
    }
  };

  const updatePreferences = async (
    newPreferences: Partial<NotificationPreferences>
  ) => {
    const updated = { ...preferences, ...newPreferences };
    setPreferences(updated);
    try {
      await KVStore.setItem(
        "notificationPreferences",
        JSON.stringify(updated)
      );

      AnalyticsService.logEvent("notifications_updated", {
        morning_enabled: updated.morningEnabled,
        afternoon_enabled: updated.afternoonEnabled,
        weekend_enabled: updated.weekendEnabled,
        streak_enabled: updated.streakEnabled,
      });
      if (typeof newPreferences.morningEnabled === "boolean") {
        AnalyticsService.logNotificationPreferenceChanged(
          "daily_word",
          newPreferences.morningEnabled,
        );
      }
      if (typeof newPreferences.afternoonEnabled === "boolean") {
        AnalyticsService.logNotificationPreferenceChanged(
          "curiosity",
          newPreferences.afternoonEnabled,
        );
      }
      if (typeof newPreferences.weekendEnabled === "boolean") {
        AnalyticsService.logNotificationPreferenceChanged(
          "weekend_special",
          newPreferences.weekendEnabled,
        );
      }
      if (typeof newPreferences.streakEnabled === "boolean") {
        AnalyticsService.logNotificationPreferenceChanged(
          "learning_streak",
          newPreferences.streakEnabled,
        );
      }
      AnalyticsService.setUserProperties({
        notifications_enabled: String(
          updated.morningEnabled ||
            updated.afternoonEnabled ||
            updated.weekendEnabled ||
            updated.streakEnabled
        ),
      });
    } catch {}
  };
  const incrementWordCount = async () => {
    const newCount = userStats.totalWordsViewed + 1;
    try {
      await KVStore.setItem("totalWordsViewed", newCount.toString());
      setUserStats((prev) => ({ ...prev, totalWordsViewed: newCount }));
      if (newCount === 10) {
        await schedulePersonalizedNotification(
          "Primeiro Marco!",
          "Você já explorou 10 palavras! Continue descobrindo a riqueza do português angolano.",
          5
        );
      } else if (newCount === 50) {
        await schedulePersonalizedNotification(
          "Explorador Dedicado!",
          "50 palavras exploradas! Você está se tornando um expert na cultura angolana.",
          5
        );
      } else if (newCount === 100) {
        await schedulePersonalizedNotification(
          "Mestre das Palavras!",
          "100 palavras! Sua jornada pelo português angolano é inspiradora!",
          5
        );
      }
    } catch {}
  };
  const celebrateStreak = async () => {
    await updateUserStreak();
    await loadUserStats();
    const newStreak = userStats.streakCount + 1;
    if (newStreak === 7) {
      await schedulePersonalizedNotification(
        "Uma Semana Completa!",
        "7 dias seguidos aprendendo! Você está criando um hábito incrível.",
        30
      );
    } else if (newStreak === 30) {
      await schedulePersonalizedNotification(
        "Um Mês de Dedicação!",
        "30 dias consecutivos! Você é verdadeiramente dedicado ao aprendizado.",
        30
      );
    }
  };
  const getScheduledCount = async (): Promise<number> => {
    try {
      const notifications = await listScheduledNotifications();
      return notifications.length;
    } catch {
      return 0;
    }
  };
  return {
    preferences,
    userStats,
    updatePreferences,
    incrementWordCount,
    celebrateStreak,
    getScheduledCount,
    loadUserStats,
  };
};
