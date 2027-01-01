import * as Notifications from "expo-notifications";
import { KVStore } from "@/services/storage-kv";
import { Platform } from "react-native";
import { getRandomWord } from "@/data-access/get-random-word";
import { getWord } from "@/data-access/get-word";
import { AnalyticsService } from "@/services/analytics";
Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
});
enum NotificationType {
  DAILY_WORD = "daily_word",
  WEEKLY_CHALLENGE = "weekly_challenge",
  LEARNING_STREAK = "learning_streak",
  CURIOSITY = "curiosity",
  ACHIEVEMENT = "achievement",
  COMEBACK = "comeback",
  WEEKEND_SPECIAL = "weekend_special",
}
interface NotificationContent {
  title: string;
  subtitle: string;
  body: string;
  data: {
    type: NotificationType;
    word?: string;
    action?: string;
    streak?: number;
  };
  categoryIdentifier?: string;
}
interface ScheduleNotification {
  content: NotificationContent;
  hour: number;
  minute: number;
  identifier: string;
  repeats?: boolean;
  weekday?: number;
}
const notificationTemplates: Partial<
  Record<NotificationType, NotificationTemplate[]>
> = {
  [NotificationType.DAILY_WORD]: [
    {
      title: "Palavra Especial do Dia",
      subtitle: "Descubra algo novo em Angola",
      getBody: (word: string | number) =>
        `"${word}" - Uma palavra que vai surpreender você!`,
    },
    {
      title: "Momento de Aprender",
      subtitle: "Cultura angolana em uma palavra",
      getBody: (word: string | number) =>
        `Que tal conhecer "${word}"? Toque para descobrir!`,
    },
    {
      title: "Palavra em Destaque",
      subtitle: "Expanda seu vocabulário",
      getBody: (word: string | number) => `"${word}" - Você sabia que significa isso?`,
    },
  ],
  [NotificationType.WEEKLY_CHALLENGE]: [
    {
      title: "Desafio da Semana",
      subtitle: "Teste seus conhecimentos",
      getBody: () => "Quantas palavras angolanas você aprendeu esta semana?",
    },
  ],
  [NotificationType.LEARNING_STREAK]: [
    {
      title: "Sequência de Aprendizado",
      subtitle: "Você está indo muito bem!",
      getBody: (streak: string | number) =>
        `${streak} dias seguidos aprendendo! Continue assim!`,
    },
  ],
  [NotificationType.CURIOSITY]: [
    {
      title: "Você Sabia Que...",
      subtitle: "Curiosidades da cultura angolana",
      getBody: (word: string | number) =>
        `A palavra "${word}" tem uma origem fascinante!`,
    },
    {
      title: "Momento Curioso",
      subtitle: "Descoberta interessante",
      getBody: (word: string | number) => `"${word}" é usada de forma única em Angola!`,
    },
  ],
  [NotificationType.COMEBACK]: [
    {
      title: "Sentimos sua falta!",
      subtitle: "Novas palavras te aguardam",
      getBody: () => "Que tal voltar e descobrir palavras incríveis?",
    },
    {
      title: "Angola te chama de volta",
      subtitle: "Seu dicionário está esperando",
      getBody: () => "Há tantas palavras novas para explorar!",
    },
  ],
  [NotificationType.WEEKEND_SPECIAL]: [
    {
      title: "Fim de Semana Cultural",
      subtitle: "Tempo perfeito para aprender",
      getBody: (word: string | number) =>
        `Relaxe e descubra "${word}" neste fim de semana!`,
    },
  ],
};
interface NotificationTemplate {
  title: string;
  subtitle: string;
  getBody: (value: string | number) => string;
}

