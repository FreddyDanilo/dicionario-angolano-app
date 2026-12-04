import { Example } from "@/types/word";
import { words } from "./words.json";
import { normalizeString } from "@/helpers/normalize-string";

/** Single indexed search entry derived from a dictionary word. */
export interface SearchIndexEntry {
  word: string;
  mean: string;
  isSensitive?: boolean;
  examples?: Example[];
  _searchKey: string;
}

/** Lazily-built secondary search tables for meanings, synonyms, and English glosses. */
export interface DictionarySearchIndices {
  means: SearchIndexEntry[];
  synonyms: SearchIndexEntry[];
  englishMeanings: SearchIndexEntry[];
}

const WORDS = [...words]
  .sort((a, b) => a.word.localeCompare(b.word))
  .map((w) => ({
    ...w,
    _searchKey: normalizeString(w.word),
  }));

let cachedIndices: DictionarySearchIndices | null = null;

/**
 * Lazily builds and caches the secondary search indices (meanings, synonyms,
 * English glosses) on the first non-empty search query, keeping thousands of
 * string splits and Unicode normalizations off the cold-start path.
 *
 * @returns Cached secondary search index arrays.
 */
export function getSearchIndices(): DictionarySearchIndices {
  if (cachedIndices) return cachedIndices;

  const means: SearchIndexEntry[] = [];
  const synonyms: SearchIndexEntry[] = [];
  const englishMeanings: SearchIndexEntry[] = [];

  for (const data of words) {
    if (data.meanings) {
      for (const mean of data.meanings) {
        for (const value of mean.split(",")) {
          const trimmedValue = value.toLocaleLowerCase().trim();
          means.push({
            word: data.word,
            mean: trimmedValue,
            isSensitive: data.isSensitive,
            examples: data.examples,
            _searchKey: normalizeString(trimmedValue),
          });
        }
      }
    }

    if (data.synonyms) {
      for (const synonym of data.synonyms) {
        for (const value of synonym.split(",")) {
          const trimmedValue = value.toLocaleLowerCase().trim();
          synonyms.push({
            word: data.word,
            mean: trimmedValue,
            isSensitive: data.isSensitive,
            examples: data.examples,
            _searchKey: normalizeString(trimmedValue),
          });
        }
      }
    }

    if (data.englishMeanings) {
      for (const mean of data.englishMeanings) {
        for (const value of mean.split(",")) {
          const trimmedValue = value.toLocaleLowerCase().trim();
          englishMeanings.push({
            word: data.word,
            mean: trimmedValue,
            isSensitive: data.isSensitive,
            examples: data.examples,
            _searchKey: normalizeString(trimmedValue),
          });
        }
      }
    }
  }

  cachedIndices = { means, synonyms, englishMeanings };
  return cachedIndices;
}

export { WORDS };
