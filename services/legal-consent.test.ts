import { storage } from "@/services/storage-kv";

import {
  checkLegalConsentStatus,
  legalConsentGateSettled,
  resetLegalConsent,
  saveLegalConsent,
  settleLegalConsentGate,
} from "./legal-consent";

const mockMemory = new Map<string, string>();

jest.mock("@/services/storage-kv", () => ({
  storage: {
    getString: (key: string) => mockMemory.get(key),
    set: (key: string, value: string) => {
      mockMemory.set(key, value);
    },
    remove: (key: string) => {
      mockMemory.delete(key);
    },
  },
}));

const KEY = "angolino_legal_consent_v1";

describe("Service/LegalConsent", () => {
  beforeEach(() => {
    mockMemory.clear();
    resetLegalConsent();
  });

  it("requires acceptance on a fresh install", () => {
    expect(checkLegalConsentStatus()).toEqual({
      isRequired: true,
      isUpdate: false,
      storedConsent: null,
    });
  });

  it("does not require acceptance after saving", () => {
    saveLegalConsent();

    const status = checkLegalConsentStatus();

    expect(status.isRequired).toBe(false);
    expect(status.storedConsent?.appVersion).toBeTruthy();
    expect(status.storedConsent?.acceptedAt).toBeTruthy();
  });

  it("asks again when a document date changed", () => {
    saveLegalConsent();

    const stored = JSON.parse(mockMemory.get(KEY) as string);
    mockMemory.set(KEY, JSON.stringify({ ...stored, termsDate: "2000-01-01" }));

    const status = checkLegalConsentStatus();

    expect(status.isRequired).toBe(true);
    expect(status.isUpdate).toBe(true);
  });

  it("does not ask again when only the app version changed", () => {
    saveLegalConsent();

    const stored = JSON.parse(mockMemory.get(KEY) as string);
    mockMemory.set(KEY, JSON.stringify({ ...stored, appVersion: "0.0.1" }));

    expect(checkLegalConsentStatus().isRequired).toBe(false);
  });

  it("asks again when the document text fingerprint changed", () => {
    saveLegalConsent();

    const stored = JSON.parse(mockMemory.get(KEY) as string);
    mockMemory.set(KEY, JSON.stringify({ ...stored, privacyFingerprint: "stale" }));

    const status = checkLegalConsentStatus();

    expect(status.isRequired).toBe(true);
    expect(status.isUpdate).toBe(true);
  });

  it("ignores a corrupted record", () => {
    mockMemory.set(KEY, "{not json");

    expect(checkLegalConsentStatus().isRequired).toBe(true);
  });

  it("settles the startup promise only after acceptance", async () => {
    let settled = false;
    void legalConsentGateSettled().then(() => {
      settled = true;
    });

    await Promise.resolve();
    expect(settled).toBe(false);

    settleLegalConsentGate();
    await legalConsentGateSettled();

    expect(settled).toBe(true);
  });

  it("resolves immediately when nothing is required", async () => {
    saveLegalConsent();

    await expect(legalConsentGateSettled()).resolves.toBeUndefined();
  });

  it("clears the stored acceptance", () => {
    saveLegalConsent();
    resetLegalConsent();

    expect(checkLegalConsentStatus().isRequired).toBe(true);
    expect(storage.getString(KEY)).toBeUndefined();
  });
});