const scheduleNotification = async ({
  content,
  hour,
  minute,
  identifier,
  repeats = false,
  weekday,
}: ScheduleNotification) => {
  try {
    let trigger: Notifications.NotificationTriggerInput;
    if (weekday && Platform.OS === "ios") {
      trigger = {
        weekday,
        hour,
        minute,
        repeats: true,
        type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
      };
    } else if (weekday && Platform.OS === "android") {
      const now = new Date();
      const targetDate = new Date();
      targetDate.setHours(hour, minute, 0, 0);
      // `weekday` uses Expo/iOS convention (1 = Sunday .. 7 = Saturday); convert to JS 0..6.
      const targetJsDay = (weekday - 1) % 7;
      let daysUntilTarget = targetJsDay - now.getDay();
      if (daysUntilTarget < 0 || (daysUntilTarget === 0 && targetDate <= now)) {
        daysUntilTarget += 7;
      }
      targetDate.setDate(now.getDate() + daysUntilTarget);
      trigger = {
        date: targetDate,
        type: Notifications.SchedulableTriggerInputTypes.DATE,
      };
    } else if (repeats) {
      trigger = {
        hour,
        minute,
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
      };
    } else {
      const scheduleDate = new Date();
      scheduleDate.setHours(hour, minute, 0, 0);
      if (scheduleDate <= new Date()) {
        scheduleDate.setDate(scheduleDate.getDate() + 1);
      }
      trigger = {
        date: scheduleDate,
        type: Notifications.SchedulableTriggerInputTypes.DATE,
      };
    }
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: content.title,
        subtitle: content.subtitle,
        body: content.body,
        data: {
          ...content.data,
          deliveryKind: "scheduled",
          scheduledHour: hour,
          identifier,
        },
        categoryIdentifier: content.categoryIdentifier,
        sound: true,
      },
      trigger,
    });
    AnalyticsService.logNotificationScheduled(
      content.data.type,
      hour,
      identifier,
    );
  } catch { }
};
const scheduleWeeklyNotification = async (
  content: NotificationContent,
  hour: number,
  minute: number,
  identifier: string,
  weekday: number
) => {
  await scheduleNotification({
    content,
    hour,
    minute,
    identifier,
    repeats: Platform.OS === "ios",
    weekday,
  });
};
const getUserStats = async () => {
  try {
    const lastOpenDate = await KVStore.getItem("lastOpenDate");
    const streakCount = await KVStore.getItem("learningStreak");
    const totalWordsViewed = await KVStore.getItem("totalWordsViewed");
    const favoriteWords = await KVStore.getItem("words");
    return {
      lastOpenDate: lastOpenDate ? new Date(lastOpenDate) : null,
      streakCount: parseInt(streakCount || "0"),
      totalWordsViewed: parseInt(totalWordsViewed || "0"),
      favoriteWordsCount: favoriteWords ? JSON.parse(favoriteWords).length : 0,
    };
  } catch {
    return {
      lastOpenDate: null,
      streakCount: 0,
      totalWordsViewed: 0,
      favoriteWordsCount: 0,
    };
  }
};
/**
 * Updates the consecutive-day learning streak for today's app open.
 *
 * Side effect: reads and writes `learningStreak` and `lastOpenDate` in
 * AsyncStorage. The streak increments when the last open was yesterday, resets
 * to one otherwise, and is left untouched when the app already opened today.
 * Never throws: storage failures are swallowed.
 */
export const updateUserStreak = async () => {
  try {
    const today = new Date().toDateString();
    const lastOpenDate = await KVStore.getItem("lastOpenDate");
    const currentStreak = parseInt(
      (await KVStore.getItem("learningStreak")) || "0"
    );
    if (lastOpenDate !== today) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      if (lastOpenDate === yesterday.toDateString()) {
        await KVStore.setItem(
          "learningStreak",
          (currentStreak + 1).toString()
        );
      } else {
        await KVStore.setItem("learningStreak", "1");
      }
      await KVStore.setItem("lastOpenDate", today);
    }
  } catch { }
};
const getSmartNotificationContent = async (
  type: NotificationType,
  word?: string
): Promise<NotificationContent> => {
  const templates =
    notificationTemplates[type] ??
    notificationTemplates[NotificationType.DAILY_WORD] ??
    [];
  const template = templates[Math.floor(Math.random() * templates.length)];
  const stats = await getUserStats();
  let body = "";
  const data: NotificationContent["data"] = { type };
  switch (type) {
    case NotificationType.DAILY_WORD:
      body = template.getBody(word || "");
      data.word = word;
      break;
    case NotificationType.LEARNING_STREAK:
      body = template.getBody(stats.streakCount);
      data.streak = stats.streakCount;
      break;
    case NotificationType.CURIOSITY:
      body = template.getBody(word || "");
      data.word = word;
      break;
    case NotificationType.WEEKEND_SPECIAL:
      body = template.getBody(word || "");
      data.word = word;
      break;
    default:
      body = template.getBody("");
  }
  return {
    title: template.title,
    subtitle: template.subtitle,
    body,
    data,
    categoryIdentifier: type,
  };
};
/**
 * Requests permission and (re)schedules the local notification programme.
 *
 * Side effects: shows the system permission prompt, cancels all previously
 * scheduled notifications when permission is granted, then schedules the
 * morning word, afternoon curiosity, weekend special, streak reminder,
 * comeback and weekly challenge according to the saved preferences. Does
 * nothing when permission is denied.
 */
