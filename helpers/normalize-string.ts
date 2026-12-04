/**
 * Normalises a user-provided string for case-insensitive comparisons.
 *
 * Pure: trims surrounding whitespace and lowercases every character, returning
 * a new string. Accents and internal punctuation are preserved.
 *
 * @param value — Input string to normalise.
 * @returns The trimmed, lowercased string.
 */
export function normalizeString(value: string) {
  return value.toLowerCase().trim();
}
