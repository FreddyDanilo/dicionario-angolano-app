/**
 * Shuffles an array of strings.
 *
 * The values are only reordered, but the input array is mutated in place and
 * the same reference is returned. The comparison-based shuffle is
 * intentionally lightweight and does not guarantee a uniform distribution.
 *
 * @param array — Array of strings to reorder; it is mutated.
 * @returns The same array instance, reordered.
 */
export function shuffleArray(array: string[]) {
  return array.sort(() => Math.random() - 0.5);
}