export const setupNotifications = async () => {
  const { status } = await Notifications.requestPermissionsAsync();
  AnalyticsService.logNotificationPermissionResult(
    status === "granted" ? "granted" : "denied",
    "app_setup",
  );
  if (status !== "granted") {
    return;
  }
  await Notifications.cancelAllScheduledNotificationsAsync();
  const stats = await getUserStats();
  let prefs = {
    morningEnabled: true,
    afternoonEnabled: true,
    weekendEnabled: true,
    streakEnabled: true,
  };
  try {
    const saved = await KVStore.getItem("notificationPreferences");
    if (saved) {
      prefs = { ...prefs, ...JSON.parse(saved) };
    }
  } catch { }
  if (prefs.morningEnabled) {
    const morningWord = getRandomWord().word;
    const morningContent = await getSmartNotificationContent(
      NotificationType.DAILY_WORD,
      morningWord
    );
    await scheduleNotification({
      content: morningContent,
      hour: 9,
      minute: 0,
      identifier: "morning_word",
      repeats: true,
    });
  }
  if (prefs.afternoonEnabled) {
    const afternoonWord = getRandomWord().word;
    const afternoonContent = await getSmartNotificationContent(
      NotificationType.CURIOSITY,
      afternoonWord
    );
    await scheduleNotification({
      content: afternoonContent,
      hour: 17,
      minute: 0,
      identifier: "afternoon_curiosity",
      repeats: true,
    });
  }
  if (prefs.weekendEnabled) {
    const weekendWord = getRandomWord().word;
    const weekendContent = await getSmartNotificationContent(
      NotificationType.WEEKEND_SPECIAL,
      weekendWord
    );
    // 7 = Saturday in Expo/iOS weekday convention (1 = Sunday .. 7 = Saturday)
    await scheduleWeeklyNotification(weekendContent, 14, 0, "weekend_special", 7);
  }
  if (prefs.streakEnabled && stats.streakCount > 2) {
    const streakContent = await getSmartNotificationContent(
      NotificationType.LEARNING_STREAK
    );
    await scheduleNotification({
      content: streakContent,
      hour: 20,
      minute: 0,
      identifier: "streak_celebration",
      repeats: true,
    });
  }
  if (stats.lastOpenDate) {
    const daysSinceLastOpen = Math.floor(
      (Date.now() - stats.lastOpenDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (daysSinceLastOpen >= 2) {
      const comebackContent = await getSmartNotificationContent(
        NotificationType.COMEBACK
      );
      const comebackTime = new Date();
      comebackTime.setHours(comebackTime.getHours() + 1);
      await scheduleNotification({
        content: comebackContent,
        hour: comebackTime.getHours(),
        minute: comebackTime.getMinutes(),
        identifier: "comeback_notification",
      });
    }
  }
  const challengeContent = await getSmartNotificationContent(
    NotificationType.WEEKLY_CHALLENGE
  );
  // 2 = Monday in Expo/iOS weekday convention (1 = Sunday .. 7 = Saturday)
  await scheduleWeeklyNotification(
    challengeContent,
    19,
    0,
    "weekly_challenge",
    2
  );
};
let isAppReady = false;
let responseSubscription: Notifications.EventSubscription | null = null;
let receivedSubscription: Notifications.EventSubscription | null = null;
let lastHandledNotificationId: string | null = null;

/** Resets tap deduplication state (intended for unit tests). */
export const __resetNotificationTrackingForTests = () => {
  lastHandledNotificationId = null;
};

/**
 * Marks the UI as ready to receive notification navigations.
 *
 * Side effect: flips the module-level `isAppReady` flag so taps that arrive
 * before the first screen is mounted are handled immediately instead of after
 * a delay.
 */
export const setAppReady = () => {
  isAppReady = true;
};
/**
 * Registers the listeners that route notification taps into the app.
 *
 * Side effects: replaces any previously registered notification listeners so
 * repeated calls never duplicate navigation, and consumes any notification
 * response that launched the app once ready. Failures are swallowed so a
 * notification can never block startup.
 */
export const setupNotificationListeners = async () => {
  try {
    responseSubscription?.remove();
    receivedSubscription?.remove();

    responseSubscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        if (isAppReady) {
          handleNotificationResponse(response, "foreground_or_background").catch(() => {});
        } else {
          setTimeout(() => {
            handleNotificationResponse(response, "foreground_or_background").catch(() => {});
          }, 2000);
        }
      }
    );
    try {
      const response = await Notifications.getLastNotificationResponseAsync();
      if (response && isAppReady) {
        await handleNotificationResponse(response, "cold_start");
      }
    } catch {}
    receivedSubscription = Notifications.addNotificationReceivedListener(() => {});
  } catch {}
};
const handleNotificationResponse = async (
  response: Notifications.NotificationResponse,
  launchState: "cold_start" | "foreground_or_background" = "foreground_or_background",
) => {
  try {
    const identifier = response.notification.request.identifier;
    if (identifier && identifier === lastHandledNotificationId) {
      return;
    }
    if (identifier) {
      lastHandledNotificationId = identifier;
    }

    const { router } = await import("expo-router");
    const data = (response.notification.request.content.data || {}) as Record<string, unknown>;
    const notificationType =
      typeof data.type === "string" && data.type.length > 0
        ? data.type
        : "unknown";
    const deliveryKind =
      data.deliveryKind === "immediate" ? "immediate" : "scheduled";
    const scheduledHour =
      typeof data.scheduledHour === "number" ? data.scheduledHour : undefined;
    const word = data.word ? String(data.word) : undefined;

    let actionTaken = "open_home";
    if (
      (notificationType === NotificationType.DAILY_WORD ||
        notificationType === NotificationType.CURIOSITY ||
        notificationType === NotificationType.WEEKEND_SPECIAL) &&
      word
    ) {
      actionTaken = "open_word";
    } else if (notificationType === NotificationType.WEEKLY_CHALLENGE) {
      actionTaken = "open_history";
    } else if (notificationType === NotificationType.LEARNING_STREAK) {
      actionTaken = "open_favorites";
    } else if (word) {
      actionTaken = "open_word";
    }

    AnalyticsService.logNotificationClicked({
      notificationType,
      deliveryKind,
      launchState,
      actionTaken,
      scheduledHour,
      word,
    });

    if (typeof data.type === "string" && data.type.length > 0) {
      await updateNotificationEngagement(data.type);
    }
    switch (data.type) {
      case NotificationType.DAILY_WORD:
      case NotificationType.CURIOSITY:
      case NotificationType.WEEKEND_SPECIAL:
        if (data.word) {
          const wordData = getWord({ word: String(data.word) });
          if (wordData.word) {
            router.push({
              pathname: "/word/[id]",
              params: { id: wordData.word.word, source: "notification" },
            });
          } else {
            router.push("/");
          }
        }
        break;
      case NotificationType.WEEKLY_CHALLENGE:
        router.push("/history");
        break;
      case NotificationType.LEARNING_STREAK:
        router.push("/favorites");
        break;
      case NotificationType.COMEBACK:
        await KVStore.setItem("lastOpenDate", new Date().toDateString());
        router.push("/");
        break;
      default:
        if (data.word) {
          const wordData = getWord({ word: String(data.word) });
          if (wordData.word) {
            router.push({
              pathname: "/word/[id]",
              params: { id: wordData.word.word, source: "notification" },
            });
          } else {
            router.push("/");
          }
        } else {
          router.push("/");
        }
        break;
    }
  } catch {
    try {
      const { router: fallbackRouter } = await import("expo-router");
      fallbackRouter.push("/");
    } catch { }
  }
};
const updateNotificationEngagement = async (type: string) => {
  try {
    const engagementData = await KVStore.getItem("notificationEngagement");
    const engagement = engagementData ? JSON.parse(engagementData) : {};
    engagement[type] = (engagement[type] || 0) + 1;
    engagement.totalClicks = (engagement.totalClicks || 0) + 1;
    engagement.lastClickDate = new Date().toISOString();
    await KVStore.setItem(
      "notificationEngagement",
      JSON.stringify(engagement)
    );
  } catch { }
};
/**
 * Tunes the notification schedule to the recorded engagement.
 *
 * Side effect: reads `notificationEngagement` and user stats from AsyncStorage
 * and, when there is little engagement, replaces the schedule with a single
 * essential reminder; with high engagement it schedules the full programme plus
 * a midday motivation. A no-op when no engagement has been recorded yet; never
 * throws.
 */
