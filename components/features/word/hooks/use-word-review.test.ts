jest.mock("@/services/storage-kv", () => ({ KVStore: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), getItemSync: jest.fn() }, storage: { getString: jest.fn(), set: jest.fn(), getBoolean: jest.fn(), getNumber: jest.fn(), remove: jest.fn() } }));
import { renderHook, waitFor } from '@testing-library/react-native';
import { KVStore } from "@/services/storage-kv";
import * as StoreReview from 'expo-store-review';
import { useWordReview } from './use-word-review';
import * as AppContext from '@/context/app-context';
import * as AdsContext from '@/context/ads-context';
import type { Word } from '@/types/word';
import { AnalyticsService } from '@/services/analytics';

/**
 * Builds the minimal word object the hook receives from the route screen.
 *
 * @param word - Headword.
 * @returns A word with the required fields.
 */
const wordFixture = (word: string): Word => ({
  word,
  meanings: [],
  author: [],
  partOfSpeech: [],
  englishMeanings: [],
});
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
jest.mock('expo-store-review', () => ({
  hasAction: jest.fn(),
  requestReview: jest.fn(),
}));
jest.mock('@/context/app-context', () => ({
  useApp: jest.fn(),
}));
jest.mock('@/context/ads-context', () => ({
  useAds: jest.fn(),
}));
jest.mock('@/services/analytics', () => ({
  AnalyticsService: {
    logEvent: jest.fn(),
    recordError: jest.fn(),
  },
}));
describe('useWordReview', () => {
  const mockOnWordViewed = jest.fn();
  const mockPrepareInterstitial = jest.fn().mockReturnValue(true);
  const mockPlayInterstitial = jest.fn().mockReturnValue(true);
  beforeEach(() => {
    jest.clearAllMocks();
    (AppContext.useApp as jest.Mock).mockReturnValue({
      onWordViewed: mockOnWordViewed,
    });
    (AdsContext.useAds as jest.Mock).mockReturnValue({
      prepareInterstitial: mockPrepareInterstitial,
      playInterstitial: mockPlayInterstitial,
    });
  });
  it('does nothing if word is undefined', async () => {
    await renderHook(() => useWordReview(undefined));
    expect(mockOnWordViewed).not.toHaveBeenCalled();
    expect(KVStore.getItem).not.toHaveBeenCalled();
  });
  it('increments view count and tracks word', async () => {
    (KVStore.getItem as jest.Mock).mockImplementation((key) => {
      if (key === '@has_reviewed_app') return Promise.resolve('false');
      if (key === '@word_view_count') return Promise.resolve('2');
      if (key === '@word_interstitial_count') return Promise.resolve('1');
      return Promise.resolve(null);
    });
    await renderHook(() => useWordReview(wordFixture('kamba')));
    await waitFor(() => {
      expect(mockOnWordViewed).toHaveBeenCalledWith('kamba');
      expect(AnalyticsService.logEvent).toHaveBeenCalledWith(
        'word_viewed',
        expect.objectContaining({ word: 'kamba', source: 'direct' })
      );
      expect(KVStore.setItem).toHaveBeenCalledWith('@word_view_count', '3');
      expect(KVStore.setItem).toHaveBeenCalledWith('@word_interstitial_count', '2');
    });
    expect(StoreReview.requestReview).not.toHaveBeenCalled();
    expect(mockPlayInterstitial).not.toHaveBeenCalled();
  });
  it('requests review on 5th word view', async () => {
    (KVStore.getItem as jest.Mock).mockImplementation((key) => {
      if (key === '@has_reviewed_app') return Promise.resolve('false');
      if (key === '@word_view_count') return Promise.resolve('4');
      if (key === '@word_interstitial_count') return Promise.resolve('1');
      return Promise.resolve(null);
    });
    (StoreReview.hasAction as jest.Mock).mockResolvedValue(true);
    await renderHook(() => useWordReview(wordFixture('mwangole')));
    await waitFor(() => {
      expect(KVStore.setItem).toHaveBeenCalledWith('@word_view_count', '5');
      expect(StoreReview.requestReview).toHaveBeenCalled();
      expect(KVStore.setItem).toHaveBeenCalledWith('@has_reviewed_app', 'true');
    });
  });
  it('shows interstitial ad every 3 words', async () => {
    (KVStore.getItem as jest.Mock).mockImplementation((key) => {
      if (key === '@has_reviewed_app') return Promise.resolve('true');
      if (key === '@word_interstitial_count') return Promise.resolve('2');
      return Promise.resolve(null);
    });
    await renderHook(() => useWordReview(wordFixture('makamba')));
    await waitFor(() => {
      expect(KVStore.setItem).toHaveBeenCalledWith('@word_interstitial_count', '3');
      expect(mockPlayInterstitial).toHaveBeenCalled();
    });
  });
  it('does not process same word twice due to ref', async () => {
    (KVStore.getItem as jest.Mock).mockResolvedValue('0');
    const renderResult = await renderHook(({ word }: { word: string }) => useWordReview(wordFixture(word)), {
      initialProps: { word: 'test' },
    });
    await waitFor(() => {
      expect(mockOnWordViewed).toHaveBeenCalledTimes(1);
    });
    await renderResult.rerender({ word: 'test' });
    await waitFor(() => {
      expect(mockOnWordViewed).toHaveBeenCalledTimes(1);
    });
  });
});
