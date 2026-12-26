import { createContext, useContext, useState, type ReactNode, useCallback, useMemo, useRef } from "react";
import { type Word } from "@/types/word";
import { getAngolanSearchIndex, WORDS } from "@/assets/database/database";
import { searchAngolanDictionary } from "@/helpers/pt-ao-search";
import { AnalyticsService } from "@/services/analytics";
import { useNotifications } from "@/hooks/use-notifications";
/**
 * Dictionary search state and actions exposed by {@link DictionaryProvider}.
 *
 * Results are derived from `searchValue` instead of being stored: an empty
 * query returns the full word list, while a query filters words, synonyms,
 * meanings and English meanings by prefix.
 */
export interface DictionaryContextType {
  /** Words matching the query, or the full database when the query is empty. */
  words: Word[];
  /** Replaces the query that drives every result list. */
  searchWord: (value: string) => void;
  /** Angolan Portuguese meanings matching the query, excluding entries already matched as words. */
  means: { word: string; mean: string }[];
  /** Synonyms matching the query, excluding entries already matched as words. */
  synonyms: { word: string; mean: string }[];
  /** English glosses whose text matches the query. */
  englishMeanings: { word: string; mean: string }[];
  /** Current query; an empty string means "show everything". */
  searchValue: string;
  /** Records a word view once per session and updates the user's stats. */
  onWordViewed: (word: string) => void;
  /** Learning counters read from persistent storage. */
  userStats: {
    /** Consecutive days with at least one viewed word. */
    streakCount: number;
    /** Total words viewed across all sessions. */
    totalWordsViewed: number;
    /** Day the streak was last updated, or `null` before the first update. */
    lastOpenDate: Date | null;
  };
}
/**
 * Context object read by {@link useDictionary}; `undefined` until a provider
 * mounts.
 */
export const DictionaryContext = createContext<DictionaryContextType | undefined>(undefined);
/**
 * Provides the dictionary database, search results and viewing stats.
 *
 * Owns the current search query and the set of words already counted as
 * viewed in this session; `userStats` is read from {@link useNotifications}.
 * {@link useDictionary} returns the query, the filtered result lists, the
 * viewing callback and those stats.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
export const DictionaryProvider = ({ children }: { children: ReactNode }) => {
  const [searchValue, setSearchValue] = useState("");
  const { incrementWordCount, userStats } = useNotifications();
  const viewedWordsRef = useRef<Set<string>>(new Set());
  const searchWord = useCallback((value: string) => setSearchValue(value), []);
  const onWordViewed = useCallback(
    async (word: string) => {
      if (viewedWordsRef.current.has(word)) {
        return;
      }
      viewedWordsRef.current.add(word);
      try {
        await incrementWordCount();
      } catch (error) {
        viewedWordsRef.current.delete(word);
        AnalyticsService.recordError("word_viewed_metrics", error);
      }
    },
    [incrementWordCount]
  );
  /**
   * Search results are derived from `searchValue` instead of stored in state:
   * the filter is pure, so a `useMemo` avoids the extra render pass that an
   * effect plus four `setState` calls used to trigger on every keystroke.
   */
  const { words, synonyms, means, englishMeanings } = useMemo(() => {
    if (!searchValue.trim()) {
      return {
        words: WORDS,
        synonyms: [],
        means: [],
        englishMeanings: [],
      };
    }

    const result = searchAngolanDictionary(getAngolanSearchIndex(), searchValue);

    return {
      words: result.words,
      synonyms: result.synonyms.map((s) => ({ word: s.item.word, mean: s.text })),
      means: result.means.map((m) => ({ word: m.item.word, mean: m.text })),
      englishMeanings: result.englishMeanings.map((e) => ({
        word: e.item.word,
        mean: e.text,
      })),
    };
  }, [searchValue]);
  const contextValue = useMemo(
    () => ({
      searchWord,
      words,
      synonyms,
      means,
      searchValue,
      englishMeanings,
      onWordViewed,
      userStats,
    }),
    [searchWord, words, synonyms, means, searchValue, englishMeanings, onWordViewed, userStats]
  );
  return (
    <DictionaryContext.Provider value={contextValue}>
      {children}
    </DictionaryContext.Provider>
  );
};
/**
 * Reads the dictionary context.
 *
 * @returns The search state, filtered results and viewing API from
 * {@link DictionaryProvider}.
 * @throws When used outside of {@link DictionaryProvider}.
 */
export const useDictionary = (): DictionaryContextType => {
  const context = useContext(DictionaryContext);
  if (!context) {
    throw new Error("DictionaryContext is undefined. Make sure DictionaryProvider is wrapping your app.");
  }
  return context;
};
