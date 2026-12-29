import type { Word } from "@/types/word";

/** Default number of questions in a vocabulary quiz round. */
export const DEFAULT_QUIZ_ROUND_SIZE = 5;

/** Number of multiple-choice options per question. */
export const QUIZ_OPTIONS_COUNT = 4;

/** A single multiple-choice vocabulary question generated from the offline dictionary. */
export interface QuizQuestion {
  /** Stable identifier for the question within the round. */
  id: string;
  /** Angolan Portuguese headword being tested. */
  word: string;
  /** Correct primary meaning of `word`. */
  correctMeaning: string;
  /** Four distinct shuffled answer options. */
  options: string[];
  /** Zero-based index of `correctMeaning` inside `options`. */
  correctIndex: number;
  /** Optional Angolan usage example shown after answering. */
  example?: string;
}

const normalizeMeaning = (value: string): string =>
  value.trim().replace(/\s+/g, " ").toLocaleLowerCase();

const cleanMeaning = (value: string): string =>
  value.trim().replace(/\s+/g, " ");

const shuffle = <T>(items: readonly T[], rng: () => number): T[] => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
};

interface EligibleEntry {
  word: string;
  primaryMeaning: string;
  primaryKey: string;
  allMeaningKeys: Set<string>;
  example?: string;
}

const extractEligibleEntries = (words: readonly Word[]): EligibleEntry[] => {
  const seenWords = new Set<string>();
  const entries: EligibleEntry[] = [];

  for (const item of words) {
    if (item.isSensitive) continue;

    const headword = item.word?.trim();
    if (!headword) continue;

    const wordKey = headword.toLocaleLowerCase();
    if (seenWords.has(wordKey)) continue;

    const cleanedMeanings = (item.meanings ?? [])
      .map(cleanMeaning)
      .filter((m) => m.length > 0);
    if (cleanedMeanings.length === 0) continue;

    seenWords.add(wordKey);
    const primaryMeaning = cleanedMeanings[0];
    const allMeaningKeys = new Set(cleanedMeanings.map(normalizeMeaning));

    entries.push({
      word: headword,
      primaryMeaning,
      primaryKey: normalizeMeaning(primaryMeaning),
      allMeaningKeys,
      example: item.examples?.[0]?.angolan?.trim() || undefined,
    });
  }

  return entries;
};

/**
 * Generates an offline round of multiple-choice Angolan vocabulary questions.
 *
 * Each question asks for the meaning of a distinct non-sensitive word and
 * provides 4 distinct options (1 correct meaning + 3 distractors drawn from
 * other dictionary entries).
 *
 * @param words Source dictionary entries.
 * @param count Desired number of questions in the round. Defaults to 5.
 * @param rng Optional random number generator returning values in `[0, 1)`.
 * @returns Generated list of quiz questions, or an empty array when fewer than
 *   4 distinct meanings exist in `words`.
 */
export function generateQuizRound(
  words: readonly Word[],
  count: number = DEFAULT_QUIZ_ROUND_SIZE,
  rng: () => number = Math.random
): QuizQuestion[] {
  if (count <= 0) return [];

  const eligible = extractEligibleEntries(words);
  if (eligible.length < QUIZ_OPTIONS_COUNT) return [];

  const uniqueMeaningsPool = new Map<string, string>();
  for (const entry of eligible) {
    if (!uniqueMeaningsPool.has(entry.primaryKey)) {
      uniqueMeaningsPool.set(entry.primaryKey, entry.primaryMeaning);
    }
  }
  if (uniqueMeaningsPool.size < QUIZ_OPTIONS_COUNT) return [];

  const allUniqueMeanings = Array.from(uniqueMeaningsPool.entries());
  const shuffledTargets = shuffle(eligible, rng);
  const questions: QuizQuestion[] = [];

  for (const target of shuffledTargets) {
    if (questions.length >= count) break;

    const distractorCandidates = allUniqueMeanings.filter(
      ([key]) => !target.allMeaningKeys.has(key)
    );
    if (distractorCandidates.length < QUIZ_OPTIONS_COUNT - 1) continue;

    const distractors = shuffle(distractorCandidates, rng)
      .slice(0, QUIZ_OPTIONS_COUNT - 1)
      .map(([, meaning]) => meaning);

    const options = shuffle([target.primaryMeaning, ...distractors], rng);
    const correctIndex = options.indexOf(target.primaryMeaning);

    questions.push({
      id: `${questions.length}-${target.word}`,
      word: target.word,
      correctMeaning: target.primaryMeaning,
      options,
      correctIndex,
      example: target.example,
    });
  }

  return questions;
}

/**
 * Picks distinct wrong option indices to eliminate when the user uses a hint.
 *
 * @param question Current quiz question.
 * @param count Number of wrong options to eliminate. Defaults to 2.
 * @param rng Optional random number generator returning values in `[0, 1)`.
 * @returns Array of distinct option indices guaranteed to exclude `correctIndex`.
 */
export function getEliminatedOptionIndices(
  question: QuizQuestion,
  count: number = 2,
  rng: () => number = Math.random
): number[] {
  const wrongIndices = question.options
    .map((_, index) => index)
    .filter((index) => index !== question.correctIndex);

  return shuffle(wrongIndices, rng).slice(0, Math.max(0, count));
}
