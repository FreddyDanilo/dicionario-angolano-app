import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  applyVersions,
  bumpSemver,
  compareSemver,
  detectProjectFiles,
  MAX_PLAY_VERSION_CODE,
  parseGradleVersions,
  parseInfoPlistVersions,
  parsePbxprojVersions,
  planVersions,
  readLocalVersions,
  replaceGradleVersions,
  replaceInfoPlistVersions,
  replacePbxprojVersions,
  resolveAppConfig,
  sanitizeNativeUpdatesTemplates,
  VersionError,
} from "../versions.mjs";

const GRADLE = `android {
    defaultConfig {
        applicationId 'com.example.app'
        minSdkVersion 24
        versionCode 24
        versionName "5.1.0"
        buildConfigField "String", "X", "\\"y\\""
    }
    buildTypes {
        release {
            minifyEnabled true
        }
    }
}
`;

const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>CFBundleShortVersionString</key>
  <string>5.0.0</string>
  <key>CFBundleVersion</key>
  <string>23</string>
</dict>
</plist>
`;

const PBXPROJ = `buildSettings = {
  CURRENT_PROJECT_VERSION = 24;
  MARKETING_VERSION = 5.1.0;
};
buildSettings = {
  CURRENT_PROJECT_VERSION = 24;
  MARKETING_VERSION = 5.1.0;
};
`;

test("lê versões do bloco defaultConfig do Gradle", () => {
  const parsed = parseGradleVersions(GRADLE);
  assert.equal(parsed.versionCode, 24);
  assert.equal(parsed.versionName, "5.1.0");
});

test("substitui versões do Gradle sem tocar no resto do ficheiro", () => {
  const { text, changes } = replaceGradleVersions(GRADLE, {
    versionCode: 25,
    versionName: "5.2.0",
  });
  assert.match(text, /versionCode 25/);
  assert.match(text, /versionName "5.2.0"/);
  assert.match(text, /minSdkVersion 24/);
  assert.match(text, /minifyEnabled true/);
  assert.equal(changes.length, 2);
});

test("lê e substitui versões do Info.plist", () => {
  assert.deepEqual(parseInfoPlistVersions(PLIST), {
    shortVersion: "5.0.0",
    buildNumber: "23",
  });
  const { text, changes } = replaceInfoPlistVersions(PLIST, {
    shortVersion: "5.2.0",
    buildNumber: 26,
  });
  assert.match(text, /<key>CFBundleShortVersionString<\/key>\s*<string>5.2.0<\/string>/);
  assert.match(text, /<key>CFBundleVersion<\/key>\s*<string>26<\/string>/);
  assert.equal(changes.length, 2);
});

test("lê e substitui versões do project.pbxproj (todas as configurações)", () => {
  const parsed = parsePbxprojVersions(PBXPROJ);
  assert.deepEqual(parsed.projectVersions, ["24"]);
  assert.deepEqual(parsed.marketingVersions, ["5.1.0"]);
  const { text } = replacePbxprojVersions(PBXPROJ, {
    buildNumber: 25,
    shortVersion: "5.2.0",
  });
  const occurrences = text.match(/CURRENT_PROJECT_VERSION = 25;/g) ?? [];
  assert.equal(occurrences.length, 2);
  assert.equal((text.match(/MARKETING_VERSION = 5.2.0;/g) ?? []).length, 2);
});

test("plano usa max(todas as fontes) + 1", () => {
  const plan = planVersions({
    local: {
      versionName: "5.1.0",
      appJson: { versionCode: 24, buildNumber: 24 },
      gradle: { versionCode: 24 },
      plist: { buildNumber: "23" },
      pbxproj: { projectVersions: ["24"] },
    },
    eas: { versionCode: 22, buildNumber: 21 },
    play: { maxVersionCode: 26 },
  });
  assert.equal(plan.versionName, "5.1.1");
  assert.equal(plan.android.value, 27);
  assert.equal(plan.ios.value, 25);
  assert.equal(plan.android.maxSource, "Google Play");
});

test("plano aceita override acima do máximo", () => {
  const plan = planVersions({
    local: {
      versionName: "5.1.0",
      appJson: { versionCode: 24 },
      gradle: { versionCode: null },
      plist: { buildNumber: null },
      pbxproj: { projectVersions: [] },
    },
    eas: null,
    play: null,
    versionCode: 30,
    buildNumber: 31,
  });
  assert.equal(plan.android.value, 30);
  assert.equal(plan.ios.value, 31);
});

test("plano rejeita override que colidiria com o máximo", () => {
  const local = {
    versionName: "5.1.0",
    appJson: { versionCode: 24, buildNumber: 24 },
    gradle: { versionCode: 24 },
    plist: { buildNumber: null },
    pbxproj: { projectVersions: [] },
  };
  assert.throws(
    () => planVersions({ local, eas: null, play: { maxVersionCode: 40 }, versionCode: 40 }),
    VersionError
  );
  assert.throws(
    () => planVersions({ local, eas: null, play: null, buildNumber: 24 }),
    VersionError
  );
});

test("--force permite reutilizar uma versão", () => {
  const local = {
    versionName: "5.1.0",
    appJson: { versionCode: 24, buildNumber: 24 },
    gradle: { versionCode: 24 },
    plist: { buildNumber: null },
    pbxproj: { projectVersions: [] },
  };
  const plan = planVersions({
    local,
    eas: null,
    play: null,
    versionCode: 24,
    force: true,
  });
  assert.equal(plan.android.value, 24);
});

test("planVersions faz bump patch automático com rollover .9 -> +0.1.0", () => {
  const makeLocal = (versionName) => ({
    versionName,
    appJson: { versionCode: 24, buildNumber: 24 },
    gradle: { versionCode: 24 },
    plist: { buildNumber: null },
    pbxproj: { projectVersions: [] },
  });
  assert.equal(planVersions({ local: makeLocal("15.0.0"), eas: null, play: null }).versionName, "15.0.1");
  assert.equal(planVersions({ local: makeLocal("15.0.8"), eas: null, play: null }).versionName, "15.0.9");
  assert.equal(planVersions({ local: makeLocal("15.0.9"), eas: null, play: null }).versionName, "15.1.0");
  assert.equal(planVersions({ local: makeLocal("15.0.11"), eas: null, play: null }).versionName, "15.1.0");
  assert.equal(planVersions({ local: makeLocal("15.9.9"), eas: null, play: null }).versionName, "16.0.0");
  assert.equal(planVersions({ local: makeLocal("15.0.0"), eas: null, play: null, bump: "minor" }).versionName, "15.1.0");
  assert.equal(planVersions({ local: makeLocal("15.9.0"), eas: null, play: null, bump: "minor" }).versionName, "16.0.0");
  assert.equal(planVersions({ local: makeLocal("15.0.0"), eas: null, play: null, bump: "none" }).versionName, "15.0.0");
  assert.equal(bumpSemver("15.0.9", "patch"), "15.1.0");
  assert.equal(compareSemver("15.1.0", "15.0.11"), 1);
});

test("validação das políticas Apple App Store e Google Play", () => {
  const local = {
    versionName: "15.1.0",
    appJson: { versionCode: 24, buildNumber: 24 },
    gradle: { versionCode: 24 },
    plist: { buildNumber: null },
    pbxproj: { projectVersions: [] },
  };
  assert.throws(
    () => planVersions({ local, eas: null, play: null, versionName: "15.1.1-beta.1" }),
    VersionError
  );
  assert.throws(
    () => planVersions({ local, eas: null, play: null, versionName: "15.0.9" }),
    VersionError
  );
  assert.throws(
    () => planVersions({ local, eas: null, play: null, versionCode: MAX_PLAY_VERSION_CODE + 1 }),
    VersionError
  );
});

test("applyVersions escreve app.json, Gradle, plist e pbxproj", () => {
  const root = mkdtempSync(join(tmpdir(), "release-versions-"));
  try {
    mkdirSync(join(root, "android", "app"), { recursive: true });
    mkdirSync(join(root, "ios", "Demo"), { recursive: true });
    mkdirSync(join(root, "ios", "Demo.xcodeproj"), { recursive: true });
    writeFileSync(
      join(root, "app.json"),
      JSON.stringify(
        {
          expo: {
            name: "Demo",
            slug: "demo",
            version: "5.1.0",
            android: { package: "com.example.demo", versionCode: 24 },
            ios: { bundleIdentifier: "com.example.demo", buildNumber: "24" },
          },
        },
        null,
        2
      ) + "\n"
    );
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ name: "demo", version: "5.1.0" }, null, 2) + "\n"
    );
    writeFileSync(join(root, "android", "app", "build.gradle"), GRADLE);
    writeFileSync(join(root, "ios", "Demo", "Info.plist"), PLIST);
    writeFileSync(join(root, "ios", "Demo.xcodeproj", "project.pbxproj"), PBXPROJ);

    const files = detectProjectFiles(root);
    const local = readLocalVersions(files);
    const plan = planVersions({ local, eas: null, play: null, versionName: "5.2.0" });
    const changes = applyVersions(root, files, plan);

    assert.ok(changes.length >= 5);
    const app = JSON.parse(readFileSync(files.appJson, "utf8"));
    const pkg = JSON.parse(readFileSync(files.packageJson, "utf8"));
    assert.equal(app.expo.version, "5.2.0");
    assert.equal(pkg.version, "5.2.0");
    assert.equal(app.expo.android.versionCode, 25);
    assert.equal(app.expo.ios.buildNumber, "25");
    assert.match(readFileSync(files.gradle, "utf8"), /versionCode 25/);
    assert.match(readFileSync(files.infoPlist, "utf8"), /<string>25<\/string>/);
    assert.match(
      readFileSync(files.pbxproj, "utf8"),
      /CURRENT_PROJECT_VERSION = 25;/
    );
    /** Idempotency: re-applying leaves no stale version artifacts. */
    const secondPlan = planVersions({ local: readLocalVersions(files), eas: null, play: null });
    assert.equal(secondPlan.android.value, 26);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


test("preserva MARKETING_VERSION de targets com versão própria", () => {
  const mixed = `CURRENT_PROJECT_VERSION = 1;\nMARKETING_VERSION = 15.0.3;\nCURRENT_PROJECT_VERSION = 1;\nMARKETING_VERSION = 1.0;`;
  const { text, changes } = replacePbxprojVersions(mixed, {
    buildNumber: 46,
    shortVersion: "15.0.4",
    previousShortVersion: "15.0.3",
  });
  assert.equal((text.match(/CURRENT_PROJECT_VERSION = 46;/g) ?? []).length, 2);
  assert.equal((text.match(/MARKETING_VERSION = 15.0.4;/g) ?? []).length, 1);
  assert.equal((text.match(/MARKETING_VERSION = 1.0;/g) ?? []).length, 1);
  assert.equal(changes.filter((c) => c.field === "CURRENT_PROJECT_VERSION").length, 2);
});

test("resolveAppConfig avalia app.config.js quando presente e faz fallback para app.json", () => {
  const root = mkdtempSync(join(tmpdir(), "angolino-app-config-"));
  try {
    writeFileSync(
      join(root, "app.json"),
      JSON.stringify({ expo: { name: "Demo", version: "1.0.0" } })
    );
    const fromJson = resolveAppConfig(root);
    assert.equal(fromJson.expo.name, "Demo");
    assert.equal(fromJson.expo.extra?.eas?.projectId, undefined);

    writeFileSync(
      join(root, "app.config.js"),
      `const base = require("./app.json");
