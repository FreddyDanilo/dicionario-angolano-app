import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Which build of the app is running.
 *
 * `version` is the one the store shows — the binary's, not the OTA bundle's: a
 * user who updates the app in the store moves it, a user who receives a JS
 * update does not.
 *
 * `build` is the store's own counter (`CFBundleVersion` / `versionCode`), which
 * tells two builds of the same version apart; it is `null` when the project does
 * not set one.
 */
export interface AppVersionInfo {
  /** Version shown by the store. */
  version: string;
  /** Store build counter, when available. */
  build: string | null;
  /** Platform the app runs on. */
  platform: typeof Platform.OS;
}

/** Normalized semantic version tuple `[major, minor, patch]`. */
export type SemverTuple = readonly [number, number, number];

const MAX_VERSION_LENGTH = 64;
const SEMVER_PATTERN =
  /^\s*v?(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?(?:[-+][0-9A-Za-z.+-]+)?\s*$/;

/**
 * Parses a version string into a numeric `[major, minor, patch]` tuple.
 *
 * Accepts 2- or 3-part versions (`"15.1"`, `"15.0.3"`, `"v15.0.3"`,
 * `"15.0.3-beta.1"`) and rejects non-version values (`"Varies with device"`,
 * `"0"`, HTML fragments, empty strings).
 *
 * @param value Candidate version.
 * @returns The tuple, or `null` when the value is not a valid version.
 */
export const parseSemver = (value: unknown): SemverTuple | null => {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_VERSION_LENGTH) {
    return null;
  }

  const match = SEMVER_PATTERN.exec(value);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = match[3] !== undefined ? Number(match[3]) : 0;

  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    return null;
  }

  return [major, minor, patch];
};

/**
 * Normalizes a valid version string to `"major.minor.patch"`.
 *
 * @param value Candidate version.
 * @returns The normalized version, or `null` when invalid.
 */
export const normalizeSemver = (value: unknown): string | null => {
  const parsed = parseSemver(value);
  return parsed ? `${parsed[0]}.${parsed[1]}.${parsed[2]}` : null;
};

/**
 * Compares two version strings numerically.
 *
 * @param a First version.
 * @param b Second version.
 * @returns `-1` when `a < b`, `0` when equal, `1` when `a > b`, or `null` when
 * either value is invalid.
 */
export const compareSemver = (a: unknown, b: unknown): -1 | 0 | 1 | null => {
  const parsedA = parseSemver(a);
  const parsedB = parseSemver(b);
  if (!parsedA || !parsedB) return null;

  for (let index = 0; index < 3; index += 1) {
    if (parsedA[index] < parsedB[index]) return -1;
    if (parsedA[index] > parsedB[index]) return 1;
  }

  return 0;
};

/**
 * Returns `true` strictly when `current` is a valid version older than `target`.
 *
 * Prevents false positives on TestFlight/beta/dev builds whose version is newer
 * than the store, and fails closed (`false`) whenever either version cannot be
 * parsed.
 *
 * @param current Installed version.
 * @param target Published version.
 * @returns Whether an update is available.
 */
export const isVersionOlderThan = (current: unknown, target: unknown): boolean =>
  compareSemver(current, target) === -1;

/**
 * Reads the version of the app that is running.
 *
 * @returns The binary's version, its build number (if any) and the platform.
 */
export const appVersionInfo = (): AppVersionInfo => {
  const config = Constants.expoConfig;

  const configuredBuild =
    config?.ios?.buildNumber ??
    (config?.android?.versionCode != null ? String(config.android.versionCode) : null);

  return {
    version: Constants.nativeApplicationVersion ?? config?.version ?? "0",
    build: Constants.nativeBuildVersion ?? configuredBuild ?? null,
    platform: Platform.OS,
  };
};
