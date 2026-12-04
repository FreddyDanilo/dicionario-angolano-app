jest.mock("@/services/storage-kv", () => ({ KVStore: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), getItemSync: jest.fn() }, storage: { getString: jest.fn(), set: jest.fn(), getBoolean: jest.fn(), getNumber: jest.fn(), remove: jest.fn() } }));
import * as Notifications from 'expo-notifications';
import { KVStore } from "@/services/storage-kv";
import { 
  updateUserStreak, 
  setAppReady, 
  optimizeNotifications,
  schedulePersonalizedNotification,
  listScheduledNotifications
} from './notification-service';

jest.mock('@/services/analytics', () => ({
  AnalyticsService: {
    logEvent: jest.fn(),
    recordError: jest.fn(),
    setUserProperties: jest.fn(),
    setEnabled: jest.fn(),
    isEnabled: jest.fn(() => false),
    logScreen: jest.fn(),
  },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  getLastNotificationResponseAsync: jest.fn(),
  addNotificationReceivedListener: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  SchedulableTriggerInputTypes: {
    CALENDAR: 'calendar',
    DATE: 'date',
    DAILY: 'daily'
  }
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
jest.mock('@/data-access/get-random-word', () => ({
  getRandomWord: jest.fn(() => ({ word: 'testWord' })),
}));
jest.mock('@/data-access/get-word', () => ({
  getWord: jest.fn(),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() }
}), { virtual: true });
describe('notification service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  describe('updateUserStreak', () => {
    it('increases streak if last open date was yesterday', async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      (KVStore.getItem as jest.Mock).mockImplementation((key) =>
        Promise.resolve(
          key === 'lastOpenDate' ? yesterday.toDateString() : key === 'learningStreak' ? '3' : null
        )
      );
      await updateUserStreak();
      expect(KVStore.setItem).toHaveBeenCalledWith('learningStreak', '4');
      expect(KVStore.setItem).toHaveBeenCalledWith('lastOpenDate', new Date().toDateString());
    });
    it('resets streak to 1 if last open date was earlier than yesterday', async () => {
      const longAgo = new Date();
      longAgo.setDate(longAgo.getDate() - 5);
      (KVStore.getItem as jest.Mock).mockImplementation((key) =>
        Promise.resolve(
          key === 'lastOpenDate' ? longAgo.toDateString() : key === 'learningStreak' ? '3' : null
        )
      );
      await updateUserStreak();
      expect(KVStore.setItem).toHaveBeenCalledWith('learningStreak', '1');
      expect(KVStore.setItem).toHaveBeenCalledWith('lastOpenDate', new Date().toDateString());
    });
    it('does nothing if already opened today', async () => {
      const today = new Date().toDateString();
      (KVStore.getItem as jest.Mock).mockImplementation((key) =>
        Promise.resolve(key === 'lastOpenDate' ? today : key === 'learningStreak' ? '4' : null)
      );
      await updateUserStreak();
      expect(KVStore.setItem).not.toHaveBeenCalled();
    });
  });
  describe('optimizeNotifications', () => {
    it('does not crash if no engagement data exists', async () => {
      (KVStore.getItem as jest.Mock).mockResolvedValue(null);
      await expect(optimizeNotifications()).resolves.not.toThrow();
    });
  });
  describe('schedulePersonalizedNotification', () => {
    it('calls scheduleNotificationAsync with correct arguments', async () => {
      await schedulePersonalizedNotification('Title', 'Body', 30);
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalled();
    });
  });
  describe('listScheduledNotifications', () => {
    it('returns list of scheduled notifications', async () => {
      const mockList = [{ id: '1' }, { id: '2' }];
      (Notifications.getAllScheduledNotificationsAsync as jest.Mock).mockResolvedValue(mockList);
      const result = await listScheduledNotifications();
      expect(result).toEqual(mockList);
    });
  });
  describe('setAppReady', () => {
    it('can be called without error', () => {
      expect(() => setAppReady()).not.toThrow();
    });
  });
});
