#!/usr/bin/env node
/**
 * Validates the privacy manifest files shipped with the iOS app against the rules Apple
 * enforces at upload time, and keeps `app.json` in sync with the committed manifests.
 *
 * Apple TN3181 lists the combinations that make a manifest invalid:
 *
 * - `NSPrivacyTracking` is `true` while `NSPrivacyTrackingDomains` is an empty array.
 * - `NSPrivacyTracking` is `true` while some tracking domains are malformed.
 * - `NSPrivacyTracking` is `false` while `NSPrivacyTrackingDomains` still holds entries.
 *
 * The first case is the one App Store Connect reports as ITMS-91064: the manifest declares
 * tracking because ads and analytics are linked to the user, but the domains array stays
 * empty, so the uploaded binary is rejected.
 *
 * Usage:
 *
 *   node scripts/check-privacy-manifest.mjs
 *   node scripts/check-privacy-manifest.mjs --path <extracted .app or .ipa directory>
 *   node scripts/check-privacy-manifest.mjs --json
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Stable identifiers for the problems the validator reports.
 */
export const MANIFEST_ERROR = Object.freeze({
  INVALID_ROOT: "invalid-root",
  INVALID_TRACKING_FLAG: "invalid-tracking-flag",
  INVALID_DOMAINS_TYPE: "invalid-domains-type",
  TRACKING_WITHOUT_DOMAINS: "tracking-without-domains",
  DOMAINS_WITHOUT_TRACKING: "domains-without-tracking",
  INVALID_DOMAIN: "invalid-domain",
  INVALID_COLLECTED_DATA: "invalid-collected-data",
  INVALID_ACCESSED_APIS: "invalid-accessed-apis",
  TRACKING_WITHOUT_TRACKED_DATA: "tracking-without-tracked-data",
  MANIFEST_DRIFT: "manifest-drift",
});

/** XML entities decoded while reading a property list. */
const XML_ENTITIES = Object.freeze({
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
});

/** Host name rule used by the tracking domain format check. */
const DOMAIN_LABEL_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/**
 * Decodes the XML entities allowed in a property list string.
 *
 * @param value - Raw XML text.
 * @returns Decoded text.
 */
function decodeXml(value) {
  return String(value).replace(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (match, entity) => {
    const named = XML_ENTITIES[entity];
    if (named !== undefined) return named;
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith("#")) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return match;
  });
}

/**
 * Checks whether a value is a plain dictionary.
 *
 * @param value - Candidate value.
 * @returns `true` when the value is a non-null, non-array object.
 */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses an XML property list into plain JavaScript values.
 *
 * Only the value types Apple allows in a privacy manifest are supported: dictionaries,
 * arrays, strings, booleans, integers, reals, dates, and data blobs.
 *
 * @param source - Raw property list XML.
 * @returns The decoded root value of the property list.
 */
export function parsePlistXml(source) {
  const text = String(source);
  let index = 0;

  const fail = (message) => {
    throw new Error(`Invalid property list at offset ${index}: ${message}`);
  };

  const skipIgnorable = () => {
    for (;;) {
      while (index < text.length && /\s/.test(text[index])) index += 1;
      if (text.startsWith("<?", index)) {
        const end = text.indexOf("?>", index);
        if (end === -1) fail("unterminated processing instruction");
        index = end + 2;
        continue;
      }
      if (text.startsWith("<!--", index)) {
        const end = text.indexOf("-->", index);
        if (end === -1) fail("unterminated comment");
        index = end + 3;
        continue;
      }
      if (text.startsWith("<!", index)) {
        const end = text.indexOf(">", index);
        if (end === -1) fail("unterminated declaration");
        index = end + 1;
        continue;
      }
      return;
    }
  };

  const readUntil = (marker) => {
    const end = text.indexOf(marker, index);
    if (end === -1) fail(`expected ${marker}`);
    const value = text.slice(index, end);
    index = end + marker.length;
    return value;
  };

  const readOpenTag = () => {
    const match = /^<([A-Za-z][A-Za-z0-9]*)([^<>]*)>/.exec(text.slice(index));
    if (!match) fail("expected an opening tag");
    const attributes = match[2] ?? "";
    return { name: match[1], selfClosing: attributes.trimEnd().endsWith("/"), length: match[0].length };
  };

  const readValue = () => {
    skipIgnorable();
    const tag = readOpenTag();
    index += tag.length;

    switch (tag.name) {
      case "dict": {
        if (tag.selfClosing) return {};
        const result = {};
        for (;;) {
          skipIgnorable();
          if (text.startsWith("</dict>", index)) {
            index += "</dict>".length;
            return result;
          }
          const keyTag = readOpenTag();
          if (keyTag.name !== "key") fail(`expected <key> but found <${keyTag.name}>`);
          index += keyTag.length;
          const key = decodeXml(readUntil("</key>"));
          result[key] = readValue();
        }
      }
      case "array": {
        if (tag.selfClosing) return [];
        const result = [];
        for (;;) {
          skipIgnorable();
          if (text.startsWith("</array>", index)) {
            index += "</array>".length;
            return result;
          }
          result.push(readValue());
        }
      }
      case "string":
        return tag.selfClosing ? "" : decodeXml(readUntil("</string>"));
      case "integer":
      case "real":
        return Number(readUntil(`</${tag.name}>`).trim());
      case "date":
      case "data":
        return readUntil(`</${tag.name}>`).trim();
      case "true":
        return true;
      case "false":
        return false;
      default:
        return fail(`unsupported element <${tag.name}>`);
    }
  };

  skipIgnorable();
  const root = readOpenTag();
  if (root.name !== "plist") fail(`expected <plist> but found <${root.name}>`);
  index += root.length;
  const value = readValue();
  skipIgnorable();
  if (!text.startsWith("</plist>", index)) fail("expected </plist>");
  return value;
}

