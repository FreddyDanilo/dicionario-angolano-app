/**
 * Angolan Portuguese (PT-AO) search engine.
 *
 * Handles:
 * - Accent-insensitive normalization (`kissangua` -> `Kissângua`, `dendem` -> `Dendém`, `bombo` -> `Bombó`)
 * - Global PT-AO phonetic equivalence (`ginguba` -> `jinguba`, `quizaca` -> `Kizaka`,
 *   `cazucuta` -> `Kazukuta`, `quissangua` -> `Kissângua`, `txiii` -> `Txi`, `bweee` -> `bwé`)
 * - Light Portuguese stemming for plurals & verbs (`kambas` -> `kamba`, `bazei` -> `Bazar`,
 *   `kuiando` -> `Kuiar`, `tamo junto` -> `Tamos juntos`)
 * - Multi-word internal token matching (`bandeira` -> `Dar bandeira`, `chefe` -> `Água do chefe`)
 * - Word-boundary matching inside meanings, synonyms, and English glosses (`amendoim`, `casamento`)
 * - Bounded Damerau-Levenshtein fuzzy fallback for typos (`kandogueiro` -> `kandongueiro`)
 * - Relevance scoring so exact and phonetic matches always rank first.
 */

/** Minimal shape of a dictionary entry indexed for PT-AO search. */
export interface SearchableWordEntry {
  word: string;
  meanings: string[];
  englishMeanings: string[];
  synonyms?: string[];
  antonyms?: string[];
}

/** Pre-normalized dictionary entry stored in the in-memory search index. */
export interface IndexedWord<T extends SearchableWordEntry> {
  item: T;
  stripped: string;
  phonetic: string;
  tokens: string[];
  phoneticTokens: string[];
  singularJoin: string;
  meaningEntries: {
    raw: string;
    stripped: string;
    tokens: string[];
    phoneticTokens: string[];
  }[];
  synonymEntries: {
    raw: string;
    stripped: string;
    phonetic: string;
    tokens: string[];
    phoneticTokens: string[];
  }[];
  englishEntries: {
    raw: string;
    stripped: string;
    tokens: string[];
  }[];
}

/** Ranked match found in synonyms, Portuguese meanings, or English glosses. */
export interface SecondaryMatch<T extends SearchableWordEntry> {
  item: T;
  text: string;
  score: number;
}

/** Grouped search results returned by {@link searchAngolanDictionary}. */
export interface DictionarySearchResult<T extends SearchableWordEntry> {
  words: T[];
  synonyms: SecondaryMatch<T>[];
  means: SecondaryMatch<T>[];
  englishMeanings: SecondaryMatch<T>[];
}

/**
 * Strips diacritics, lowercases, and collapses whitespace.
 *
 * @param value Input text to normalize.
 * @returns Normalized ASCII-folded lowercase string.
 */
