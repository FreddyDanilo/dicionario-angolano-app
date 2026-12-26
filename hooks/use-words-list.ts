import { useMemo } from "react";
import { useApp } from "@/context/app-context";
import { useLanguage } from "@/context/language-context";
import type { Word } from "@/types/word";
/** A dictionary word row in the words list. */
interface WordItem {
  /** Discriminant used by the list renderer. */
  type: "word";
  /** Word data rendered by the row. */
  data: Word;
  /** Stable key derived from the row type, position and word. */
  id: string;
}
/** A meaning row in the words list. */
interface MeanItem {
  /** Discriminant used by the list renderer. */
  type: "mean";
  /** Meaning data rendered by the row. */
  data: { word: string; mean: string };
  /** Stable key derived from the row type, position and word. */
  id: string;
}
/** An English meaning row in the words list. */
interface EnglishMeaningItem {
  /** Discriminant used by the list renderer. */
  type: "english_meanings";
  /** English meaning data rendered by the row, with an optional extra gloss. */
  data: { word: string; mean: string; meaning?: string };
  /** Stable key derived from the row type, position and word. */
  id: string;
}
/** A synonym row in the words list. */
interface SynonymItem {
  /** Discriminant used by the list renderer. */
  type: "synonym";
  /** Synonym data rendered by the row. */
  data: { word: string; mean: string };
  /** Stable key derived from the row type, position and word. */
  id: string;
}
/** A translated section header shown above a non-empty result group. */
interface HeaderItem {
  /** Discriminant used by the list renderer. */
  type: "header";
  /** Translated section label, such as the words header. */
  title: string;
  /** Stable key for the header. */
  id: string;
}
/** An inline native ad card injected into the word list (max 2 slots). */
interface NativeAdItem {
  /** Discriminant used by the list renderer. */
  type: "native_ad";
  /** Slot identifier (1 or 2). */
  slotIndex: number;
  /** Stable key for the ad slot. */
  id: string;
}
/** Union of every row shape rendered by the words list. */
export type ListItem =
  | WordItem
  | MeanItem
  | EnglishMeaningItem
  | SynonymItem
  | HeaderItem
  | NativeAdItem;
const generateUniqueId = (
  type: string,
  index: number,
  word?: string
): string => {
  const safeWord = word ? word.replace(/[^a-zA-Z0-9\s]/g, "") : "unknown";
  return `${type}-${index}-${safeWord}`;
};
/**
 * Builds the flat rows rendered by the words list.
 *
 * Combines the dictionary results from {@link useApp} with translated section
 * headers from {@link useLanguage}. While a query is active, every non-empty
 * result group is preceded by its header; with no query the raw groups are
 * concatenated. The rows are memoised on the underlying results.
 *
 * @returns The flattened `listData`, `isEmpty` (truthy when a query is active
 * and matched nothing), `shouldShowList` (whether the list or the empty state
 * should render), the current `searchValue` and `hasResults`.
 */
export function useWordsList() {
  const { words, means, synonyms, englishMeanings, searchValue } = useApp();
  const { t } = useLanguage();
  const listData = useMemo((): ListItem[] => {
    const wordsToMap = words;
    const wordItems: WordItem[] = wordsToMap.map((word, index) => ({
      type: "word",
      data: word,
      id: generateUniqueId("word", index, word.word),
    }));
    const meanItems: MeanItem[] = (means || []).map((mean, index) => ({
      type: "mean",
      data: mean,
      id: generateUniqueId("mean", index, mean.word),
    }));
    const synonymItems: SynonymItem[] = (synonyms || []).map((synonym, index) => ({
      type: "synonym",
      data: synonym,
      id: generateUniqueId("synonym", index, synonym.word),
    }));
    const englishMeaningItems: EnglishMeaningItem[] = (
      englishMeanings || []
    ).map((meaning, index) => ({
      type: "english_meanings",
      data: meaning,
      id: generateUniqueId("english", index, meaning.word),
    }));
    let baseList: ListItem[] = [];

    if (!searchValue) {
      baseList = [...wordItems, ...synonymItems, ...meanItems, ...englishMeaningItems];
    } else {
      if (wordItems.length > 0) {
        baseList.push({ type: "header", title: t.searchHeaderWords, id: "header-words" }, ...wordItems);
      }
      if (synonymItems.length > 0) {
        baseList.push({ type: "header", title: t.searchHeaderSynonyms, id: "header-synonyms" }, ...synonymItems);
      }
      if (meanItems.length > 0) {
        baseList.push({ type: "header", title: t.searchHeaderMeanings, id: "header-means" }, ...meanItems);
      }
      if (englishMeaningItems.length > 0) {
        baseList.push({ type: "header", title: t.searchHeaderEnglish, id: "header-english" }, ...englishMeaningItems);
      }
    }

    if (baseList.length >= 5) {
      const withAds: ListItem[] = [];
      let contentCount = 0;
      for (const item of baseList) {
        withAds.push(item);
        if (item.type !== "header") {
          contentCount += 1;
          if (contentCount === 4) {
            withAds.push({ type: "native_ad", slotIndex: 1, id: "native-ad-slot-1" });
          } else if (contentCount === 16 && baseList.length >= 18) {
            withAds.push({ type: "native_ad", slotIndex: 2, id: "native-ad-slot-2" });
          }
        }
      }
      return withAds;
    }

    return baseList;
  }, [words, means, synonyms, englishMeanings, searchValue, t]);
  const isEmpty = listData.length === 0 && searchValue;
  const shouldShowList = searchValue ? listData.length > 0 : words.length > 0;
  return {
    listData,
    isEmpty,
    shouldShowList,
    searchValue,
    hasResults: listData.length > 0,
  };
}
