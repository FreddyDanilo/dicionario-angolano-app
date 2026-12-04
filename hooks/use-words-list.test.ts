import { renderHook } from '@testing-library/react-native';
import { useWordsList } from './use-words-list';
import * as AppContext from '@/context/app-context';
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@/context/app-context', () => ({
  useApp: jest.fn(),
}));
jest.mock('@/context/language-context', () => ({
  useLanguage: jest.fn(() => ({ t: { searchWords: 'Buscar palavras' } })),
}));
describe('useWordsList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it('generates listData correctly from words, means, and englishMeanings', async () => {
    (AppContext.useApp as jest.Mock).mockReturnValue({
      words: [{ word: 'kamba' }],
      means: [{ word: 'kamba', mean: 'amigo' }],
      englishMeanings: [{ word: 'kamba', meaning: 'friend' }],
      searchValue: 'kam',
    });
    const { result } = await renderHook(() => useWordsList());
    expect(result.current.listData).toHaveLength(6);
    expect(result.current.listData[1]).toMatchObject({
      type: 'word',
      data: { word: 'kamba' },
    });
    expect(result.current.listData[3]).toMatchObject({
      type: 'mean',
      data: { mean: 'amigo' },
    });
    expect(result.current.listData[5]).toMatchObject({
      type: 'english_meanings',
      data: { meaning: 'friend' },
    });
    expect(result.current.isEmpty).toBe(false);
    expect(result.current.shouldShowList).toBe(true);
    expect(result.current.hasResults).toBe(true);
  });
  it('handles empty states when searching', async () => {
    (AppContext.useApp as jest.Mock).mockReturnValue({
      words: [],
      means: [],
      englishMeanings: [],
      searchValue: 'notfound',
    });
    const { result } = await renderHook(() => useWordsList());
    expect(result.current.listData).toHaveLength(0);
    expect(result.current.isEmpty).toBeTruthy();
    expect(result.current.shouldShowList).toBe(false);
    expect(result.current.hasResults).toBe(false);
  });
  it('handles empty states when NOT searching', async () => {
    (AppContext.useApp as jest.Mock).mockReturnValue({
      words: [],
      means: [],
      englishMeanings: [],
      searchValue: '',
    });
    const { result } = await renderHook(() => useWordsList());
    expect(result.current.listData).toHaveLength(0);
    expect(result.current.isEmpty).toBeFalsy();
    expect(result.current.shouldShowList).toBe(false);
    expect(result.current.hasResults).toBe(false);
  });
});
