import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  compareManifests,
  MANIFEST_ERROR,
  parsePlistXml,
  validateManifest,
  validateRepository,
} from "../../check-privacy-manifest.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/**
 * Finds the committed manifests of the iOS targets, ignoring CocoaPods and build output.
 *
 * @param root - Repository root.
 * @returns Absolute manifest paths.
 */
function listTargetManifestsForTest(root) {
  const iosDir = join(root, "ios");
  return readdirSync(iosDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !["Pods", "build", "DerivedData"].includes(entry.name))
    .map((entry) => join(iosDir, entry.name, "PrivacyInfo.xcprivacy"))
    .filter((candidate) => existsSync(candidate));
}


const MANIFEST_XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSPrivacyTracking</key>
	<true/>
	<key>NSPrivacyTrackingDomains</key>
	<array>
		<string>googleads.g.doubleclick.net</string>
	</array>
	<key>NSPrivacyAccessedAPITypes</key>
	<array>
		<dict>
			<key>NSPrivacyAccessedAPIType</key>
			<string>NSPrivacyAccessedAPICategoryUserDefaults</string>
			<key>NSPrivacyAccessedAPITypeReasons</key>
			<array>
				<string>CA92.1</string>
			</array>
		</dict>
	</array>
</dict>
</plist>
`;

const codes = (issues) => issues.filter((issue) => issue.severity === "error").map((issue) => issue.code);

test("parsePlistXml decodes dictionaries, arrays, and booleans", () => {
  const manifest = parsePlistXml(MANIFEST_XML);
  assert.equal(manifest.NSPrivacyTracking, true);
  assert.deepEqual(manifest.NSPrivacyTrackingDomains, ["googleads.g.doubleclick.net"]);
  assert.equal(manifest.NSPrivacyAccessedAPITypes.length, 1);
  assert.deepEqual(manifest.NSPrivacyAccessedAPITypes[0].NSPrivacyAccessedAPITypeReasons, ["CA92.1"]);
});

test("tracking true with an empty domains array is the ITMS-91064 defect", () => {
  const issues = validateManifest({ NSPrivacyTracking: true, NSPrivacyTrackingDomains: [] });
  assert.deepEqual(codes(issues), [MANIFEST_ERROR.TRACKING_WITHOUT_DOMAINS]);
});

test("tracking true without the domains key is rejected as well", () => {
  assert.deepEqual(codes(validateManifest({ NSPrivacyTracking: true })), [
    MANIFEST_ERROR.TRACKING_WITHOUT_DOMAINS,
  ]);
});

test("tracking false with listed domains is invalid", () => {
  const issues = validateManifest({
    NSPrivacyTracking: false,
    NSPrivacyTrackingDomains: ["google.com"],
  });
  assert.deepEqual(codes(issues), [MANIFEST_ERROR.DOMAINS_WITHOUT_TRACKING]);
});

test("tracking true with well formed domains passes", () => {
  const issues = validateManifest({
    NSPrivacyTracking: true,
    NSPrivacyTrackingDomains: ["googleads.g.doubleclick.net", "app-measurement.com"],
    NSPrivacyCollectedDataTypes: [
      {
        NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeDeviceID",
        NSPrivacyCollectedDataTypeLinked: false,
        NSPrivacyCollectedDataTypeTracking: true,
        NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeThirdPartyAdvertising"],
      },
    ],
  });
  assert.deepEqual(codes(issues), []);
});

test("malformed tracking domains are rejected", () => {
  const malformed = [
    "https://google.com",
    "google.com/ads",
    "google.com/",
    "GOOGLE.COM",
    "*.google.com",
    "google.com:443",
    "localhost",
    "",
  ];
  for (const domain of malformed) {
    const issues = validateManifest({ NSPrivacyTracking: true, NSPrivacyTrackingDomains: [domain] });
    assert.deepEqual(codes(issues), [MANIFEST_ERROR.INVALID_DOMAIN], `domain: ${domain}`);
  }
});

test("a non boolean NSPrivacyTracking value is rejected", () => {
  const issues = validateManifest({ NSPrivacyTracking: "true" });
  assert.ok(codes(issues).includes(MANIFEST_ERROR.INVALID_TRACKING_FLAG));
});

test("tracking without any tracked collected data type only warns", () => {
  const issues = validateManifest({
    NSPrivacyTracking: true,
    NSPrivacyTrackingDomains: ["google.com"],
    NSPrivacyCollectedDataTypes: [
      {
        NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeEmailAddress",
        NSPrivacyCollectedDataTypeLinked: true,
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
      },
    ],
  });
  assert.deepEqual(codes(issues), []);
  assert.equal(issues.filter((issue) => issue.severity === "warning").length, 1);
});

test("compareManifests ignores ordering but reports drift", () => {
  const declared = {
    NSPrivacyTracking: true,
    NSPrivacyTrackingDomains: ["google.com", "doubleclick.net"],
    NSPrivacyAccessedAPITypes: [
      { NSPrivacyAccessedAPIType: "A", NSPrivacyAccessedAPITypeReasons: ["1", "2"] },
    ],
  };
  const committed = {
    NSPrivacyTracking: true,
    NSPrivacyTrackingDomains: ["doubleclick.net", "google.com"],
    NSPrivacyAccessedAPITypes: [
      { NSPrivacyAccessedAPIType: "A", NSPrivacyAccessedAPITypeReasons: ["2", "1"] },
    ],
  };
  assert.deepEqual(compareManifests(declared, committed), []);

  const drifted = { ...committed, NSPrivacyTrackingDomains: [] };
  const differences = compareManifests(declared, drifted);
  assert.equal(differences.length, 1);
  assert.match(differences[0], /NSPrivacyTrackingDomains/);
});

test("the repository declarations are valid and in sync", () => {
  const { entries, drift } = validateRepository(ROOT);
  const committed = entries.filter((entry) => entry.path.startsWith(`ios${sep}`));
  assert.ok(entries.some((entry) => entry.path === "app.json (expo.ios.privacyManifests)"));
  assert.ok(committed.length >= 1, "expected at least one committed manifest under ios/");
  assert.deepEqual(drift, []);
  for (const entry of entries) {
    assert.deepEqual(
      entry.issues.filter((issue) => issue.severity === "error"),
      [],
      entry.path
    );
  }
});

test("the shipped app manifest declares its tracking domains", () => {
  const manifests = listTargetManifestsForTest(ROOT);
  assert.ok(manifests.length >= 1, "no PrivacyInfo.xcprivacy found under ios/");
  const manifest = parsePlistXml(readFileSync(manifests[0], "utf8"));
  assert.equal(manifest.NSPrivacyTracking, true);
  assert.ok(manifest.NSPrivacyTrackingDomains.length >= 1);
  assert.ok(manifest.NSPrivacyTrackingDomains.includes("googleads.g.doubleclick.net"));
});
