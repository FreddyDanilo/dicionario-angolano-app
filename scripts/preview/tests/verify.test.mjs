import assert from "node:assert/strict";
import test from "node:test";
import { evaluateProvisioningProfile, parseMobileProvisionXml } from "../verify.mjs";

test("parseMobileProvisionXml extracts Name, ExpirationDate, and ProvisionedDevices from CMS plist XML", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>DeveloperCertificates</key>
  <array><data>MIIFlTCCA32gAwIBAgII...</data></array>
  <key>ExpirationDate</key>
  <date>2027-11-03T11:51:11Z</date>
  <key>Name</key>
  <string>*[expo] com.freddydanilo.angolino AdHoc &amp; Test</string>
  <key>ProvisionedDevices</key>
  <array>
    <string>00008140-001A5932018B001C</string>
    <string>00008160-001271D622800036</string>
  </array>
</dict>
</plist>`;
  const parsed = parseMobileProvisionXml(xml);
  assert.equal(parsed.Name, "*[expo] com.freddydanilo.angolino AdHoc & Test");
  assert.equal(parsed.ExpirationDate, "2027-11-03T11:51:11Z");
  assert.deepEqual(parsed.ProvisionedDevices, [
    "00008140-001A5932018B001C",
    "00008160-001271D622800036",
  ]);
});

test("evaluateProvisioningProfile validates active Ad Hoc profile containing target UDID", () => {
  const result = evaluateProvisioningProfile(
    {
      Name: "*[expo] com.freddydanilo.dudopost AdHoc",
      ExpirationDate: "2028-01-01T00:00:00Z",
      ProvisionedDevices: ["00008160-001271D622800036", "00008140-001A5932018B001C"],
    },
    {
      targetName: "DudoPost.app",
      expectedUdid: "00008160-001271D622800036",
      now: new Date("2026-12-01T00:00:00Z"),
    }
  );
  assert.equal(result.isExpired, false);
  assert.equal(result.isAdHocOrDev, true);
  assert.equal(result.includesUdid, true);
});

test("evaluateProvisioningProfile catches expired profile, App Store profile, and missing UDID", () => {
  const expired = evaluateProvisioningProfile(
    {
      Name: "Old AdHoc",
      ExpirationDate: "2026-10-30T19:22:14Z",
      ProvisionedDevices: ["00008160-001271D622800036"],
    },
    { targetName: "DudoPost.app", now: new Date("2026-12-01T00:00:00Z") }
  );
  assert.equal(expired.isExpired, true);

  const appStore = evaluateProvisioningProfile(
    {
      Name: "*[expo] AppStore",
      ExpirationDate: "2028-01-01T00:00:00Z",
    },
    { targetName: "DudoPostLiveActivity.appex", now: new Date("2026-12-01T00:00:00Z") }
  );
  assert.equal(appStore.isAdHocOrDev, false);

  const missingUdid = evaluateProvisioningProfile(
    {
      Name: "AdHoc without new iPhone",
      ExpirationDate: "2028-01-01T00:00:00Z",
      ProvisionedDevices: ["00008140-001A5932018B001C"],
    },
    {
      targetName: "DudoPostShare.appex",
      expectedUdid: "00008160-001271D622800036",
      now: new Date("2026-12-01T00:00:00Z"),
    }
  );
  assert.equal(missingUdid.includesUdid, false);
});
