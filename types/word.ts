/** A dictionary entry rendered by the word screens and search. */
export interface Word {
  /** Canonical spelling of the entry. */
  word: string;
  /** Portuguese definitions of the word. */
  meanings: string[];
  /** Names of the people who contributed the entry. */
  author: string[];
  /** Bundled pronunciation recording, when available. */
  audio?: string;
  /** Usage examples with their Portuguese and English translations. */
  examples?: Example[];
  /** Extra explanatory note shown on the word screen. */
  description?: string;
  /** Optional English translation of the explanatory note. */
  englishDescription?: string;
  /** Flags entries with sensitive or offensive content. */
  isSensitive?: boolean;
  /** Syllable breakdown used in the word details. */
  syllables?: string;
  /** Grammatical classes the word belongs to. */
  partOfSpeech: string[];
  /** English translations of the meanings. */
  englishMeanings: string[];
  /** Words with a similar meaning. */
  synonyms?: string[];
  /** Words with the opposite meaning. */
  antonyms?: string[];
  /** Precomputed normalised key used by the search index. */
  _searchKey?: string;
}

/** A usage example attached to a dictionary entry. */
export interface Example {
  /** Example sentence in Angolan Portuguese. */
  angolan: string;
  /** Portuguese translation of the example. */
  portuguese: string;
  /** English translation of the example. */
  english: string;
}
