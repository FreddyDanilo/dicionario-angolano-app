import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useWordHistory } from './use-word-history';
import { getHistory } from '@/data-access/get-history';
import { getWord } from '@/data-access/get-word';
jest.mock('@/data-access/get-history', () => ({
  getHistory: jest.fn(),
}));
jest.mock('@/data-access/get-word', () => ({
  getWord: jest.fn(),
}));
describe('useWordHistory', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it('loads history on mount', async () => {
    const mockHistory = [{ word: 'kamba', mean: 'amigo' }];
    (getHistory as jest.Mock).mockResolvedValue(mockHistory);
    const { result } = await renderHook(() => useWordHistory());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.history).toEqual(mockHistory);
    });
  });
  it('handles errors during loadHistory', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    (getHistory as jest.Mock).mockRejectedValue(new Error('Failed load'));
    const { result } = await renderHook(() => useWordHistory());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.history).toEqual([]);
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
    consoleErrorSpy.mockRestore();
  });
  it('searches word and reloads history after a delay', async () => {
    const mockHistory = [{ word: 'kamba', mean: 'amigo' }];
    (getHistory as jest.Mock).mockResolvedValue(mockHistory);
    (getWord as jest.Mock).mockReturnValue({ word: 'mwangole', mean: 'angolano' });
    jest.useFakeTimers();
    const { result } = await renderHook(() => useWordHistory());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    (getHistory as jest.Mock).mockClear();
    let searchResult;
    await act(() => {
      searchResult = result.current.searchWord('mwangole');
    });
    expect(searchResult).toEqual({ word: 'mwangole', mean: 'angolano' });
    expect(getWord).toHaveBeenCalledWith({ word: 'mwangole' });
    await act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(getHistory).toHaveBeenCalled();
    jest.useRealTimers();
  });
});
