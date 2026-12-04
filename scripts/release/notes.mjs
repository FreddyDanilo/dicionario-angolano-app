/**
 * Localized release notes ("What's new" / "Novidades") loader and resolver for
 * Google Play Store and Apple App Store Connect.
 */

import { existsSync, readFileSync } from "node:fs";

/** Google Play limit for each localized release note entry. */
export const MAX_PLAY_RELEASE_NOTES_LENGTH = 500;

/** Apple App Store Connect limit for `whatsNew` per localization. */
export const MAX_APPLE_WHATS_NEW_LENGTH = 4000;

/** Error raised when release notes configuration or overrides are invalid. */
export class ReleaseNotesError extends Error {
  constructor(message, { hint } = {}) {
    super(message);
    this.name = "ReleaseNotesError";
    this.hint = hint;
  }
}

/**
 * Reads and validates a `release-notes.json` configuration file.
 *
 * @param {string} filePath
 * @returns {{ defaultLocale: string, locales: Record<string, string> }}
 */
export function readReleaseNotesConfig(filePath) {
  if (!existsSync(filePath)) {
    throw new ReleaseNotesError(`Ficheiro de novidades não encontrado: ${filePath}`, {
      hint: "Cria scripts/release/release-notes.json com os idiomas da app.",
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new ReleaseNotesError(`Ficheiro de novidades inválido (${filePath}): ${error.message}`);
  }
  const locales = parsed?.locales;
  if (!locales || typeof locales !== "object" || Object.keys(locales).length === 0) {
    throw new ReleaseNotesError(
      `O ficheiro ${filePath} precisa de um objeto "locales" com pelo menos um idioma.`
    );
  }
  const cleanLocales = {};
  for (const [locale, text] of Object.entries(locales)) {
    const trimmed = String(text ?? "").trim();
    if (!trimmed) {
      throw new ReleaseNotesError(`Texto de novidades vazio para o idioma "${locale}".`);
    }
    cleanLocales[locale] = trimmed;
  }
  const defaultLocale =
    typeof parsed.defaultLocale === "string" && cleanLocales[parsed.defaultLocale]
      ? parsed.defaultLocale
      : Object.keys(cleanLocales)[0];
  return { defaultLocale, locales: cleanLocales };
}

/**
 * Resolves final localized release notes by merging defaults with CLI overrides
 * (`--notes`, `--notes-pt`, `--notes-en`) and validating store character limits.
 *
 * @param {{
 *   config: { defaultLocale: string, locales: Record<string, string> },
 *   notes?: string | null,
 *   notesPt?: string | null,
 *   notesEn?: string | null,
 *   platforms?: Array<"android" | "ios">,
 * }} params
 * @returns {{ defaultLocale: string, locales: Record<string, string> }}
 */
export function resolveReleaseNotes({
  config,
  notes = null,
  notesPt = null,
  notesEn = null,
  platforms = ["android", "ios"],
}) {
  const resolved = { ...config.locales };

  if (notes && notes.trim()) {
    const universal = notes.trim();
    for (const locale of Object.keys(resolved)) {
      resolved[locale] = universal;
    }
  }
  if (notesPt && notesPt.trim()) {
    const ptText = notesPt.trim();
    let matched = false;
    for (const locale of Object.keys(resolved)) {
      if (/^pt\b/i.test(locale)) {
        resolved[locale] = ptText;
        matched = true;
      }
    }
    if (!matched) resolved["pt-BR"] = ptText;
  }
  if (notesEn && notesEn.trim()) {
    const enText = notesEn.trim();
    let matched = false;
    for (const locale of Object.keys(resolved)) {
      if (/^en\b/i.test(locale)) {
        resolved[locale] = enText;
        matched = true;
      }
    }
    if (!matched) resolved["en-US"] = enText;
  }

  for (const [locale, text] of Object.entries(resolved)) {
    if (!text || !text.trim()) {
      throw new ReleaseNotesError(`Texto de novidades vazio para o idioma "${locale}".`);
    }
    if (platforms.includes("android") && text.length > MAX_PLAY_RELEASE_NOTES_LENGTH) {
      throw new ReleaseNotesError(
        `Novidades de "${locale}" excedem o limite da Google Play (${text.length}/${MAX_PLAY_RELEASE_NOTES_LENGTH} caracteres).`
      );
    }
    if (platforms.includes("ios") && text.length > MAX_APPLE_WHATS_NEW_LENGTH) {
      throw new ReleaseNotesError(
        `Novidades de "${locale}" excedem o limite da App Store (${text.length}/${MAX_APPLE_WHATS_NEW_LENGTH} caracteres).`
      );
    }
  }

  return {
    defaultLocale: config.defaultLocale,
    locales: resolved,
  };
}

/**
 * Picks the best matching release note text for a store localization code.
 * Matches exact locale first (`pt-BR`), then same base language (`pt-PT` -> `pt-BR`),
 * then `defaultLocale`, then the first available note.
 *
 * @param {Record<string, string>} locales
 * @param {string} targetLocale
 * @param {string} [defaultLocale]
 * @returns {string}
 */
export function pickNoteForLocale(locales, targetLocale, defaultLocale) {
  if (locales[targetLocale]) return locales[targetLocale];
  const lowerTarget = String(targetLocale ?? "").toLowerCase();
  for (const [key, value] of Object.entries(locales)) {
    if (key.toLowerCase() === lowerTarget) return value;
  }
  const baseLang = lowerTarget.split(/[-_]/)[0];
  if (baseLang) {
    for (const [key, value] of Object.entries(locales)) {
      if (key.toLowerCase().split(/[-_]/)[0] === baseLang) return value;
    }
  }
  if (defaultLocale && locales[defaultLocale]) return locales[defaultLocale];
  return Object.values(locales)[0] ?? "";
}

/**
 * Converts a localized notes map into the array format expected by Google Play
 * Developer API v3 (`track.releases[].releaseNotes`).
 *
 * @param {Record<string, string>} locales
 * @returns {Array<{ language: string, text: string }>}
 */
export function toPlayReleaseNotes(locales) {
  return Object.entries(locales).map(([language, text]) => ({
    language,
    text,
  }));
}
