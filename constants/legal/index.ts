import { PRIVACY_EN, TERMS_EN } from "./en";
import { PRIVACY_PT, TERMS_PT } from "./pt";
import type { LegalDocumentContent, LegalLocale } from "./types";

/**
 * Legal documents per locale.
 *
 * Both the blocking consent gate and the full-screen pages read from here, so
 * the text the user accepts is exactly the text they can revisit later.
 */
export const LEGAL_DOCUMENTS: Record<
  LegalLocale,
  { terms: LegalDocumentContent; privacy: LegalDocumentContent }
> = {
  pt: { terms: TERMS_PT, privacy: PRIVACY_PT },
  en: { terms: TERMS_EN, privacy: PRIVACY_EN },
};

export type { LegalBlock, LegalDocumentContent, LegalLocale } from "./types";