/**
 * Describes why a tracking domain string is invalid.
 *
 * A tracking domain must be a bare lower-case host name: no scheme, no port, no path,
 * no query, and no trailing slash.
 *
 * @param domain - Candidate domain.
 * @returns A short explanation, or `null` when the domain is well formed.
 */
function describeDomainProblem(domain) {
  if (typeof domain !== "string") return "must be a string";
  const value = domain.trim();
  if (value.length === 0) return "is empty";
  if (value !== domain) return "has leading or trailing whitespace";
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(value)) return "includes a scheme; use the bare host name";
  if (value.includes("/")) return "includes a path or a trailing slash";
  if (value.includes(":")) return "includes a port";
  if (value.includes("*")) return "includes a wildcard";
  if (value !== value.toLowerCase()) return "must be lower case";
  if (value.length > 253) return "is longer than 253 characters";
  const labels = value.split(".");
  if (labels.length < 2) return "must include a top-level domain";
  if (!labels.every((label) => DOMAIN_LABEL_RE.test(label))) return "is not a valid host name";
  return null;
}

/**
 * Validates the tracking keys, collected data types, and accessed API types of one manifest.
 *
 * @param manifest - Parsed manifest dictionary.
 * @param label - Human readable origin used as a message prefix.
 * @returns Issues with `severity` (`error` or `warning`), `code`, and `message`.
 */
