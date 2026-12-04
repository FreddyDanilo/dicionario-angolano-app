import { pt, Translations } from "./pt";
import { en } from "./en";
/** Locales supported by the app's translation tables. */
export type Locale = "pt" | "en";
/**
 * Returns the translation table for a locale.
 *
 * Pure: no state is read or written. Any value other than `"en"` falls back to
 * the Portuguese table, which is also the default locale.
 *
 * @param locale — Locale requested by the app.
 * @returns The matching translation object.
 */
export function getTranslation(locale: Locale): Translations {
  if (locale === "en") return en;
  return pt;
}
export { pt, en };
export type { Translations };
