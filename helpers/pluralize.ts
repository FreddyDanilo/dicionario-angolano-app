interface PluralizeProps {
  value: string;
  size: number;
}
/**
 * Appends a plural "s" to a Portuguese word when the quantity requires it.
 *
 * Pure: returns the value unchanged for `size <= 1` (which also covers zero and
 * negative counts) and appends `s` for any count greater than one. It assumes a
 * regular plural and does not handle irregular forms.
 *
 * @param value - Word to pluralise.
 * @param size - Quantity that decides whether the word is plural.
 * @returns The original or pluralised word.
 */
export function pluralize({ value, size }: PluralizeProps): string {
  return size > 1 ? `${value}s` : value;
}
