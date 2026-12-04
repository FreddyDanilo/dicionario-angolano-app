import { KVStore } from "@/services/storage-kv";
import { DictionaryWord } from "./get-word";
/**
 * Reads the words recently viewed by the user.
 *
 * Side effect: reads `@dictionary_history` from KVStore. Never throws: a
 * storage or JSON parse failure is logged in development builds and yields an
 * empty array.
 *
 * @returns The stored history, newest first, or `[]` when empty or unreadable.
 */
export async function getHistory(): Promise<DictionaryWord[]> {
  try {
    const HISTORY_KEY = "@dictionary_history";
    const historyString = await KVStore.getItem(HISTORY_KEY);
    return historyString ? JSON.parse(historyString) : [];
  } catch (error) {
    if (__DEV__) console.error("[DataAccess/getHistory] Erro ao recuperar histórico:", error);
    return [];
  }
}
