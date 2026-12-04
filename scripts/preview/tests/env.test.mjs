import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildPerformanceEnv,
  checkProvisioningProfilesWritable,
  resolvePreviewParallel,
  resolveWritableNpmCache,
} from "../env.mjs";

test("resolveWritableNpmCache falls back when default ~/.npm is not writable", () => {
  const fakeHome = mkdtempSync(join(tmpdir(), "preview-env-home-"));
  try {
    const res = resolveWritableNpmCache({
      homeDir: fakeHome,
      env: {},
      probeFn: () => false,
    });
    assert.equal(res.fallback, true);
    assert.equal(res.path, join(fakeHome, "Library", "Caches", "mobile-preview-npm"));
    assert.ok(res.reason);
  } finally {
    rmSync(fakeHome, { recursive: true, force: true });
  }
});

test("resolveWritableNpmCache uses ~/.npm when writable", () => {
  const fakeHome = mkdtempSync(join(tmpdir(), "preview-env-ok-"));
  try {
    const res = resolveWritableNpmCache({
      homeDir: fakeHome,
      env: {},
      probeFn: () => true,
    });
    assert.equal(res.fallback, false);
    assert.equal(res.path, join(fakeHome, ".npm"));
  } finally {
    rmSync(fakeHome, { recursive: true, force: true });
  }
});

test("checkProvisioningProfilesWritable auto-fixes read-only mobileprovision files", () => {
  const fakeHome = mkdtempSync(join(tmpdir(), "preview-prov-"));
  const provDir = join(fakeHome, "Library", "MobileDevice", "Provisioning Profiles");
  mkdirSync(provDir, { recursive: true });
  const filePath = join(provDir, "test.mobileprovision");
  writeFileSync(filePath, "dummy", "utf8");
  chmodSync(filePath, 0o444);

  try {
    const res = checkProvisioningProfilesWritable({ homeDir: fakeHome });
    assert.equal(res.ok, true);
    assert.equal(res.fixed.length, 1);
    assert.equal(res.unwritable.length, 0);
  } finally {
    rmSync(fakeHome, { recursive: true, force: true });
  }
});

test("buildPerformanceEnv configures iOS and Android speedups and M5 parallel RAM caps", () => {
  const iosEnv = buildPerformanceEnv({
    platform: "ios",
    parallel: true,
    npmCacheDir: "/tmp/npm-cache",
    ccachePath: "/opt/homebrew/bin/ccache",
    env: {},
  });
  assert.equal(iosEnv.USE_CCACHE, "1");
  assert.equal(iosEnv.EXPO_USE_PRECOMPILED_MODULES, "1");
  assert.equal(iosEnv.RCT_USE_PREBUILT_RNCORE, "1");
  assert.equal(iosEnv.RCT_USE_RN_DEP, "1");
  assert.equal(iosEnv.EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP, "1");
  assert.equal(iosEnv.NPM_CONFIG_PREFER_OFFLINE, "true");
  assert.equal(iosEnv.NPM_CONFIG_CACHE, "/tmp/npm-cache");
  assert.equal(iosEnv.IDEBuildOperationMaxNumberOfConcurrentCompileTasks, "4");

  const androidEnv = buildPerformanceEnv({
    platform: "android",
    parallel: true,
    androidAbi: "arm64-v8a",
    fastAndroid: true,
    npmCacheDir: "/tmp/npm-cache",
    ccachePath: "/opt/homebrew/bin/ccache",
    env: {},
  });
  assert.equal(androidEnv.ORG_GRADLE_PROJECT_reactNativeArchitectures, "arm64-v8a");
  assert.equal(androidEnv.CMAKE_CXX_COMPILER_LAUNCHER, "/opt/homebrew/bin/ccache");
  assert.match(androidEnv.GRADLE_OPTS, /-Xmx3072m/);
  assert.match(androidEnv.GRADLE_OPTS, /-Pandroid\.enableMinifyInReleaseBuilds=false/);
});

test("resolvePreviewParallel enables parallel on 16GB/10-core Apple Silicon and respects overrides", () => {
  assert.equal(
    resolvePreviewParallel({
      platforms: ["android", "ios"],
      totalMemBytes: 16 * 1024 ** 3,
      cpuCount: 10,
    }),
    true
  );
  assert.equal(
    resolvePreviewParallel({
      platforms: ["android", "ios"],
      requestedParallel: false,
      totalMemBytes: 16 * 1024 ** 3,
      cpuCount: 10,
    }),
    false
  );
  assert.equal(
    resolvePreviewParallel({
      platforms: ["android"],
      totalMemBytes: 32 * 1024 ** 3,
      cpuCount: 12,
    }),
    false
  );
});
