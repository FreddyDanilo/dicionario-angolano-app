/**
 * Build-specific progress trackers, artifact checks, and self-healing performance
 * environment helpers for `npm run release`.
 *
 * Recognises both raw Gradle/xcodebuild output and `eas-cli-local-build-plugin`
 * Fastlane/xcbeautify phases (`[INSTALL_DEPENDENCIES]`, `[INSTALL_PODS]`,
 * `[EAGER_BUNDLE]`, `› Compiling`, `› Linking`, `› Signing`, `[PREPARE_ARTIFACTS]`),
 * advancing monotonically with clean Portuguese phase labels (`tracker.phase`).
 */

import {
  accessSync,
  chmodSync,
  constants as fsConstants,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { runCapture, stripAnsi } from "./proc.mjs";
import { formatBytes } from "./ui.mjs";

const ANDROID_MILESTONES = [
  [/\[INSTALL_DEPENDENCIES\]|npm ci/i, 0.05, "A instalar dependências (npm ci)…"],
  [/Starting a Gradle Daemon|Configure project/i, 0.09, "A iniciar Gradle…"],
  [/Installing dependencies|Resolving dependencies|generateAutolinking/i, 0.13, "A configurar autolinking…"],
  [/> Task :app:createBundleReleaseJsAndAssets|\[EAGER_BUNDLE\]/i, 0.22, "A empacotar JS e Hermes…"],
  [/> Task :app:mergeReleaseResources/i, 0.3, "A juntar recursos Android…"],
  [/> Task :app:processReleaseResources/i, 0.36, "A processar recursos…"],
  [/> Task :app:compileReleaseKotlin/i, 0.46, "A compilar Kotlin…"],
  [/> Task :app:compileReleaseJavaWithJavac/i, 0.54, "A compilar Java…"],
  [/> Task :app:(dexBuilderRelease|dexRelease|mergeDexRelease)/i, 0.62, "A gerar bytecode DEX…"],
  [/> Task :app:(minifyReleaseWithR8|shrinkReleaseRes)/i, 0.7, "A otimizar código e recursos (R8)…"],
  [/> Task :app:(mergeReleaseNativeLibs|stripReleaseDebugSymbols)/i, 0.78, "A empacotar bibliotecas nativas…"],
  [/> Task :app:packageRelease/i, 0.84, "A empacotar APK…"],
  [/> Task :app:(bundleRelease|signReleaseBundle)/i, 0.9, "A gerar e assinar .aab…"],
  [/BUILD SUCCESSFUL/i, 0.95, "Compilação Android concluída"],
  [/\[PREPARE_ARTIFACTS\]|Successfully built|Build finished/i, 0.98, "A guardar artefacto Android…"],
];

const IOS_MILESTONES = [
  [/\[INSTALL_DEPENDENCIES\]|npm ci/i, 0.05, "A instalar dependências (npm ci)…"],
  [/\[PREPARE_CREDENTIALS\]|Creating keychain|Importing distribution certificate/i, 0.09, "A preparar certificado e perfis…"],
  [/\[INSTALL_PODS\]|Planning build|Resolve Package Graph|Installing Pods|pod install/i, 0.15, "A instalar CocoaPods…"],
  [/\[CONFIGURE_XCODE_PROJECT\]|\[CONFIGURE_EXPO_UPDATES\]/i, 0.2, "A configurar projeto Xcode…"],
  [/\[EAGER_BUNDLE\]|PhaseScriptExecution|Bundle React Native code and images/i, 0.25, "A empacotar JS e Hermes…"],
  [/CompileC |SwiftCompile |CompileSwiftSources|SwiftDriver|› Compiling /i, 0.29, "A compilar código nativo…"],
  [/\bLd \b|Ld .*normal|› Linking /i, 0.74, "A ligar binários (ld)…"],
  [/CodeSign|› Signing /i, 0.8, "A assinar aplicação e extensões…"],
  [/ARCHIVE SUCCEEDED|› Archive Succeeded/i, 0.86, "Archive Xcode concluído"],
  [/EXPORT SUCCEEDED|Successfully exported and signed the ipa/i, 0.93, "IPA exportado e assinado"],
  [/\[PREPARE_ARTIFACTS\]|Build Succeeded|Build completed|Successfully built/i, 0.98, "A guardar .ipa…"],
];

/**
 * Creates a monotonic progress tracker that advances when build output lines
 * match ordered milestone patterns and optional smooth compile-step curves.
 *
 * `feed(line)` always returns `number | null` for backwards compatibility while
 * updating `tracker.phase` with a clean human-readable status label.
 *
 * @param {Array<[RegExp, number, string?]>} milestones
 * @param {number | { start?: number, initialPhase?: string, subProgressPattern?: RegExp, subFloor?: number, subCeiling?: number, subScale?: number, subPhase?: (count: number) => string }} [options=0.02]
 * @returns {{ feed: (line: string) => number | null, readonly fraction: number, readonly phase: string }}
 */
export function createMilestoneTracker(milestones, options = 0.02) {
  const cfg = typeof options === "number" ? { start: options } : options ?? {};
  let fraction = cfg.start ?? 0.02;
  let phase = cfg.initialPhase ?? "";
  let subCount = 0;

  return {
    feed(line) {
      const clean = stripAnsi(line);
      for (const [pattern, target, label] of milestones) {
        if (pattern.test(clean)) {
          if (label) phase = label;
          if (target > fraction) {
            fraction = target;
            return fraction;
          }
          break;
        }
      }

      if (
        cfg.subProgressPattern &&
        cfg.subFloor !== undefined &&
        cfg.subCeiling !== undefined &&
        fraction >= cfg.subFloor &&
        fraction < cfg.subCeiling &&
        cfg.subProgressPattern.test(clean)
      ) {
        subCount += 1;
        if (cfg.subPhase) {
          phase = cfg.subPhase(subCount);
        }
        const scale = cfg.subScale ?? 350;
        const span = cfg.subCeiling - cfg.subFloor;
        const curved = cfg.subFloor + span * (1 - Math.exp(-subCount / scale));
        if (curved >= fraction + 0.005) {
          fraction = Math.min(cfg.subCeiling, Number(curved.toFixed(4)));
          return fraction;
        }
      }

      return null;
    },
    get fraction() {
      return fraction;
    },
    get phase() {
      return phase;
    },
  };
}

/** Creates a milestone tracker configured for Android Gradle / EAS local builds. */
export function androidTracker() {
  return createMilestoneTracker(ANDROID_MILESTONES, {
    start: 0.02,
    initialPhase: "A preparar ambiente Android…",
    subProgressPattern: /^\[RUN_GRADLEW\] > Task :|^> Task :/i,
    subFloor: 0.3,
    subCeiling: 0.61,
    subScale: 120,
    subPhase: (count) => `A compilar módulos Android (${count} tarefas)…`,
  });
}

/** Creates a milestone tracker configured for iOS Xcode / Fastlane EAS local builds. */
export function iosTracker() {
  return createMilestoneTracker(IOS_MILESTONES, {
    start: 0.02,
    initialPhase: "A preparar ambiente iOS…",
    subProgressPattern: /› Compiling |\bCompileC\b|\bSwiftCompile\b/i,
    subFloor: 0.29,
    subCeiling: 0.71,
    subScale: 450,
    subPhase: (count) => `A compilar código nativo (${count} ficheiros)…`,
  });
}

/** Reads "45%" / "Uploading 45 %" from CLI output. */
export function percentFromLine(line) {
  const match = /(\d{1,3})\s*%/.exec(stripAnsi(line));
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  return Math.min(1, Math.max(0, value / 100));
}

/**
 * Computes the output artifact path under `artifacts/builds` for a platform build.
 *
 * @param {string} root
 * @param {"android" | "ios"} platform
 * @param {{ versionName: string, android: { value: number }, ios: { value: number } }} plan
 * @param {string} slug
 * @returns {string}
 */
export function artifactPath(root, platform, plan, slug) {
  const directory = join(root, "artifacts", "builds");
  if (platform === "android") {
    return join(directory, `${slug}-${plan.versionName}-vc${plan.android.value}.aab`);
  }
  return join(directory, `${slug}-${plan.versionName}-bn${plan.ios.value}.ipa`);
}

/**
 * Determines the expected Android artifact extension (`apk` or `aab`) from an EAS build profile.
 *
 * @param {{ distribution?: string, buildType?: string, android?: { buildType?: string } }} [profile]
 * @returns {"apk" | "aab"}
 */
export function expectedAndroidExtension(profile = {}) {
  const buildType = profile?.android?.buildType ?? profile?.buildType ?? undefined;
  const distribution = profile?.distribution ?? undefined;
  if (buildType === "apk") return "apk";
  if (buildType === "app-bundle") return "aab";
  if (distribution === "internal") return "apk";
  return "aab";
}

/**
 * Verifies that the artifact exists and (for Android) that it really is an AAB
 * when store submission is enabled.
 */
export async function verifyArtifact({ path, platform, requireStoreBundle }) {
  if (!existsSync(path)) {
    throw new Error(`A build terminou mas o artefacto não foi encontrado: ${path}`);
  }
  const size = statSync(path).size;
  if (size < 1024) {
    throw new Error(`O artefacto parece vazio (${formatBytes(size)}): ${path}`);
  }

  const details = { path, size, kind: path.split(".").pop() };
  if (platform === "android") {
    const listing = await runCapture({
      command: "unzip",
      args: ["-l", path],
      timeoutMs: 30_000,
      allowFailure: true,
    });
    const entries = `${listing.stdout}\n${listing.stderr}`;
    const isBundle = /base\/manifest\/AndroidManifest\.xml/.test(entries);
    const isApk = /^\s*\d+.*\sAndroidManifest\.xml$/m.test(entries);
    if (isBundle) details.kind = "aab";
    else if (isApk) {
      details.kind = "apk";
      if (requireStoreBundle) {
        throw new Error(
          "O artefacto Android é um APK, mas a Play Store só aceita AAB. " +
            'Adiciona `"buildType": "app-bundle"` (ou remove `distribution: "internal"`) ' +
            "ao perfil de build em eas.json."
        );
      }
    }
  }
  return details;
}

/**
 * Formats a human-readable artifact path and size summary for release output.
 *
 * @param {string} root
 * @param {{ path: string, size: number, deleted?: boolean } | null | undefined} artifact
 * @returns {string}
 */
export function describeArtifact(root, artifact) {
  if (!artifact) return "—";
  if (artifact.deleted) return `apagado localmente (${formatBytes(artifact.size)})`;
  return `${relative(root, artifact.path)} (${formatBytes(artifact.size)})`;
}

/**
 * Deletes the local `.aab`/`.ipa`/`.apk` files. Refuses anything outside the builds
 * directory so a corrupted state file can never delete project files.
 *
 * @returns {{removed: {path: string, size: number}[], bytes: number}}
 */
export function removeLocalArtifacts({ artifacts, buildsDir }) {
  const base = resolve(buildsDir);
  const removed = [];
  let bytes = 0;
  for (const artifact of Object.values(artifacts)) {
    if (!artifact?.path) continue;
    const absolute = resolve(artifact.path);
    const relativePath = relative(base, absolute);
    if (
      relativePath.startsWith("..") ||
      isAbsolute(relativePath) ||
      !/\.(aab|ipa|apk)$/i.test(absolute)
    ) {
      throw new Error(`Recuso-me a apagar um ficheiro fora de artifacts/builds: ${absolute}`);
    }
    if (!existsSync(absolute)) continue;
    const size = statSync(absolute).size;
    unlinkSync(absolute);
    removed.push({ path: absolute, size });
    bytes += size;
  }
  return { removed, bytes };
}

/**
 * Deletes any `.aab`, `.ipa`, or `.apk` files left inside `buildsDir` from
 * previous or failed runs, preserving any paths listed in `preservePaths`
 * (e.g. a platform that succeeded while its parallel peer failed).
 *
 * @param {{ buildsDir: string, preservePaths?: string[] }} options
 * @returns {{ removed: { path: string, size: number }[], bytes: number }}
 */
export function cleanStaleArtifacts({ buildsDir, preservePaths = [] }) {
  const base = resolve(buildsDir);
  if (!existsSync(base)) return { removed: [], bytes: 0 };
  const preserveSet = new Set(preservePaths.filter(Boolean).map((p) => resolve(p)));
  const removed = [];
  let bytes = 0;
  for (const entry of readdirSync(base)) {
    if (!/\.(aab|ipa|apk)$/i.test(entry)) continue;
    const absolute = resolve(base, entry);
    if (preserveSet.has(absolute)) continue;
    const relativePath = relative(base, absolute);
    if (relativePath.startsWith("..") || isAbsolute(relativePath)) continue;
    try {
      const stats = statSync(absolute);
      if (!stats.isFile()) continue;
      unlinkSync(absolute);
      removed.push({ path: absolute, size: stats.size });
      bytes += stats.size;
    } catch {
      /** Ignore race conditions if the file was already removed. */
    }
  }
  return { removed, bytes };
}

/**
 * Determines whether local build artifacts should be deleted after a failed run.
 *
 * @param {{ dryRun: boolean, skipBuild: boolean, cleanArtifacts: boolean, cleanOnFail: boolean, buildsCompleted: boolean }} params
 * @returns {boolean}
 */
export function shouldCleanOnFailure({
  dryRun,
  skipBuild,
  cleanArtifacts,
  cleanOnFail,
  buildsCompleted,
}) {
  return Boolean(!dryRun && !skipBuild && cleanArtifacts && cleanOnFail && !buildsCompleted);
}

/**
 * Locates the `ccache` executable on the host machine, returning its absolute
 * path or `null` when unavailable.
 *
 * @returns {string | null}
 */
export function detectCcache() {
  const candidates = [
    process.env.CCACHE_BIN,
    "/opt/homebrew/bin/ccache",
    "/usr/local/bin/ccache",
    "/usr/bin/ccache",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Builds `ccache` environment variables tuned for `eas build --local`.
 *
 * @param {{ platform?: "android" | "ios", ccachePath?: string | null, env?: NodeJS.ProcessEnv, tempDir?: string }} [options]
 * @returns {Record<string, string>}
 */
export function ccacheEnv({
  platform,
  ccachePath = detectCcache(),
  env = process.env,
  tempDir = tmpdir(),
} = {}) {
  if (!ccachePath) return {};
  let baseDir = env.CCACHE_BASEDIR;
  if (!baseDir) {
    try {
      baseDir = realpathSync(tempDir);
    } catch {
      baseDir = tempDir;
    }
  }
  const shared = {
    USE_CCACHE: "1",
    CCACHE_MAXSIZE: env.CCACHE_MAXSIZE || "20G",
    CCACHE_NOHASHDIR: "1",
    CCACHE_BASEDIR: baseDir,
    CCACHE_SLOPPINESS:
      env.CCACHE_SLOPPINESS ||
      "clang_index_store,include_file_ctime,include_file_mtime,ivfsoverlay,modules,pch_defines,time_macros",
    CCACHE_COMPRESS: "1",
    CCACHE_COMPRESSLEVEL: "1",
  };
  if (platform === "android") {
    return {
      ...shared,
      CMAKE_C_COMPILER_LAUNCHER: env.CMAKE_C_COMPILER_LAUNCHER || ccachePath,
      CMAKE_CXX_COMPILER_LAUNCHER: env.CMAKE_CXX_COMPILER_LAUNCHER || ccachePath,
    };
  }
  return shared;
}

/**
 * Tests whether a directory is writable by probing a temporary file.
 *
 * @param {string} dirPath
 * @returns {boolean}
 */
export function isDirectoryWritable(dirPath) {
  try {
    mkdirSync(dirPath, { recursive: true });
    accessSync(dirPath, fsConstants.W_OK);
    const probe = join(dirPath, `.release-write-probe-${process.pid}-${Date.now()}`);
    writeFileSync(probe, "ok", "utf8");
    rmSync(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves a writable npm cache directory, transparently falling back to
 * `~/Library/Caches/mobile-preview-npm` when `~/.npm/_cacache/tmp` hits `EPERM`.
 *
 * @param {{ homeDir?: string, env?: NodeJS.ProcessEnv, probeFn?: (dir: string) => boolean }} [options]
 * @returns {{ path: string, fallback: boolean }}
 */
export function resolveWritableNpmCache({
  homeDir = homedir(),
  env = process.env,
  probeFn = isDirectoryWritable,
} = {}) {
  const explicit = env.NPM_CONFIG_CACHE || env.npm_config_cache;
  if (explicit && probeFn(explicit)) {
    return { path: explicit, fallback: false };
  }
  const defaultTmp = join(homeDir, ".npm", "_cacache", "tmp");
  if (probeFn(defaultTmp)) {
    return { path: join(homeDir, ".npm"), fallback: false };
  }
  const fallbackDir = join(homeDir, "Library", "Caches", "mobile-preview-npm");
  mkdirSync(fallbackDir, { recursive: true });
  return { path: fallbackDir, fallback: true };
}

/**
 * Audits macOS Provisioning Profiles folders for read-only `.mobileprovision`
 * files that crash `PREPARE_CREDENTIALS`, repairing permissions with `chmod u+w`.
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
 * Builds the full performance-tuned environment passed to `eas build --local`
 * during `npm run release` (offline-first npm, disabled expo-doctor, prebuilt
 * RNCore/Expo modules, ccache, and Apple Silicon 16 GB RAM parallel caps).
 *
 * @param {{ platform: "android" | "ios", parallel?: boolean, npmCacheDir?: string | null, ccachePath?: string | null, env?: NodeJS.ProcessEnv }} options
 * @returns {Record<string, string>}
 */
export function releaseBuildEnv({
  platform,
  parallel = false,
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

  return {
    ...shared,
    ...(parallel
      ? {
          GRADLE_OPTS:
            env.GRADLE_OPTS ||
            "-Xmx3584m -XX:MaxMetaspaceSize=768m -Dorg.gradle.workers.max=4",
        }
      : {}),
  };
}

/**
 * Resolves the Google Play submission track from a parsed EAS submit profile.
 *
 * @param {{ android?: { track?: string } } | null | undefined} submitProfile
 * @returns {string}
 */
export function resolveAndroidTrack(submitProfile) {
  return submitProfile?.android?.track ?? "production";
}

/**
 * Keeps only the most recent `keep` run directories under `.release/logs`.
 *
 * @param {{ logsDir: string, keep?: number, preserveDir?: string | null }} options
 * @returns {{ removed: string[] }}
 */
export function pruneOldLogs({ logsDir, keep = 5, preserveDir = null }) {
  const base = resolve(logsDir);
  if (!existsSync(base)) return { removed: [] };
  const preserve = preserveDir ? resolve(preserveDir) : null;
  const entries = readdirSync(base)
    .map((name) => ({ name, path: resolve(base, name) }))
    .filter(({ path }) => {
      try {
        return statSync(path).isDirectory();
      } catch {
        return false;
      }
    })
    .sort((a, b) => b.name.localeCompare(a.name));

  const removed = [];
  let kept = 0;
  for (const entry of entries) {
    if (preserve && entry.path === preserve) {
      kept++;
      continue;
    }
    if (kept < keep) {
      kept++;
      continue;
    }
    try {
      rmSync(entry.path, { recursive: true, force: true });
      removed.push(entry.path);
    } catch {
      /** Ignore log cleanup errors. */
    }
  }
  return { removed };
}
