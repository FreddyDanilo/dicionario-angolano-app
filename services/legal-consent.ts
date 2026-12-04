import { storage } from "@/services/storage-kv";

import {
  CURRENT_APP_VERSION,
  CURRENT_LEGAL_FINGERPRINTS,
  CURRENT_LEGAL_VERSIONS,
} from "../constants/legal-versions";

/**
 * Storage key for the acceptance record.
 *
 * Stored in MMKV so it survives restarts and over-the-air updates.
 */
const LEGAL_CONSENT_STORAGE_KEY = "angolino_legal_consent_v1";

/** Stored proof that the user accepted a specific version of the documents. */
export interface LegalConsentRecord {
  termsDate: string;
  privacyDate: string;
  /** Fingerprint of the terms text at acceptance time. */
  termsFingerprint: string;
  /** Fingerprint of the privacy text at acceptance time. */
  privacyFingerprint: string;
  /** App version the user was running; recorded, not enforced. */
  appVersion: string;
  acceptedAt: string;
}

/** Whether the user has to accept the documents before using the app. */
export interface LegalConsentStatus {
  /** True when the gate must block the app. */
  isRequired: boolean;
  /** True when a previous acceptance exists but is outdated. */
  isUpdate: boolean;
  /** The stored record, when valid. */
  storedConsent: LegalConsentRecord | null;
}

/**
 * Narrows an unknown value to a stored consent record.
 *
 * @param value Value read from storage.
 * @returns `true` when the value has the expected shape.
 */
function isLegalConsentRecord(value: unknown): value is LegalConsentRecord {
  if (!value || typeof value !== "object") return false;

  const record = value as Record<string, unknown>;

  return (
    typeof record.termsDate === "string" &&
    typeof record.privacyDate === "string" &&
    typeof record.termsFingerprint === "string" &&
    typeof record.privacyFingerprint === "string" &&
    typeof record.appVersion === "string" &&
    typeof record.acceptedAt === "string"
  );
}

/**
 * Reads the stored consent record.
 *
 * @returns The record, or `null` when it is absent or corrupted.
 */
export function getStoredLegalConsent(): LegalConsentRecord | null {
  try {
    const raw = storage.getString(LEGAL_CONSENT_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    return isLegalConsentRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Persists a consent record.
 *
 * @param record The record to store.
 * @returns The stored record.
 */
export function setStoredLegalConsent(record: LegalConsentRecord): LegalConsentRecord {
  try {
    storage.set(LEGAL_CONSENT_STORAGE_KEY, JSON.stringify(record));
  } catch (error) {
    if (__DEV__) {
      console.warn("[LegalConsent] Failed to save consent:", error);
    }
  }

  return record;
}

/**
 * Records the user's acceptance of the current documents and app version.
 *
 * @returns The stored record.
 */
export function saveLegalConsent(): LegalConsentRecord {
  return setStoredLegalConsent({
    termsDate: CURRENT_LEGAL_VERSIONS.termsDate,
    privacyDate: CURRENT_LEGAL_VERSIONS.privacyDate,
    termsFingerprint: CURRENT_LEGAL_FINGERPRINTS.terms,
    privacyFingerprint: CURRENT_LEGAL_FINGERPRINTS.privacy,
    appVersion: CURRENT_APP_VERSION,
    acceptedAt: new Date().toISOString(),
  });
}

/**
 * Requires a fresh acceptance on:
 * - first install (no record);
 * - legal documents updated (date or text fingerprint changed).
 *
 * A new store version alone no longer asks again: the app version is recorded
 * with the acceptance for audit, but the contract did not change.
 *
 * @returns The gate status for the current install.
 */
export function checkLegalConsentStatus(): LegalConsentStatus {
  const storedConsent = getStoredLegalConsent();

  if (!storedConsent) {
    return { isRequired: true, isUpdate: false, storedConsent: null };
  }

  const matches =
    storedConsent.termsDate === CURRENT_LEGAL_VERSIONS.termsDate &&
    storedConsent.privacyDate === CURRENT_LEGAL_VERSIONS.privacyDate &&
    storedConsent.termsFingerprint === CURRENT_LEGAL_FINGERPRINTS.terms &&
    storedConsent.privacyFingerprint === CURRENT_LEGAL_FINGERPRINTS.privacy;

  return matches
    ? { isRequired: false, isUpdate: false, storedConsent }
    : { isRequired: true, isUpdate: true, storedConsent };
}

/**
 * Resolves when the legal gate has nothing left to ask.
 *
 * The UMP/ATT flow must run *after* this, because it is a native dialog and the
 * legal gate is a React Native modal: presenting both at once makes one of them
 * disappear silently.
 */
let settleGate: (() => void) | null = null;
let gateSettled: Promise<void> | null = null;

/**
 * Waits until the user has accepted the legal documents.
 *
 * @returns A promise that resolves immediately when no acceptance is required.
 */
export function legalConsentGateSettled(): Promise<void> {
  if (!checkLegalConsentStatus().isRequired) return Promise.resolve();

  if (!gateSettled) {
    gateSettled = new Promise<void>((resolve) => {
      settleGate = resolve;
    });
  }

  return gateSettled;
}

/** Marks the gate as settled. Called by the gate after acceptance. */
export function settleLegalConsentGate(): void {
  settleGate?.();
  settleGate = null;
}

/** Clears the stored acceptance. Only meant for tests and factory resets. */
export function resetLegalConsent(): void {
  try {
    storage.remove(LEGAL_CONSENT_STORAGE_KEY);
  } catch {
    /* Storage may be unavailable in tests. */
  }
  gateSettled = null;
  settleGate = null;
}
