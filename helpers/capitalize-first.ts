/**
 * Uppercases the first character of a string.
 *
 * Pure: the input is not mutated; a new string is returned with the rest of the
 * text left untouched. An empty input stays empty.
 *
 * @param text - Source string whose first character should be uppercased.
 * @returns A new string with the first character uppercased.
 */
export function capitalizeFirst(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