export const optimizeNotifications = async () => {
  try {
    const engagementData = await KVStore.getItem("notificationEngagement");
    const stats = await getUserStats();
    if (!engagementData) return;
    const engagement = JSON.parse(engagementData);
    if (engagement.totalClicks < 3 && stats.totalWordsViewed > 10) {
      await setupEssentialNotifications();
    }
    if (engagement.totalClicks > 10) {
      await setupAdvancedNotifications();
    }
  } catch { }
};
const setupEssentialNotifications = async () => {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const morningWord = getRandomWord().word;
  const morningContent = await getSmartNotificationContent(
    NotificationType.DAILY_WORD,
    morningWord
  );
  await scheduleNotification({
    content: morningContent,
    hour: 10,
    minute: 0,
    identifier: "essential_morning",
    repeats: true,
  });
};
const setupAdvancedNotifications = async () => {
  await setupNotifications();
  const motivationalContent = await getSmartNotificationContent(
    NotificationType.LEARNING_STREAK
  );
  await scheduleNotification({
    content: motivationalContent,
    hour: 12,
    minute: 30,
    identifier: "midday_motivation",
    repeats: true,
  });
};
/**
 * Deep-links to the word carried by the notification that launched the app.
 *
 * Side effect: reads the last notification response from the OS and, after a
 * short delay, pushes the word route; it also consumes and clears
 * `globalThis.initialNotificationWord`. Never throws: a failed deep link leaves
 * the app on the home screen.
 */
