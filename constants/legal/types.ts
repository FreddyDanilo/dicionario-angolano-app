/**
 * A single block of a legal document.
 *
 * Documents are stored as blocks instead of long strings so the in-app modal
 * and the full-screen pages can render the exact same content with consistent
 * typography, and so a document can be versioned by changing a date.
 */
export type LegalBlock =
  | { type: "heading"; text: string }
  | { type: "subheading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] }
  | { type: "link"; text: string; url: string }
  | { type: "notice"; text: string };

/** Locales with a legal translation. */
export type LegalLocale = "pt" | "en";

/** A full legal document, as rendered by the UI. */
export interface LegalDocumentContent {
  /** Title shown in the full-screen page. */
  title: string;
  /** Blocks rendered in order. */
  blocks: LegalBlock[];
}
