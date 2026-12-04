/**
 * Performance tuning, self-healing environment probes, and build fingerprinting
 * for local `preview` builds on macOS (Apple Silicon / Intel).
 */

import { createHash } from "node:crypto";
import {
  accessSync,
  chmodSync,
  constants as fsConstants,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { cpus, homedir, totalmem } from "node:os";
import { join } from "node:path";
import { ccacheEnv } from "../release/builds.mjs";
import { runCapture } from "../release/proc.mjs";

const NATIVE_PATH_PATTERN = /^(ios\/|android\/|plugins\/|patches\/|app\.json$|eas\.json$|package\.json$|package-lock\.json$)/;
const IGNORED_FINGERPRINT_PATTERN = /^(artifacts\/|\.release\/|docs\/|coverage\/|dist\/|\.DS_Store$)/;

/**
 * Tests whether a directory is writable by the current user by probing a temp file.
 *
 * @param {string} dirPath
 * @returns {boolean}
 */
export function isDirectoryWritable(dirPath) {
  try {
    mkdirSync(dirPath, { recursive: true });
    accessSync(dirPath, fsConstants.W_OK);
    const probe = join(dirPath, `.preview-write-probe-${process.pid}-${Date.now()}`);
    writeFileSync(probe, "ok", "utf8");
    rmSync(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves a writable npm cache directory.
 *
 * If the default `~/.npm/_cacache/tmp` has root-owned files (`EPERM`), falls back
 * transparently to a user-owned persistent cache under `~/Library/Caches/mobile-preview-npm`
 * so `npm ci` inside `eas build --local` never fails and stays warm across all apps.
 *
 * @param {{ homeDir?: string, env?: NodeJS.ProcessEnv, probeFn?: (dir: string) => boolean }} [options]
 * @returns {{ path: string, fallback: boolean, reason: string | null }}
 */
export function resolveWritableNpmCache({
  homeDir = homedir(),
  env = process.env,
  probeFn = isDirectoryWritable,
} = {}) {
  const explicit = env.NPM_CONFIG_CACHE || env.npm_config_cache;
  if (explicit && probeFn(explicit)) {
    return { path: explicit, fallback: false, reason: null };
  }

  const defaultTmp = join(homeDir, ".npm", "_cacache", "tmp");
  if (probeFn(defaultTmp)) {
    return { path: join(homeDir, ".npm"), fallback: false, reason: null };
  }

  const fallbackDir = join(homeDir, "Library", "Caches", "mobile-preview-npm");
  mkdirSync(fallbackDir, { recursive: true });
  return {
    path: fallbackDir,
    fallback: true,
    reason: "~/.npm sem permissão de escrita (EPERM); a usar cache gravável partilhada",
  };
}

/**
 * Checks macOS Provisioning Profiles directories for unwritable `.mobileprovision`
 * files that would crash `eas build --local` during `PREPARE_CREDENTIALS`,
 * attempting `chmod u+w` when possible.
 *
 * @param {{ homeDir?: string }} [options]
 * @returns {{ ok: boolean, fixed: string[], unwritable: string[] }}
 */
export function checkProvisioningProfilesWritable({ homeDir = homedir() } = {}) {
  const dirs = [
    join(homeDir, "Library", "MobileDevice", "Provisioning Profiles"),
    join(homeDir, "Library", "Developer", "Xcode", "UserData", "Provisioning Profiles"),
  ];
  const fixed = [];
  const unwritable = [];

  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      unwritable.push(dir);
      continue;
    }
    for (const entry of entries) {
      if (!entry.endsWith(".mobileprovision")) continue;
      const fullPath = join(dir, entry);
      try {
        accessSync(fullPath, fsConstants.W_OK);
      } catch {
        try {
          const mode = statSync(fullPath).mode;
          chmodSync(fullPath, mode | 0o200);
          accessSync(fullPath, fsConstants.W_OK);
          fixed.push(fullPath);
        } catch {
          unwritable.push(fullPath);
        }
      }
    }
  }

  return { ok: unwritable.length === 0, fixed, unwritable };
}

/**
 * Determines whether Android and iOS builds should run in parallel based on host
 * memory and CPU count (safe on 16 GB Apple Silicon with controlled Gradle/Xcode caps).
 *
 * @param {{ requestedParallel?: boolean | null, platforms: string[], totalMemBytes?: number, cpuCount?: number }} options
 * @returns {boolean}
 */
export function resolvePreviewParallel({
  requestedParallel = null,
  platforms,
  totalMemBytes = totalmem(),
  cpuCount = cpus().length,
}) {
  if (platforms.length < 2) return false;
  if (requestedParallel !== null && requestedParallel !== undefined) {
    return Boolean(requestedParallel);
  }
  return totalMemBytes >= 14 * 1024 ** 3 && cpuCount >= 8;
}

/**
 * Builds the tuned environment variables passed to `eas build --profile preview --local`.
 *
 * Stacks all safe speedups: ccache (Xcode + NDK CMake), prebuilt RNCore/Expo modules,
 * offline-first npm without audit/fund overhead, no CocoaPods/Fastlane/expo-doctor
 * network delays, Android single-ABI + optional `--fast-android`, and M5 16 GB RAM caps
 * when compiling both platforms in parallel.
 *
 * @param {object} options
 * @param {"android" | "ios"} options.platform
 * @param {boolean} [options.parallel=false]
 * @param {string | null} [options.androidAbi=null]
 * @param {boolean} [options.fastAndroid=false]
 * @param {string | null} [options.npmCacheDir=null]
 * @param {string | null} [options.ccachePath]
 * @param {NodeJS.ProcessEnv} [options.env]
 * @returns {Record<string, string>}
 */
export function buildPerformanceEnv({
  platform,
  parallel = false,
  androidAbi = null,
  fastAndroid = false,
  npmCacheDir = null,
  ccachePath,
  env = process.env,
}) {
  const cacheVars = ccacheEnv({
    platform,
    ...(ccachePath !== undefined ? { ccachePath } : {}),
    env,
  });

  const shared = {
    ...cacheVars,
    EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP: "1",
    EXPO_NO_DOCTOR: "1",
    NPM_CONFIG_PREFER_OFFLINE: "true",
    NPM_CONFIG_AUDIT: "false",
    NPM_CONFIG_FUND: "false",
    NPM_CONFIG_PROGRESS: "false",
    NPM_CONFIG_UPDATE_NOTIFIER: "false",
    ...(npmCacheDir
      ? {
          NPM_CONFIG_CACHE: npmCacheDir,
          npm_config_cache: npmCacheDir,
        }
      : {}),
  };

  if (platform === "ios") {
    return {
      ...shared,
      EXPO_USE_PRECOMPILED_MODULES: "1",
      RCT_USE_PREBUILT_RNCORE: "1",
      RCT_USE_RN_DEP: "1",
      COCOAPODS_DISABLE_STATS: "1",
      FASTLANE_SKIP_UPDATE_CHECK: "1",
      FASTLANE_HIDE_CHANGELOG: "1",
      FASTLANE_DISABLE_COLORS: "1",
      ...(parallel
        ? {
            IDEBuildOperationMaxNumberOfConcurrentCompileTasks:
              env.IDEBuildOperationMaxNumberOfConcurrentCompileTasks || "4",
          }
        : {}),
    };
  }

  const androidVars = {
    ...shared,
    ...(androidAbi
      ? { ORG_GRADLE_PROJECT_reactNativeArchitectures: androidAbi }
      : {}),
    ...(fastAndroid
      ? {
          ORG_GRADLE_PROJECT_android_enableMinifyInReleaseBuilds: "false",
          ORG_GRADLE_PROJECT_android_enableShrinkResourcesInReleaseBuilds: "false",
          ORG_GRADLE_PROJECT_android_enablePngCrunchInReleaseBuilds: "false",
        }
      : {}),
    ...(parallel
      ? {
          GRADLE_OPTS:
            env.GRADLE_OPTS ||
            "-Xmx3072m -XX:MaxMetaspaceSize=768m -Dorg.gradle.workers.max=4",
        }
      : {}),
  };

  if (fastAndroid) {
    const fastProps =
      "-Pandroid.enableMinifyInReleaseBuilds=false -Pandroid.enableShrinkResourcesInReleaseBuilds=false -Pandroid.enablePngCrunchInReleaseBuilds=false";
    androidVars.GRADLE_OPTS = [
      androidVars.GRADLE_OPTS || env.GRADLE_OPTS || "",
      fastProps,
    ]
      .filter(Boolean)
      .join(" ");
  }

  return androidVars;
}

/**
 * Computes a deterministic SHA-256 fingerprint of the project state and build options
 * so unchanged builds can be skipped in ~0.2s and installed immediately.
 *
 * @param {object} options
 * @param {string} options.root
 * @param {"android" | "ios"} options.platform
 * @param {string} options.profile
 * @param {string} options.runtimeVersion
 * @param {string | null} [options.abi=null]
 * @param {boolean} [options.fastAndroid=false]
 * @returns {Promise<string | null>}
 */
export async function computeBuildFingerprint({
  root,
  platform,
  profile,
  runtimeVersion,
  abi = null,
  fastAndroid = false,
}) {
  const head = await runCapture({
    command: "git",
    args: ["rev-parse", "HEAD"],
    cwd: root,
    timeoutMs: 15_000,
    allowFailure: true,
  });
  if (head.code !== 0) return null;

  const [diffResult, statusResult] = await Promise.all([
    runCapture({
      command: "git",
      args: ["diff", "HEAD"],
      cwd: root,
      timeoutMs: 30_000,
      allowFailure: true,
    }),
    runCapture({
      command: "git",
      args: ["status", "--porcelain", "--untracked-files=all"],
      cwd: root,
      timeoutMs: 15_000,
      allowFailure: true,
    }),
  ]);

  const hash = createHash("sha256");
  hash.update(`platform:${platform}\n`);
  hash.update(`profile:${profile}\n`);
  hash.update(`runtime:${runtimeVersion}\n`);
  hash.update(`abi:${abi ?? "default"}\n`);
  hash.update(`fastAndroid:${fastAndroid ? "1" : "0"}\n`);
  hash.update(`head:${head.stdout.trim()}\n`);
  hash.update(`diff:${diffResult.stdout}\n`);

  const untracked = statusResult.stdout
    .split("\n")
    .filter((line) => line.startsWith("?? "))
    .map((line) => line.slice(3).trim())
    .filter((relPath) => relPath && !IGNORED_FINGERPRINT_PATTERN.test(relPath))
    .sort();

  for (const relPath of untracked) {
    const fullPath = join(root, relPath);
    if (!existsSync(fullPath)) continue;
    try {
      const stats = statSync(fullPath);
      if (!stats.isFile()) continue;
      hash.update(`untracked:${relPath}:${stats.size}:`);
      if (stats.size <= 512 * 1024) {
        hash.update(readFileSync(fullPath));
      } else {
        hash.update(String(stats.mtimeMs));
      }
      hash.update("\n");
    } catch {
      /** Ignore unreadable temporary files. */
    }
  }

  return hash.digest("hex");
}

/**
 * Classifies pending git changes into JS-only vs native changes so the CLI can
 * remind the user when a ~15s `npm run update:preview` OTA would suffice.
 *
 * @param {string} root
 * @returns {Promise<{ hasChanges: boolean, jsOnly: boolean, nativeFiles: string[], changedFiles: string[] }>}
 */
export async function detectJsOnlyChanges(root) {
  const result = await runCapture({
    command: "git",
    args: ["status", "--porcelain"],
    cwd: root,
    timeoutMs: 15_000,
    allowFailure: true,
  });
  if (result.code !== 0) {
    return { hasChanges: false, jsOnly: false, nativeFiles: [], changedFiles: [] };
  }
  const changedFiles = result.stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3).trim())
    .filter((file) => file && !IGNORED_FINGERPRINT_PATTERN.test(file));
  const nativeFiles = changedFiles.filter((file) => NATIVE_PATH_PATTERN.test(file));
  return {
    hasChanges: changedFiles.length > 0,
    jsOnly: changedFiles.length > 0 && nativeFiles.length === 0,
    nativeFiles,
    changedFiles,
  };
}
