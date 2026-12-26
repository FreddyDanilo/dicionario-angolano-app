import { DictionaryWord } from "@/data-access/get-word";
import { KVStore } from "@/services/storage-kv";
/**
 * Adds a word to the local history and persists the updated list.
 *
 * Side effect: reads and writes `@dictionary_history` in AsyncStorage. An
 * existing entry for the same word is moved to the front, and the list is
 * capped at 15 items. Never throws: a storage or parse failure is logged in
 * development builds and yields an empty array.
 *
 * @param newWord - Dictionary entry to remember.
 * @returns The updated history, newest first, or `[]` on failure.
 */
export async function manageHistory(newWord: DictionaryWord) {
  try {
    const HISTORY_KEY = "@dictionary_history";
    const MAX_HISTORY_SIZE = 15;
    const historyString = await KVStore.getItem(HISTORY_KEY);
    const history: DictionaryWord[] = historyString
      ? JSON.parse(historyString)
      : [];
    const targetLower = newWord.word.toLocaleLowerCase();
    const filteredHistory = history.filter(
      (item) => item.word.toLocaleLowerCase() !== targetLower
    );
    filteredHistory.unshift(newWord);
    const updatedHistory = filteredHistory.slice(0, MAX_HISTORY_SIZE);
    await KVStore.setItem(HISTORY_KEY, JSON.stringify(updatedHistory));
    return updatedHistory;
  } catch (error) {
    if (__DEV__) console.error("[Helpers/manageHistory] Erro ao salvar no histórico:", error);
    return [];
  }
}
