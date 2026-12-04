jest.mock("@/services/storage-kv", () => ({ KVStore: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), getItemSync: jest.fn() }, storage: { getString: jest.fn(), set: jest.fn(), getBoolean: jest.fn(), getNumber: jest.fn(), remove: jest.fn() } }));
import { manageHistory } from './manage-history';
import { KVStore } from "@/services/storage-kv";
import { DictionaryWord } from '@/data-access/get-word';
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
describe('manageHistory', () => {
  const HISTORY_KEY = '@dictionary_history';
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it('adds a new word to an empty history', async () => {
    (KVStore.getItem as jest.Mock).mockResolvedValue(null);
    const newWord = { word: 'kamba', mean: 'amigo' } as DictionaryWord;
    const result = await manageHistory(newWord);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(newWord);
    expect(KVStore.setItem).toHaveBeenCalledWith(HISTORY_KEY, JSON.stringify([newWord]));
  });
  it('adds a new word to the beginning of an existing history', async () => {
    const existingHistory = [{ word: 'mwangole', mean: 'angolano' }];
    (KVStore.getItem as jest.Mock).mockResolvedValue(JSON.stringify(existingHistory));
    const newWord = { word: 'kamba', mean: 'amigo' } as DictionaryWord;
    const result = await manageHistory(newWord);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual(newWord);
    expect(result[1]).toEqual(existingHistory[0]);
  });
  it('moves an existing word to the beginning if it is searched again', async () => {
    const existingHistory = [
      { word: 'mwangole', mean: 'angolano' },
      { word: 'kamba', mean: 'amigo' }
    ];
    (KVStore.getItem as jest.Mock).mockResolvedValue(JSON.stringify(existingHistory));
    const newWord = { word: 'kamba', mean: 'amigo' } as DictionaryWord;
    const result = await manageHistory(newWord);
    expect(result).toHaveLength(2);
    expect(result[0].word).toBe('kamba');
    expect(result[1].word).toBe('mwangole');
  });
  it('limits history size to MAX_HISTORY_SIZE (15)', async () => {
    const existingHistory = Array.from({ length: 15 }, (_, i) => ({ word: `word${i}`, mean: 'mean' }));
    (KVStore.getItem as jest.Mock).mockResolvedValue(JSON.stringify(existingHistory));
    const newWord = { word: 'newWord', mean: 'new' } as DictionaryWord;
    const result = await manageHistory(newWord);
    expect(result).toHaveLength(15);
    expect(result[0]).toEqual(newWord);
    expect(result).not.toContainEqual({ word: 'word14', mean: 'mean' });
  });
  it('handles KVStore errors gracefully', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    (KVStore.getItem as jest.Mock).mockRejectedValue(new Error('Storage error'));
    const newWord = { word: 'kamba', mean: 'amigo' } as DictionaryWord;
    const result = await manageHistory(newWord);
    expect(result).toEqual([]);
    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});
