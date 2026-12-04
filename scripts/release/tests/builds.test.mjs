import assert from "node:assert/strict";
import { test } from "node:test";

import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  androidTracker,
  cleanStaleArtifacts,
  expectedAndroidExtension,
  iosTracker,
  percentFromLine,
  pruneOldLogs,
  releaseBuildEnv,
  removeLocalArtifacts,
} from "../builds.mjs";
import { summarizeFailure } from "../proc.mjs";

test("tracker Android avança sempre (e nunca recua)", () => {
  const tracker = androidTracker();
  const steps = [
    "> Task :app:createBundleReleaseJsAndAssets",
    "> Task :app:mergeReleaseResources",
    "> Task :app:compileReleaseKotlin",
    "> Task :app:packageRelease",
    "> Task :app:bundleRelease",
    "BUILD SUCCESSFUL in 4m 12s",
  ];
  let last = tracker.fraction;
  for (const line of steps) {
    const next = tracker.feed(line);
    if (next !== null) {
      assert.ok(next > last);
      last = next;
    }
  }
  assert.ok(last >= 0.95);
  assert.equal(tracker.feed("linha irrelevante"), null);
  assert.equal(tracker.fraction, last);
});

test("tracker iOS reconhece fases do xcodebuild e do Fastlane/EAS com sub-progresso e rótulos limpos", () => {
  const tracker = iosTracker();
  tracker.feed("[INSTALL_PODS] Installing Pods");
  assert.match(tracker.phase, /CocoaPods/);
  tracker.feed("› Compiling DudoPost » AppDelegate.mm");
  const afterCompile = tracker.fraction;
  assert.ok(afterCompile >= 0.29);
  for (let i = 0; i < 60; i++) {
    tracker.feed(`› Compiling Pod » File${i}.m`);
  }
  assert.ok(tracker.fraction > afterCompile);
  assert.match(tracker.phase, /ficheiros/);
  tracker.feed("› Linking DudoPost");
  assert.ok(tracker.fraction >= 0.74);
  tracker.feed("** ARCHIVE SUCCEEDED **");
  assert.ok(tracker.fraction >= 0.86);
  tracker.feed("** EXPORT SUCCEEDED **");
  assert.ok(tracker.fraction >= 0.93);
});

test("expectedAndroidExtension lê profile.android.buildType e distribution", () => {
  assert.equal(expectedAndroidExtension({ android: { buildType: "apk" } }), "apk");
  assert.equal(expectedAndroidExtension({ android: { buildType: "app-bundle" } }), "aab");
  assert.equal(expectedAndroidExtension({ distribution: "internal" }), "apk");
  assert.equal(expectedAndroidExtension({}), "aab");
});

