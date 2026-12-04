/**
 * Builds spelling variants of a search query for the pronunciation-tolerant
 * lookup.
 *
 * Pure: the query itself comes first, followed by one variant per replacement
 * rule, each produced by replacing only the first occurrence of the source
 * sequence. Duplicates are not removed.
 *
 * @param query - Search term to derive variants from.
 * @returns The original query plus every generated variant.
 */
export function replaceVariants(query: string): string[] {
  const replacements = [
    { from: "kw", to: "cu" },
    { from: "cu", to: "kw" },
    { from: "cu", to: "qu" },
    { from: "qu", to: "cu" },
    { from: "qu", to: "kw" },
    { from: "kw", to: "qu" },
    { from: "k", to: "c" },
    { from: "c", to: "k" },
    { from: "w", to: "u" },
    { from: "u", to: "w" },
    { from: "u", to: "ú" },
    { from: "ú", to: "u" },
    { from: "u", to: "o" },
    { from: "o", to: "u" },
    { from: "ó", to: "o" },
    { from: "o", to: "ó" },
    { from: "y", to: "i" },
    { from: "i", to: "y" },
    { from: "ch", to: "x" },
    { from: "x", to: "ch" },
    { from: "esca", to: "sca" },
    { from: "sca", to: "esca" },
    { from: "est", to: "xt" },
    { from: "xt", to: "est" },
    { from: "que", to: "ke" },
    { from: "ke", to: "que" },
    { from: "qui", to: "ki" },
    { from: "ki", to: "qui" },
    { from: "é", to: "e" },
    { from: "e", to: "é" },
    { from: "e", to: "i" },
    { from: "i", to: "e" },
    { from: "ché", to: "xé" },
    { from: "ché", to: "xe" },
    { from: "xé", to: "ché" },
    { from: "xé", to: "che" },
    { from: "ué", to: "wé" },
    { from: "ue", to: "wé" },
    { from: "ue", to: "we" },
    { from: "wé", to: "ué" },
    { from: "we", to: "ué" },
    { from: "we", to: "ue" },
    { from: "c", to: "ç" },
    { from: "ç", to: "c" },
    { from: "c", to: "ss" },
    { from: "ss", to: "c" },
    { from: "ç", to: "ss" },
    { from: "ss", to: "ç" },
    { from: "ss", to: "s" },
    { from: "s", to: "ss" },
  ];
  return [
    query,
    ...replacements.map(({ from, to }) => query.replace(from, to)),
  ];
}