module.exports = () => ({
  expo: {
    ...base.expo,
    extra: { eas: { projectId: "test-project-id" } },
    updates: { enabled: true, url: "https://u.expo.dev/test-project-id" },
  },
});
`
    );
    const fromDynamic = resolveAppConfig(root);
    assert.equal(fromDynamic.expo.extra.eas.projectId, "test-project-id");
    assert.equal(fromDynamic.expo.updates.url, "https://u.expo.dev/test-project-id");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("sanitizeNativeUpdatesTemplates restaura placeholders sem alterar runtimeVersion", () => {
  const root = mkdtempSync(join(tmpdir(), "angolino-sanitize-"));
  try {
    const manifestPath = join(root, "AndroidManifest.xml");
    const expoPlistPath = join(root, "Expo.plist");
    writeFileSync(
      manifestPath,
      `<manifest><application>
  <meta-data android:name="expo.modules.updates.ENABLED" android:value="true"/>
  <meta-data android:name="expo.modules.updates.EXPO_UPDATE_URL" android:value="https://u.expo.dev/secret-id"/>
</application></manifest>`
    );
    writeFileSync(
      expoPlistPath,
      `<plist><dict>
  <key>EXUpdatesEnabled</key>
  <true/>
  <key>EXUpdatesRuntimeVersion</key>
  <string>11.2.2</string>
  <key>EXUpdatesURL</key>
  <string>https://u.expo.dev/secret-id</string>
</dict></plist>`
    );

    const restored = sanitizeNativeUpdatesTemplates({
      androidManifest: manifestPath,
      expoPlist: expoPlistPath,
    });
    assert.equal(restored.length, 2);

    const manifest = readFileSync(manifestPath, "utf8");
    assert.match(manifest, /expo\.modules\.updates\.ENABLED" android:value="\$\{expoUpdatesEnabled\}"/);
    assert.match(manifest, /expo\.modules\.updates\.EXPO_UPDATE_URL" android:value="\$\{expoUpdateUrl\}"/);
    assert.doesNotMatch(manifest, /secret-id/);

    const plist = readFileSync(expoPlistPath, "utf8");
    assert.match(plist, /<key>EXUpdatesEnabled<\/key>\s*<false\/>/);
    assert.match(plist, /<key>EXUpdatesRuntimeVersion<\/key>\s*<string>11\.2\.2<\/string>/);
    assert.match(plist, /<key>EXUpdatesURL<\/key>\s*<string><\/string>/);
    assert.doesNotMatch(plist, /secret-id/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