export function validateManifest(manifest, label = "privacy manifest") {
  const issues = [];
  const report = (severity, code, message) => {
    issues.push({ severity, code, message: `${label}: ${message}` });
  };

  if (!isRecord(manifest)) {
    report("error", MANIFEST_ERROR.INVALID_ROOT, "the manifest root must be a dictionary");
    return issues;
  }

  const hasTracking = Object.hasOwn(manifest, "NSPrivacyTracking");
  const tracking = manifest.NSPrivacyTracking;
  if (hasTracking && typeof tracking !== "boolean") {
    report("error", MANIFEST_ERROR.INVALID_TRACKING_FLAG, "NSPrivacyTracking must be a boolean");
  }

  let domains = [];
  if (Object.hasOwn(manifest, "NSPrivacyTrackingDomains")) {
    const declared = manifest.NSPrivacyTrackingDomains;
    if (!Array.isArray(declared) || declared.some((entry) => typeof entry !== "string")) {
      report(
        "error",
        MANIFEST_ERROR.INVALID_DOMAINS_TYPE,
        "NSPrivacyTrackingDomains must be an array of strings"
      );
    } else {
      domains = declared;
    }
  }

  if (tracking === true && domains.length === 0) {
    report(
      "error",
      MANIFEST_ERROR.TRACKING_WITHOUT_DOMAINS,
      "NSPrivacyTracking is true but NSPrivacyTrackingDomains is empty (Apple ITMS-91064); " +
        "list at least one tracking domain, or set NSPrivacyTracking to false and remove the key"
    );
  }

  if (tracking === false && domains.length > 0) {
    report(
      "error",
      MANIFEST_ERROR.DOMAINS_WITHOUT_TRACKING,
      "NSPrivacyTrackingDomains is not empty while NSPrivacyTracking is false; " +
        "remove the domains or set NSPrivacyTracking to true"
    );
  }

  for (const domain of domains) {
    const problem = describeDomainProblem(domain);
    if (problem) {
      report("error", MANIFEST_ERROR.INVALID_DOMAIN, `tracking domain "${domain}" ${problem}`);
    }
  }

  const collected = manifest.NSPrivacyCollectedDataTypes;
  let trackedDataTypes = 0;
  if (collected !== undefined) {
    if (!Array.isArray(collected)) {
      report(
        "error",
        MANIFEST_ERROR.INVALID_COLLECTED_DATA,
        "NSPrivacyCollectedDataTypes must be an array of dictionaries"
      );
    } else {
      collected.forEach((entry, position) => {
        const where = `NSPrivacyCollectedDataTypes[${position}]`;
        if (!isRecord(entry)) {
          report("error", MANIFEST_ERROR.INVALID_COLLECTED_DATA, `${where} must be a dictionary`);
          return;
        }
        if (typeof entry.NSPrivacyCollectedDataType !== "string" || !entry.NSPrivacyCollectedDataType) {
          report(
            "error",
            MANIFEST_ERROR.INVALID_COLLECTED_DATA,
            `${where}.NSPrivacyCollectedDataType must be a non-empty string`
          );
        }
        if (typeof entry.NSPrivacyCollectedDataTypeLinked !== "boolean") {
          report(
            "error",
            MANIFEST_ERROR.INVALID_COLLECTED_DATA,
            `${where}.NSPrivacyCollectedDataTypeLinked must be a boolean`
          );
        }
        if (typeof entry.NSPrivacyCollectedDataTypeTracking !== "boolean") {
          report(
            "error",
            MANIFEST_ERROR.INVALID_COLLECTED_DATA,
            `${where}.NSPrivacyCollectedDataTypeTracking must be a boolean`
          );
        } else if (entry.NSPrivacyCollectedDataTypeTracking) {
          trackedDataTypes += 1;
        }
        const purposes = entry.NSPrivacyCollectedDataTypePurposes;
        if (!Array.isArray(purposes) || purposes.length === 0 || purposes.some((item) => typeof item !== "string")) {
          report(
            "error",
            MANIFEST_ERROR.INVALID_COLLECTED_DATA,
            `${where}.NSPrivacyCollectedDataTypePurposes must be a non-empty array of strings`
          );
        }
      });
    }
  }

  if (tracking === true && Array.isArray(collected) && collected.length > 0 && trackedDataTypes === 0) {
    report(
      "warning",
      MANIFEST_ERROR.TRACKING_WITHOUT_TRACKED_DATA,
      "NSPrivacyTracking is true but no collected data type sets NSPrivacyCollectedDataTypeTracking"
    );
  }

  const accessed = manifest.NSPrivacyAccessedAPITypes;
  if (accessed !== undefined) {
    if (!Array.isArray(accessed)) {
      report(
        "error",
        MANIFEST_ERROR.INVALID_ACCESSED_APIS,
        "NSPrivacyAccessedAPITypes must be an array of dictionaries"
      );
    } else {
      accessed.forEach((entry, position) => {
        const where = `NSPrivacyAccessedAPITypes[${position}]`;
        if (!isRecord(entry) || typeof entry.NSPrivacyAccessedAPIType !== "string") {
          report(
            "error",
            MANIFEST_ERROR.INVALID_ACCESSED_APIS,
            `${where} must be a dictionary with a string NSPrivacyAccessedAPIType`
          );
          return;
        }
        const reasons = entry.NSPrivacyAccessedAPITypeReasons;
        if (!Array.isArray(reasons) || reasons.length === 0 || reasons.some((item) => typeof item !== "string")) {
          report(
            "error",
            MANIFEST_ERROR.INVALID_ACCESSED_APIS,
            `${where}.NSPrivacyAccessedAPITypeReasons must be a non-empty array of strings`
          );
        }
      });
    }
  }

  return issues;
}

/**
 * Sorts a list of manifest entries by their identifying key.
 *
 * @param entries - Manifest dictionaries.
 * @param key - Property used to sort.
 * @returns A new sorted array.
 */
function sortByKey(entries, key) {
  if (!Array.isArray(entries)) return [];
  return [...entries].sort((left, right) => {
    const a = isRecord(left) ? String(left[key] ?? "") : "";
    const b = isRecord(right) ? String(right[key] ?? "") : "";
    return a.localeCompare(b);
  });
}