export const handleInitialNotification = async () => {
  try {
    const response = await Notifications.getLastNotificationResponseAsync();
    if (response) {
      setTimeout(() => {
        void handleNotificationResponse(response, "cold_start");
      }, 1000);
    }
  } catch {}
  if (globalThis.initialNotificationWord) {
    const word = globalThis.initialNotificationWord;
    globalThis.initialNotificationWord = null;
    try {
      const { router } = await import("expo-router");
      router.push({
        pathname: "/word/[id]",
        params: { id: word, source: "notification" },
      });
    } catch {}
  }
};
/**
 * Schedules a one-off local notification after a delay.
 *
 * Side effect: registers a date-triggered notification with the OS using a
 * timestamp-based identifier. Failures inside the scheduler are swallowed, so
 * the returned promise still resolves.
 *
 * @param title - Notification title.
 * @param body - Notification body text.
 * @param delayMinutes - Minutes from now until delivery; defaults to 60.
 */
export const schedulePersonalizedNotification = async (
  title: string,
  body: string,
  delayMinutes: number = 60
) => {
  const scheduleTime = new Date();
  scheduleTime.setMinutes(scheduleTime.getMinutes() + delayMinutes);
  await scheduleNotification({
    content: {
      title,
      subtitle: "Dicionário Angolano",
      body,
      data: { type: NotificationType.DAILY_WORD },
    },
    hour: scheduleTime.getHours(),
    minute: scheduleTime.getMinutes(),
    identifier: `personalized_${Date.now()}`,
  });
};
/**
 * Lists the notifications currently scheduled with the OS.
 *
 * Read-only: it does not schedule, cancel or modify anything.
 *
 * @returns The platform notification requests, possibly empty.
 */
export const listScheduledNotifications = async () => {
  const notifications = await Notifications.getAllScheduledNotificationsAsync();
  return notifications;
};
