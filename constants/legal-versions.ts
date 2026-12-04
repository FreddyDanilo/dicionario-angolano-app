import { LEGAL_DOCUMENTS } from "./legal";

import appConfig from "../app.json";

/**
 * Canonical dates shown at the top of both legal documents.
 *
 * Bump the matching date whenever a document changes: the fingerprint below
 * also detects unannounced edits, but the date is what the user reads.
 */
export const CURRENT_LEGAL_VERSIONS = {
  termsDate: "2026-11-13",
  privacyDate: "2026-11-13",
} as const;

/**
 * Version of the app the user is running.
 *
 * Recorded with the acceptance for audit purposes; it no longer forces a new
 * acceptance on every store update.
 */
export const CURRENT_APP_VERSION: string = appConfig.expo.version;

/**
 * Deterministic content fingerprint (djb2) of a string.
 *
 * @param input Text to fingerprint.
 * @returns A short hexadecimal hash.
 */
function fingerprint(input: string): string {
  let hash = 5381;

  for (let index = 0; index < input.length; index += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(index)) | 0;
  }

  return (hash >>> 0).toString(16);
}

/**
 * Fingerprint of the Portuguese and English versions of each document.
 *
 * Any change to the text changes the fingerprint and therefore forces a new
 * acceptance, even if the date was not bumped by mistake.
 */
export const CURRENT_LEGAL_FINGERPRINTS = {
  terms: fingerprint(
    JSON.stringify(LEGAL_DOCUMENTS.pt.terms.blocks) +
      JSON.stringify(LEGAL_DOCUMENTS.en.terms.blocks)
  ),
  privacy: fingerprint(
    JSON.stringify(LEGAL_DOCUMENTS.pt.privacy.blocks) +
      JSON.stringify(LEGAL_DOCUMENTS.en.privacy.blocks)
  ),
} as const;