/**
 * Projects a manifest into an order-insensitive shape used for comparisons.
 *
 * @param manifest - Parsed manifest dictionary.
 * @returns Canonical manifest dictionary.
 */
function canonicalManifest(manifest) {
  const source = isRecord(manifest) ? manifest : {};
  const domains = Array.isArray(source.NSPrivacyTrackingDomains)
    ? [...source.NSPrivacyTrackingDomains].map((domain) => String(domain)).sort()
    : [];
  return {
    NSPrivacyTracking: source.NSPrivacyTracking ?? null,
    NSPrivacyTrackingDomains: domains,
    NSPrivacyCollectedDataTypes: sortByKey(source.NSPrivacyCollectedDataTypes, "NSPrivacyCollectedDataType").map(
      (entry) => ({
        type: entry.NSPrivacyCollectedDataType,
        linked: entry.NSPrivacyCollectedDataTypeLinked,
        tracking: entry.NSPrivacyCollectedDataTypeTracking,
        purposes: [...(entry.NSPrivacyCollectedDataTypePurposes ?? [])].sort(),
      })
    ),
    NSPrivacyAccessedAPITypes: sortByKey(source.NSPrivacyAccessedAPITypes, "NSPrivacyAccessedAPIType").map(
      (entry) => ({
        type: entry.NSPrivacyAccessedAPIType,
        reasons: [...(entry.NSPrivacyAccessedAPITypeReasons ?? [])].sort(),
      })
    ),
  };
}

/**
 * Compares the manifest declared in `app.json` with the committed privacy manifest.
 *
 * `expo prebuild` rewrites `PrivacyInfo.xcprivacy` from `ios.privacyManifests`, so any drift
 * between the two sources is a latent regression: the next regeneration silently replaces
 * the shipped manifest with the stale declaration.
 *
 * @param expected - Manifest declared in `app.json`.
 * @param actual - Manifest parsed from the committed property list.
 * @returns One message per diverging key, empty when both declarations match.
 */
export function compareManifests(expected, actual) {
  const left = canonicalManifest(expected);
  const right = canonicalManifest(actual);
  const differences = [];
  for (const key of Object.keys(left)) {
    const a = JSON.stringify(left[key]);
    const b = JSON.stringify(right[key]);
    if (a !== b) {
      differences.push(`${key} differs: app.json has ${a} but the committed manifest has ${b}`);
    }
  }
  return differences;
}

/**
 * Lists the privacy manifests of the iOS targets, ignoring CocoaPods and node_modules.
 *
 * @param iosDir - Absolute path to the `ios` directory.
 * @returns Absolute manifest paths, app target first.
 */
function listTargetManifests(iosDir) {
  if (!fs.existsSync(iosDir)) return [];
  const manifests = [];
  for (const entry of fs.readdirSync(iosDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name === "Pods" || entry.name === "build" || entry.name === "DerivedData") continue;
    const candidate = path.join(iosDir, entry.name, "PrivacyInfo.xcprivacy");
    if (fs.existsSync(candidate)) manifests.push(candidate);
  }
  const project = fs.readdirSync(iosDir).find((entry) => entry.endsWith(".xcodeproj"));
  if (project) {
    const appManifest = path.join(iosDir, project.slice(0, -".xcodeproj".length), "PrivacyInfo.xcprivacy");
    const position = manifests.indexOf(appManifest);
    if (position > 0) manifests.unshift(...manifests.splice(position, 1));
  }
  return manifests;
}

/**
 * Recursively lists every privacy manifest inside a built bundle.
 *
 * @param root - Directory of an extracted `.app`, an `.ipa` `Payload` folder, or a project.
 * @param options - `includePods` keeps manifests vendored by CocoaPods.
 * @returns Absolute manifest paths.
 */
function listBundleManifests(root, { includePods = false } = {}) {
  const found = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      if (entry.name === "Pods" && !includePods) continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (entry.name === "PrivacyInfo.xcprivacy") found.push(full);
    }
  };
  if (!fs.existsSync(root)) throw new Error(`Path not found: ${root}`);
  walk(root);
  return found.sort();
}

/**
 * Validates the repository privacy declarations: every iOS target manifest plus the
 * manifest declared in `app.json`, and the parity between both sources.
 *
 * @param root - Repository root.
 * @returns `manifests` entries with `path`, `tracking`, `domains`, `issues`; and `drift`.
 */