export function stripAccents(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits a normalized string into alphanumeric tokens.
 *
 * @param stripped Normalized string produced by {@link stripAccents}.
 * @returns Non-empty alphanumeric tokens.
 */
function tokenize(stripped: string): string[] {
  return stripped
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Produces a canonical PT-AO phonetic key so spelling variations across
 * Kimbundu/Umbundu/Kikongo orthography and Portuguese all map to the same key.
 *
 * @param value Raw word or phrase to encode.
 * @returns Canonical phonetic key.
 */
export function toAngolanPhoneticKey(value: string): string {
  let s = stripAccents(value);
  if (!s) return "";

  // Collapse elongated letters (`txiii` -> `txi`, `bweee` -> `bwe`, `ss` -> `s`, `rr` -> `r`)
  s = s.replace(/([a-z])\1+/g, "$1");

  // Common PT-AO phonetic unifications (applied globally)
  s = s
    .replace(/tch/g, "x")
    .replace(/tx/g, "x")
    .replace(/ch/g, "x")
    .replace(/qu(?=[ei])/g, "k")
    .replace(/qu(?=[ao])/g, "ku")
    .replace(/kw/g, "ku")
    .replace(/cu(?=[aoe])/g, "ku")
    .replace(/g(?=[ei])/g, "j")
    .replace(/gu(?=[ei])/g, "g")
    .replace(/c(?=[ei])/g, "s")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/w/g, "u")
    .replace(/y/g, "i")
    .replace(/ny/g, "nh")
    .replace(/\bxt/g, "est")
    .replace(/\bsk(?=[aouei])/g, "esk")
    .replace(/([a-z])\1+/g, "$1");

  return s.trim();
}

/**
 * Removes simple plural suffixes from a single token.
 *
 * @param token Normalized word token.
 * @returns Singularized token.
 */
function singularizeToken(token: string): string {
  if (token.length < 4) return token;
  if (token.endsWith("oes") || token.endsWith("aes")) return `${token.slice(0, -3)}ao`;
  if (token.endsWith("is") && token.length >= 5) return `${token.slice(0, -2)}l`;
  if (token.endsWith("es") && token.length >= 5 && /[rznsl]$/.test(token.slice(0, -2))) {
    return token.slice(0, -2);
  }
  if (token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

/**
 * Generates candidate base stems (singulars and verb infinitives) for a stripped query.
 *
 * @param stripped Normalized query string.
 * @returns Candidate base stems.
 */
export function extractAngolanStems(stripped: string): string[] {
  const stems = new Set<string>();
  if (!stripped || stripped.length < 4) return [];

  if (stripped.includes(" ")) {
    const joined = tokenize(stripped).map(singularizeToken).join(" ");
    if (joined && joined !== stripped) stems.add(joined);
    return [...stems];
  }

  const sing = singularizeToken(stripped);
  if (sing !== stripped) stems.add(sing);

  // Common PT verb conjugations -> -ar / -er / -ir infinitives
  const arSuffixes = ["ando", "aram", "amos", "aste", "ava", "avam", "ado", "ada", "ados", "adas", "ei", "ou"];
  for (const suf of arSuffixes) {
    if (stripped.endsWith(suf) && stripped.length - suf.length >= 3) {
      let root = stripped.slice(0, -suf.length);
      if (suf === "ei" && root.endsWith("qu")) root = `${root.slice(0, -2)}c`;
      stems.add(`${root}ar`);
      stems.add(root);
    }
  }

  const erIrSuffixes = ["endo", "indo", "eram", "iram", "emos", "imos", "ido", "ida", "idos", "idas", "eu", "iu"];
  for (const suf of erIrSuffixes) {
    if (stripped.endsWith(suf) && stripped.length - suf.length >= 3) {
      const root = stripped.slice(0, -suf.length);
      stems.add(`${root}er`);
      stems.add(`${root}ir`);
      stems.add(root);
    }
  }

  return [...stems];
}

/**
 * Bounded Damerau-Levenshtein distance (supports insertions, deletions,
 * substitutions, and adjacent transpositions). Returns `maxDist + 1` on early exit.
 *
 * @param a First string.
 * @param b Second string.
 * @param maxDist Maximum edit distance before aborting.
 * @returns Edit distance, or `maxDist + 1` when exceeding `maxDist`.
 */
export function damerauLevenshtein(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0),
  );

  for (let i = 0; i <= lenA; i++) dp[i][0] = i;
  for (let j = 0; j <= lenB; j++) dp[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return dp[lenA][lenB];
}

/**
 * Builds a pre-normalized in-memory search index for all dictionary entries.
 *
 * @param words Dictionary entries to index.
 * @returns Array of pre-normalized indexed entries.
 */
export function buildAngolanSearchIndex<T extends SearchableWordEntry>(
  words: readonly T[],
): IndexedWord<T>[] {
  return words.map((item) => {
    const stripped = stripAccents(item.word);
    const phonetic = toAngolanPhoneticKey(item.word);
    const tokens = tokenize(stripped);
    const phoneticTokens = tokenize(phonetic);
    const singularJoin = tokens.map(singularizeToken).join(" ");

    const meaningEntries = (item.meanings || []).map((raw) => {
      const mStripped = stripAccents(raw);
      return {
        raw,
        stripped: mStripped,
        tokens: tokenize(mStripped),
        phoneticTokens: tokenize(toAngolanPhoneticKey(raw)),
      };
    });

    const synonymEntries = (item.synonyms || []).map((raw) => {
      const sStripped = stripAccents(raw);
      const sPhon = toAngolanPhoneticKey(raw);
      return {
        raw,
        stripped: sStripped,
        phonetic: sPhon,
        tokens: tokenize(sStripped),
        phoneticTokens: tokenize(sPhon),
      };
    });

    const englishEntries = (item.englishMeanings || []).map((raw) => {
      const eStripped = stripAccents(raw);
      return {
        raw,
        stripped: eStripped,
        tokens: tokenize(eStripped),
      };
    });

    return {
      item,
      stripped,
      phonetic,
      tokens,
      phoneticTokens,
      singularJoin,
      meaningEntries,
      synonymEntries,
      englishEntries,
    };
  });
}

function scoreWordEntry<T extends SearchableWordEntry>(
  entry: IndexedWord<T>,
  qStripped: string,
  qPhon: string,
  qStems: string[],
  qPhonStems: string[],
  qTokens: string[],
  qSingularJoin: string,
): number {
  if (entry.stripped === qStripped) return 100;
  if (qPhon && entry.phonetic === qPhon) return 95;
  if (entry.stripped.startsWith(qStripped)) return 85;
  if (qPhon && entry.phonetic.startsWith(qPhon)) return 80;

  if (qSingularJoin && qSingularJoin.includes(" ") && entry.singularJoin === qSingularJoin) {
    return 76;
  }

  // Stem matches (plurals & conjugated verbs: kambas -> kamba, bazei -> Bazar, kuiando -> Kuiar)
  for (let i = 0; i < qStems.length; i++) {
    const st = qStems[i];
    const pSt = qPhonStems[i];
    if (entry.stripped === st || (pSt && entry.phonetic === pSt)) return 72;
  }

  // Internal token matches for multi-word expressions (`bandeira` -> `Dar bandeira`)
  if (qStripped.length >= 3 && entry.tokens.length > 1) {
    if (entry.tokens.some((t) => t === qStripped || t.startsWith(qStripped))) return 66;
    if (qPhon && entry.phoneticTokens.some((t) => t === qPhon || t.startsWith(qPhon))) return 62;
  }

  // All query tokens present in multi-word entry (`tamo junto` -> `Tamos juntos`)
  if (qTokens.length > 1 && entry.tokens.length > 1) {
    const allMatch = qTokens.every((qt) => {
      const qSing = singularizeToken(qt);
      return entry.tokens.some((et) => et.startsWith(qt) || singularizeToken(et) === qSing);
    });
    if (allMatch) return 68;
  }

  return 0;
}

/**
 * Executes a ranked, PT-AO-aware search across words, synonyms, Portuguese meanings,
 * and English meanings.
 *
 * @param index Pre-built search index.
 * @param rawQuery User search query.
 * @returns Ranked search results grouped by match category.
 */
export function searchAngolanDictionary<T extends SearchableWordEntry>(
  index: readonly IndexedWord<T>[],
  rawQuery: string,
): DictionarySearchResult<T> {
  const qStripped = stripAccents(rawQuery);
  if (!qStripped) {
    return {
      words: index.map((e) => e.item),
      synonyms: [],
      means: [],
      englishMeanings: [],
    };
  }

  const qPhon = toAngolanPhoneticKey(qStripped);
  const qStems = extractAngolanStems(qStripped);
  const qPhonStems = qStems.map(toAngolanPhoneticKey);
  const qTokens = tokenize(qStripped);
  const qSingularJoin = qTokens.map(singularizeToken).join(" ");

  const scoredWords: { item: T; score: number }[] = [];
  const matchedWordKeys = new Set<string>();

  for (const entry of index) {
    const score = scoreWordEntry(
      entry,
      qStripped,
      qPhon,
      qStems,
      qPhonStems,
      qTokens,
      qSingularJoin,
    );
    if (score > 0) {
      scoredWords.push({ item: entry.item, score });
      matchedWordKeys.add(entry.stripped);
    }
  }

  // Fuzzy fallback only when direct/phonetic/stem matches are scarce
  const maxFuzzyDist = qStripped.length >= 7 ? 2 : qStripped.length >= 4 ? 1 : 0;
  if (maxFuzzyDist > 0 && scoredWords.length < 5) {
    for (const entry of index) {
      if (matchedWordKeys.has(entry.stripped)) continue;
      const distStripped = damerauLevenshtein(qStripped, entry.stripped, maxFuzzyDist);
      const distPhon = qPhon
        ? damerauLevenshtein(qPhon, entry.phonetic, maxFuzzyDist)
        : maxFuzzyDist + 1;
      const bestDist = Math.min(distStripped, distPhon);
      if (bestDist <= maxFuzzyDist) {
        scoredWords.push({ item: entry.item, score: bestDist === 1 ? 45 : 35 });
        matchedWordKeys.add(entry.stripped);
      }
    }
  }

  scoredWords.sort(
    (a, b) => b.score - a.score || a.item.word.localeCompare(b.item.word, "pt"),
  );

  // Secondary matches: synonyms, Portuguese meanings, English meanings
  const synonyms: SecondaryMatch<T>[] = [];
  const means: SecondaryMatch<T>[] = [];
  const englishMeanings: SecondaryMatch<T>[] = [];
  const seenSynWords = new Set<string>();
  const seenMeanWords = new Set<string>();
  const seenEnWords = new Set<string>();

  for (const entry of index) {
    // 1. Synonyms
    if (!matchedWordKeys.has(entry.stripped) && !seenSynWords.has(entry.stripped)) {
      let bestSynScore = 0;
      let bestSynRaw = "";
      for (const syn of entry.synonymEntries) {
        let sScore = 0;
        if (syn.stripped === qStripped) sScore = 90;
        else if (qPhon && syn.phonetic === qPhon) sScore = 85;
        else if (syn.stripped.startsWith(qStripped)) sScore = 75;
        else if (qPhon && syn.phonetic.startsWith(qPhon)) sScore = 70;
        else if (
          qStripped.length >= 3 &&
          syn.tokens.some((t) => t === qStripped || t.startsWith(qStripped))
        ) {
          sScore = 60;
        }
        if (sScore > bestSynScore) {
          bestSynScore = sScore;
          bestSynRaw = syn.raw;
        }
      }
      if (bestSynScore > 0) {
        seenSynWords.add(entry.stripped);
        synonyms.push({ item: entry.item, text: bestSynRaw, score: bestSynScore });
      }
    }

    // 2. Portuguese Meanings (word-boundary token match, accent & phonetic aware)
    if (!matchedWordKeys.has(entry.stripped) && !seenMeanWords.has(entry.stripped)) {
      let bestMeanScore = 0;
      let bestMeanRaw = "";
      for (const m of entry.meaningEntries) {
        let mScore = 0;
        if (m.stripped.startsWith(qStripped)) {
          mScore = 70;
        } else if (qStripped.length >= 3) {
          if (m.tokens.some((t) => t === qStripped)) mScore = 65;
          else if (m.tokens.some((t) => t.startsWith(qStripped))) mScore = 55;
          else if (qPhon.length >= 3 && m.phoneticTokens.some((t) => t === qPhon)) mScore = 50;
        }
        if (mScore > bestMeanScore) {
          bestMeanScore = mScore;
          bestMeanRaw = m.raw;
        }
      }
      if (bestMeanScore > 0) {
        seenMeanWords.add(entry.stripped);
        means.push({ item: entry.item, text: bestMeanRaw, score: bestMeanScore });
      }
    }

    // 3. English Meanings
    if (!seenEnWords.has(entry.stripped)) {
      let bestEnScore = 0;
      let bestEnRaw = "";
      for (const em of entry.englishEntries) {
        let eScore = 0;
        if (em.stripped.startsWith(qStripped)) {
          eScore = 70;
        } else if (qStripped.length >= 3) {
          if (em.tokens.some((t) => t === qStripped)) eScore = 65;
          else if (em.tokens.some((t) => t.startsWith(qStripped))) eScore = 55;
        }
        if (eScore > bestEnScore) {
          bestEnScore = eScore;
          bestEnRaw = em.raw;
        }
      }
      if (bestEnScore > 0) {
        seenEnWords.add(entry.stripped);
        englishMeanings.push({ item: entry.item, text: bestEnRaw, score: bestEnScore });
      }
    }
  }

  synonyms.sort((a, b) => b.score - a.score || a.item.word.localeCompare(b.item.word, "pt"));
  means.sort((a, b) => b.score - a.score || a.item.word.localeCompare(b.item.word, "pt"));
  englishMeanings.sort(
    (a, b) => b.score - a.score || a.item.word.localeCompare(b.item.word, "pt"),
  );

  return {
    words: scoredWords.map((w) => w.item),
    synonyms,
    means,
    englishMeanings,
  };
}
