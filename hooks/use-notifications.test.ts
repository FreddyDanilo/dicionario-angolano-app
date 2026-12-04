jest.mock("@/services/storage-kv", () => ({ KVStore: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), getItemSync: jest.fn() }, storage: { getString: jest.fn(), set: jest.fn(), getBoolean: jest.fn(), getNumber: jest.fn(), remove: jest.fn() } }));
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { KVStore } from "@/services/storage-kv";
import { useNotifications } from './use-notifications';
import { schedulePersonalizedNotification, updateUserStreak, listScheduledNotifications } from '@/services/notification-service';
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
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
jest.mock('@/services/notification-service', () => ({
  schedulePersonalizedNotification: jest.fn(),
  updateUserStreak: jest.fn(),
  listScheduledNotifications: jest.fn(),
}));
describe('useNotifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it('loads preferences and stats on mount', async () => {
    (KVStore.getItem as jest.Mock).mockImplementation((key) => {
      if (key === 'notificationPreferences') return Promise.resolve(JSON.stringify({ morningEnabled: false }));
      if (key === 'learningStreak') return Promise.resolve('5');
      if (key === 'totalWordsViewed') return Promise.resolve('42');
      if (key === 'lastOpenDate') return Promise.resolve('2026-06-19T00:00:00.000Z');
      return Promise.resolve(null);
    });
    const { result } = await renderHook(() => useNotifications());
    await waitFor(() => {
      expect(result.current.preferences.morningEnabled).toBe(false);
      expect(result.current.userStats.streakCount).toBe(5);
      expect(result.current.userStats.totalWordsViewed).toBe(42);
      expect(result.current.userStats.lastOpenDate?.toISOString()).toBe('2026-06-19T00:00:00.000Z');
    });
  });
  it('updates preferences and saves to KVStore', async () => {
    (KVStore.getItem as jest.Mock).mockResolvedValue(null);
    const { result } = await renderHook(() => useNotifications());
    await waitFor(() => {
      expect(result.current.preferences.morningEnabled).toBe(true);
    });
    await act(async () => {
      await result.current.updatePreferences({ morningEnabled: false });
    });
    expect(result.current.preferences.morningEnabled).toBe(false);
    expect(KVStore.setItem).toHaveBeenCalledWith(
      'notificationPreferences',
      expect.stringContaining('"morningEnabled":false')
    );
  });
  it('increments word count and schedules notification at milestone 10', async () => {
    (KVStore.getItem as jest.Mock).mockImplementation((key) => {
      if (key === 'totalWordsViewed') return Promise.resolve('9');
      return Promise.resolve(null);
    });
    const { result } = await renderHook(() => useNotifications());
    await waitFor(() => {
      expect(result.current.userStats.totalWordsViewed).toBe(9);
    });
    await act(async () => {
      await result.current.incrementWordCount();
    });
    expect(result.current.userStats.totalWordsViewed).toBe(10);
    expect(KVStore.setItem).toHaveBeenCalledWith('totalWordsViewed', '10');
    expect(schedulePersonalizedNotification).toHaveBeenCalledWith(
      'Primeiro Marco!',
      expect.any(String),
      5
    );
  });
  it('celebrates streak and schedules notification at milestone 7', async () => {
    (updateUserStreak as jest.Mock).mockResolvedValue(undefined);
    (KVStore.getItem as jest.Mock).mockImplementation((key) => {
      if (key === 'learningStreak') return Promise.resolve('6');
      return Promise.resolve(null);
    });
    const { result } = await renderHook(() => useNotifications());
    await waitFor(() => {
      expect(result.current.userStats.streakCount).toBe(6);
    });
    await act(async () => {
      await result.current.celebrateStreak();
    });
    expect(updateUserStreak).toHaveBeenCalled();
    expect(result.current.userStats.streakCount).toBe(6);
    expect(schedulePersonalizedNotification).toHaveBeenCalledWith(
      'Uma Semana Completa!',
      expect.any(String),
      30
    );
  });
  it('gets scheduled count', async () => {
    (listScheduledNotifications as jest.Mock).mockResolvedValue(['notif1', 'notif2']);
    const { result } = await renderHook(() => useNotifications());
    let count;
    await act(async () => {
      count = await result.current.getScheduledCount();
    });
    expect(count).toBe(2);
  });
});