export function validateRepository(root) {
  const iosDir = path.join(root, "ios");
  const appJsonPath = path.join(root, "app.json");
  const entries = [];
  const drift = [];

  let declared = null;
  if (fs.existsSync(appJsonPath)) {
    const config = JSON.parse(fs.readFileSync(appJsonPath, "utf8"));
    declared = config?.expo?.ios?.privacyManifests ?? null;
  }

  const manifests = listTargetManifests(iosDir);
  for (const manifestPath of manifests) {
    const manifest = parsePlistXml(fs.readFileSync(manifestPath, "utf8"));
    entries.push({
      path: path.relative(root, manifestPath),
      tracking: manifest.NSPrivacyTracking,
      domains: Array.isArray(manifest.NSPrivacyTrackingDomains) ? manifest.NSPrivacyTrackingDomains : [],
      issues: validateManifest(manifest, path.relative(root, manifestPath)),
    });
  }

  if (declared) {
    entries.push({
      path: "app.json (expo.ios.privacyManifests)",
      tracking: declared.NSPrivacyTracking,
      domains: Array.isArray(declared.NSPrivacyTrackingDomains) ? declared.NSPrivacyTrackingDomains : [],
      issues: validateManifest(declared, "app.json (expo.ios.privacyManifests)"),
    });

    const appManifestPath = manifests[0];
    if (appManifestPath) {
      const committed = parsePlistXml(fs.readFileSync(appManifestPath, "utf8"));
      for (const difference of compareManifests(declared, committed)) {
        drift.push({
          severity: "error",
          code: MANIFEST_ERROR.MANIFEST_DRIFT,
          message: `${path.relative(root, appManifestPath)}: ${difference}`,
        });
      }
    }
  }

  return { manifests, entries, drift };
}

/**
 * Renders the issues of one manifest as a single status line.
 *
 * @param entry - Entry produced by {@link validateRepository} or the bundle scan.
 * @returns Status line without a trailing newline.
 */
function describeEntry(entry) {
  const errors = entry.issues.filter((issue) => issue.severity === "error");
  const warnings = entry.issues.filter((issue) => issue.severity === "warning");
  if (errors.length > 0) {
    return `✖ ${entry.path}: ${errors.length} error(s), ${warnings.length} warning(s)`;
  }
  const domains = Array.isArray(entry.domains) ? entry.domains.length : 0;
  const suffix = warnings.length > 0 ? ` (${warnings.length} warning(s))` : "";
  return `✔ ${entry.path}: tracking=${entry.tracking === true} domains=${domains}${suffix}`;
}

/**
 * Runs the checker and returns the process exit code.
 *
 * @param argv - Command line arguments, without the node and script entries.
 * @returns `0` when everything is valid, `1` otherwise.
 */
function main(argv) {
  const pathFlag = argv.indexOf("--path");
  const target = pathFlag === -1 ? null : argv[pathFlag + 1];
  const asJson = argv.includes("--json");
  const includePods = argv.includes("--include-pods");

  let entries;
  let drift;
  try {
    if (target) {
      const manifests = listBundleManifests(path.resolve(target), { includePods });
      entries = manifests.map((manifestPath) => {
        const manifest = parsePlistXml(fs.readFileSync(manifestPath, "utf8"));
        const label = path.relative(path.resolve(target), manifestPath) || manifestPath;
        return {
          path: label,
          tracking: manifest.NSPrivacyTracking,
          domains: Array.isArray(manifest.NSPrivacyTrackingDomains) ? manifest.NSPrivacyTrackingDomains : [],
          issues: validateManifest(manifest, label),
        };
      });
      drift = [];
    } else {
      const result = validateRepository(process.cwd());
      entries = result.entries;
      drift = result.drift;
      if (entries.length === 0) {
        console.error("No privacy manifest found under ios/ or app.json; nothing to validate.");
        return 1;
      }
    }
  } catch (error) {
    console.error(`✖ ${error.message}`);
    return 1;
  }

  const issues = [...entries.flatMap((entry) => entry.issues), ...drift];
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");

  if (asJson) {
    console.log(JSON.stringify({ entries, issues }, null, 2));
  } else {
    for (const entry of entries) console.log(describeEntry(entry));
    for (const issue of issues) console.log(`${issue.severity === "error" ? "✖" : "!"} ${issue.message}`);
    if (errors.length === 0 && warnings.length === 0) {
      console.log(`Privacy manifests OK: ${entries.length} checked.`);
    }
  }

  return errors.length === 0 ? 0 : 1;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