test("cleanStaleArtifacts preserva caminhos concluídos em preservePaths", () => {
  const root = mkdtempSync(join(tmpdir(), "release-preserve-"));
  try {
    const builds = join(root, "artifacts", "builds");
    mkdirSync(builds, { recursive: true });
    const keepIpa = join(builds, "good.ipa");
    const badAab = join(builds, "partial.aab");
    writeFileSync(keepIpa, Buffer.alloc(1024));
    writeFileSync(badAab, Buffer.alloc(512));

    const { removed } = cleanStaleArtifacts({ buildsDir: builds, preservePaths: [keepIpa] });
    assert.equal(removed.length, 1);
    assert.equal(existsSync(keepIpa), true);
    assert.equal(existsSync(badAab), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("releaseBuildEnv desativa expo-doctor, ativa npm offline e limita tarefas em paralelo", () => {
  const ios = releaseBuildEnv({
    platform: "ios",
    parallel: true,
    npmCacheDir: "/tmp/npm",
    ccachePath: "/opt/homebrew/bin/ccache",
    env: {},
  });
  assert.equal(ios.EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP, "1");
  assert.equal(ios.NPM_CONFIG_PREFER_OFFLINE, "true");
  assert.equal(ios.NPM_CONFIG_CACHE, "/tmp/npm");
  assert.equal(ios.EXPO_USE_PRECOMPILED_MODULES, "1");
  assert.equal(ios.IDEBuildOperationMaxNumberOfConcurrentCompileTasks, "4");
});

test("percentFromLine lê percentagens e ignora o resto", () => {
  assert.equal(percentFromLine("Uploading 45%"), 0.45);
  assert.equal(percentFromLine("Progress: 100 %"), 1);
  assert.equal(percentFromLine("sem percentagem"), null);
  assert.equal(percentFromLine("150%"), 1);
});


test("removeLocalArtifacts apaga só .aab/.ipa dentro de artifacts/builds", () => {
  const root = mkdtempSync(join(tmpdir(), "release-clean-"));
  try {
    const builds = join(root, "artifacts", "builds");
    mkdirSync(builds, { recursive: true });
    writeFileSync(join(builds, "app.aab"), Buffer.alloc(2048));
    writeFileSync(join(builds, "app.ipa"), Buffer.alloc(1024));
    const outside = join(root, "keep.txt");
    writeFileSync(outside, "não apagar");

    const artifacts = {
      android: { path: join(builds, "app.aab"), size: 2048 },
      ios: { path: join(builds, "app.ipa"), size: 1024 },
    };
    const { removed, bytes } = removeLocalArtifacts({ artifacts, buildsDir: builds });

    assert.equal(removed.length, 2);
    assert.equal(bytes, 3072);
    assert.equal(existsSync(join(builds, "app.aab")), false);
    assert.equal(existsSync(join(builds, "app.ipa")), false);
    assert.equal(existsSync(outside), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("removeLocalArtifacts recusa caminhos fora da pasta de builds", () => {
  const root = mkdtempSync(join(tmpdir(), "release-clean-"));
  try {
    const builds = join(root, "artifacts", "builds");
    mkdirSync(builds, { recursive: true });
    const outside = join(root, "fora.aab");
    writeFileSync(outside, "x");
    assert.throws(
      () =>
        removeLocalArtifacts({
          artifacts: { android: { path: outside, size: 1 } },
          buildsDir: builds,
        }),
      /fora de artifacts\/builds/
    );
    assert.equal(existsSync(outside), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("cleanStaleArtifacts apaga .aab/.ipa/.apk órfãos e mantém outros ficheiros", () => {
  const root = mkdtempSync(join(tmpdir(), "release-stale-"));
  try {
    const builds = join(root, "artifacts", "builds");
    mkdirSync(builds, { recursive: true });
    writeFileSync(join(builds, "old-15.0.10.aab"), Buffer.alloc(4096));
    writeFileSync(join(builds, "old-15.0.10.ipa"), Buffer.alloc(2048));
    writeFileSync(join(builds, "README.txt"), "manter");

    const { removed, bytes } = cleanStaleArtifacts({ buildsDir: builds });
    assert.equal(removed.length, 2);
    assert.equal(bytes, 6144);
    assert.equal(existsSync(join(builds, "old-15.0.10.aab")), false);
    assert.equal(existsSync(join(builds, "old-15.0.10.ipa")), false);
    assert.equal(existsSync(join(builds, "README.txt")), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("pruneOldLogs mantém apenas os logs mais recentes e a pasta atual", () => {
  const root = mkdtempSync(join(tmpdir(), "release-logs-"));
  try {
    const logs = join(root, "logs");
    const runs = [
      "20261127-100000",
      "20261127-110000",
      "20261127-120000",
      "20261127-130000",
      "20261127-140000",
      "20261127-150000",
      "20261127-160000",
    ];
    for (const run of runs) mkdirSync(join(logs, run), { recursive: true });

    const { removed } = pruneOldLogs({ logsDir: logs, keep: 3 });
    assert.equal(removed.length, 4);
    assert.equal(existsSync(join(logs, "20261127-160000")), true);
    assert.equal(existsSync(join(logs, "20261127-150000")), true);
    assert.equal(existsSync(join(logs, "20261127-140000")), true);
    assert.equal(existsSync(join(logs, "20261127-130000")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("summarizeFailure preserva mensagem de quota antes de Error: GraphQL request failed.", () => {
  const tail = [
    "✔ Uploaded to EAS 5s",
    "This account has used its local builds from the free plan this month, which will reset in 3 days.",
    "Request ID: 56a19f3e-6607-4b00-b857-a996ba4bfd70",
    "    Error: GraphQL request failed.",
  ];
  const summary = summarizeFailure(tail);
  assert.match(summary, /used its local builds from the free plan/);
  assert.match(summary, /GraphQL request failed/);
});
