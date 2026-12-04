import { WORDS } from "@/assets/database/database";
/**
 * Picks a random non-sensitive word from the bundled database.
 *
 * Side effect-free. Selection assumes the database contains at least one
 * non-sensitive entry and may repeat the same word across calls.
 *
 * @returns An object with the chosen word, its meanings and its English
 * meanings.
 */
export function getRandomWord() {
  const filterWords = WORDS.filter((item) => !item.isSensitive);
  const { word, meanings, englishMeanings } =
    filterWords[Math.floor(Math.random() * filterWords.length)];
  return { word, meanings, englishMeanings };
}
