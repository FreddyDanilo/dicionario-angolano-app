import { manageHistory } from "@/helpers/manage-history";
import { words } from "../assets/database/words.json";
/** A dictionary entry identified by its canonical spelling. */
export interface DictionaryWord {
  /** Canonical spelling of the dictionary entry. */
  word: string;
}
/**
 * Finds a dictionary entry by spelled word.
 *
 * Case-insensitive. When a match exists, the entry is also recorded in the
 * history in the background; a storage failure there is ignored so the lookup
 * still succeeds. Never throws: missing input, a non-string value or an
 * unexpected error all return `{ word: null }`.
 *
 * @param word - Query value from the route; arrays use the first element.
 * @returns `{ word: entry }` when found, otherwise `{ word: null }`.
 */
export function getWord({ word }: { word?: string | string[] }) {
  if (!word) {
    return { word: null };
  }
  const wordString = Array.isArray(word) ? word[0] : word;
  if (typeof wordString !== "string") {
    return { word: null };
  }
  try {
    const foundWord = words.find(
      (item) => item.word.toLocaleLowerCase() === wordString.toLocaleLowerCase()
    );
    if (foundWord) {
      manageHistory(foundWord).catch(() => {});
    }
    return { word: foundWord || null };
  } catch {
    return { word: null };
  }
}
