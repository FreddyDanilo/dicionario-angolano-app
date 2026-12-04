import { getHistory } from "@/data-access/get-history";
import { DictionaryWord, getWord } from "@/data-access/get-word";
import { useState, useEffect } from "react";
/**
 * Provides the browsing history of dictionary words.
 *
 * Loads the persisted history on mount. `searchWord` looks the word up
 * synchronously and schedules a history refresh, while `refreshHistory`
 * reloads the list on demand (for example after the history is cleared).
 *
 * @returns The history entries, the `loading` flag, the `searchWord` lookup
 * (which returns `{ word }`, where `word` is the matching entry or `null`) and
 * `refreshHistory`.
 */
export function useWordHistory() {
  const [history, setHistory] = useState<DictionaryWord[]>([]);
  const [loading, setLoading] = useState(true);
  const loadHistory = async () => {
    try {
      setLoading(true);
      const historicWords = await getHistory();
      setHistory(historicWords);
    } catch (error) {
      if (__DEV__) console.error("[Hooks/useWordHistory] Erro ao carregar histórico:", error);
    } finally {
      setLoading(false);
    }
  };
  const searchWord = (word: string) => {
    const result = getWord({ word });
    setTimeout(() => {
      void loadHistory();
    }, 100);
    return result;
  };
  useEffect(() => {
    let active = true;

    void getHistory()
      .then((historicWords) => {
        if (active) setHistory(historicWords);
      })
      .catch((error) => {
        if (__DEV__) {
          console.error("[Hooks/useWordHistory] Failed to load history:", error);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);
  return {
    history,
    loading,
    searchWord,
    refreshHistory: loadHistory,
  };
}
