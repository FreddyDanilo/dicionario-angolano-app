#!/usr/bin/env node
/**
 * End-to-end release CLI: local Android/iOS builds, optional Expo OTA updates,
 * Expo artifact uploads, and store submissions.
 *
 * Usage: `npm run release`
 *
 * Displays the current phase, step percentage, and overall progress. Computes
 * `versionCode` and `buildNumber` as `max(local, EAS remote, Google Play) + 1`
 * so store uploads never collide with an existing version code.
 */

import { spawn } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from "node:fs";
import { cpus, tmpdir, totalmem } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";

import {
  AppStoreError,
  createAscJwt,
  findAscCredentials,
  submitAppStoreRelease,
  uploadIosBinary,
} from "./release/appstore.mjs";
import { helpText, parseArgs, platformsFor, UsageError } from "./release/args.mjs";
import {
  androidTracker,
  artifactPath,
  checkProvisioningProfilesWritable,
  cleanStaleArtifacts,
  describeArtifact,
  expectedAndroidExtension,
  iosTracker,
  percentFromLine,
  pruneOldLogs,
  releaseBuildEnv,
  removeLocalArtifacts,
  resolveAndroidTrack,
  resolveWritableNpmCache,
  shouldCleanOnFailure,
  verifyArtifact,
} from "./release/builds.mjs";
import {
  currentEasUser,
  detectEasCli,
  EasError,
  enterLocalVersionMode,
  exitLocalVersionMode,
  getBuildProfile,
  getSubmitProfile,
  hintForEasFailure,
  inspectIosBuildCredentials,
  IOS_CREDENTIALS_HINT,
  readEasConfig,
  readEasVersions,
  recoverEasJson,
  runEas,
  syncRemoteVersion,
} from "./release/eas.mjs";
import {
  readReleaseNotesConfig,
  ReleaseNotesError,
  resolveReleaseNotes,
  toPlayReleaseNotes,
} from "./release/notes.mjs";
import { describePlayState, PlayError, publishPlayRelease, readPlayState } from "./release/play.mjs";
import { runCapture, summarizeFailure } from "./release/proc.mjs";
import { formatBytes, formatDuration, ProgressUI } from "./release/ui.mjs";
import {
  applyVersions,
  detectProjectFiles,
  planVersions,
  readJson,
  readLocalVersions,
  resolveAppConfig,
  sanitizeNativeUpdatesTemplates,
} from "./release/versions.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STATE_DIR = join(ROOT, ".release");
const STATE_FILE = join(STATE_DIR, "last-run.json");
const LOGS_DIR = join(STATE_DIR, "logs");

class ReleaseError extends Error {
  constructor(message, { hint, tail } = {}) {
    super(message);
    this.name = "ReleaseError";
    this.hint = hint;
    this.tail = tail;
  }
}

function rel(path) {
  return relative(ROOT, path);
}

function pad(text, width) {
  return String(text).padEnd(width);
}

function brief(value, width = 120) {
  const single = String(value ?? "").replace(/\s+/g, " ").trim();
  return single.length > width ? `${single.slice(0, width - 1)}…` : single;
}

function newState(options, platforms) {
  const runId = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
  return {
    runId,
    startedAt: new Date().toISOString(),
    status: "running",
    options: {
      platform: options.platform,
      profile: options.profile,
      submitProfile: options.submitProfile,
      versionName: options.versionName,
      upload: options.upload,
      cleanArtifacts: options.cleanArtifacts,
      cleanOnFail: options.cleanOnFail,
      ota: options.ota,
      submit: options.submit,
      draft: options.draft,
      runtimeVersion: options.runtimeVersion,
      playCheck: options.playCheck,
    },
    platforms,
    versions: null,
    sources: { eas: null, play: null },
    artifacts: {},
    uploads: {},
    cleaned: [],
    ota: null,
    submissions: {},
    remoteSynced: { android: false, ios: false },
    steps: {},
    warnings: [],
    logDir: null,
  };
}

function saveState(state) {
  mkdirSync(STATE_DIR, { recursive: true });
  state.updatedAt = new Date().toISOString();
  const tmpFile = `${STATE_FILE}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  renameSync(tmpFile, STATE_FILE);
}

function startCaffeinate() {
  if (process.platform !== "darwin") return () => {};
  try {
    const child = spawn("caffeinate", ["-i", "-w", String(process.pid)], {
      stdio: "ignore",
      detached: false,
    });
    child.unref?.();
    return () => {
      try {
        child.kill("SIGTERM");
      } catch {
        /** Ignore when caffeinate has already exited. */
      }
    };
  } catch {
    return () => {};
  }
}

function loadState() {
  if (!existsSync(STATE_FILE)) return null;
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    return null;
  }
}

async function checkCommand(command, args) {
  const result = await runCapture({
    command,
    args,
    cwd: ROOT,
    timeoutMs: 30_000,
    allowFailure: true,
  });
  return result.code === 0;
}

async function runPreflight({ options, platforms, config, easConfig, files, ui, state, log }) {
  const checks = [];
  const warnings = [];
  const errors = [];

  const record = (ok, label, detail, { warning = false, hint } = {}) => {
    checks.push({ ok, label, detail, warning });
    if (!ok && warning) warnings.push(`${label}: ${detail}`);
    if (!ok && !warning) errors.push({ label, detail, hint });
    const progress = checks.length / 20;
    const icon = ok ? "✔" : warning ? "!" : "✖";
    ui.progress("preflight", Math.min(0.95, progress), `${icon} ${label}`);
    log(`${ok ? "OK " : "ERR"} ${label}${detail ? ` - ${detail}` : ""}`);
  };

  const nodeMajor = Number(process.versions.node.split(".")[0]);
  record(nodeMajor >= 20, "Node.js", `${process.versions.node}`, {
    warning: false,
    hint: "Usa Node 20 ou superior.",
  });

  record(existsSync(files.appJson), "app.json", rel(files.appJson));
  record(existsSync(files.easJson), "eas.json", rel(files.easJson));
  record(
    Boolean(config.expo?.extra?.eas?.projectId),
    "EAS projectId",
    config.expo?.extra?.eas?.projectId ?? "em falta",
    {
      hint: "Define EXPO_PROJECT_ID em .env.local (ou no ambiente) ou expo.extra.eas.projectId em app.json.",
    }
  );
  record(
    Boolean(config.expo?.updates?.url),
    "Expo Updates",
    config.expo?.updates?.url ?? "em falta",
    {
      hint: "Define EXPO_PROJECT_ID em .env.local (app.config.js gera updates.url automaticamente) ou expo.updates.url em app.json.",
    }
  );

  if (options.profile === "production" && !options.skipBuild) {
    const googleTestAdMobPrefix = "ca-app-pub-3940256099942544";
    const requiredAdMobKeys = [
      ...(platforms.includes("android")
        ? ["EXPO_PUBLIC_ADMOB_ANDROID_APP_ID", "EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID"]
        : []),
      ...(platforms.includes("ios")
        ? ["EXPO_PUBLIC_ADMOB_IOS_APP_ID", "EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID"]
        : []),
    ];
    const invalidAdMobKeys = requiredAdMobKeys.filter((key) => {
      const val = process.env[key]?.trim();
      return !val || val.startsWith(googleTestAdMobPrefix);
    });
    record(
      invalidAdMobKeys.length === 0,
      "AdMob produção",
      invalidAdMobKeys.length === 0
        ? `${requiredAdMobKeys.length} IDs configurados`
        : `em falta/teste: ${invalidAdMobKeys.join(", ")}`,
      {
        hint: "Define os IDs reais do AdMob em .env.local e no EAS Environment (production).",
      }
    );
  }

  const needsEas = !options.skipBuild || options.ota || options.submit || options.upload;
  const runCodeChecks = !options.skipChecks && !options.skipBuild && !options.dryRun;
  const npmCache = resolveWritableNpmCache();
  record(
    true,
    "Cache npm",
    npmCache.fallback ? `${npmCache.path} (auto-cura EPERM)` : npmCache.path
  );
  if (npmCache.fallback) {
    warnings.push("~/.npm sem permissão de escrita (EPERM); a usar cache npm partilhada gravável.");
  }

  let buildProfileObj = null;
  try {
    buildProfileObj = getBuildProfile(easConfig, options.profile);
  } catch {
    buildProfileObj = null;
  }
  const iosDistributionType =
    buildProfileObj?.distribution === "internal" ? "AD_HOC" : "APP_STORE";

  const submitProfileNameEarly = options.submitProfile ?? options.profile ?? "production";
  const playKeyEarly = join(
    ROOT,
    getSubmitProfile(easConfig, submitProfileNameEarly)?.android?.serviceAccountKeyPath ??
      "./pc-api-key.json"
  );
  const androidPkgEarly = config.expo?.android?.package ?? null;
  const canPrefetchVersions = !options.skipBuild && needsEas;
  const prefetchedEas = canPrefetchVersions
    ? readEasVersions({ cwd: ROOT }).then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, error })
      )
    : null;
  const prefetchedPlay =
    !options.skipBuild && options.playCheck && existsSync(playKeyEarly) && androidPkgEarly
      ? readPlayState({ keyPath: playKeyEarly, packageName: androidPkgEarly }).then(
          (value) => ({ ok: true, value }),
          (error) => ({ ok: false, error })
        )
      : null;

  /** Launch independent external CLI checks in parallel to minimize preflight latency. */
  const [
    easDetectResult,
    easUserResult,
    iosCredentialsResult,
    javaOk,
    xcodeResult,
    podOk,
    gitResult,
    typecheckOk,
    releaseTestsOk,
    privacyResult,
  ] = await Promise.all([
    detectEasCli({ cwd: ROOT }).then(
      (value) => ({ ok: true, value }),
      (error) => ({ ok: false, error })
    ),
    needsEas ? currentEasUser({ cwd: ROOT }) : Promise.resolve(null),
    platforms.includes("ios") && needsEas && !options.skipBuild && config.expo?.extra?.eas?.projectId
      ? inspectIosBuildCredentials({
          appId: config.expo.extra.eas.projectId,
          bundleIdentifier: config.expo?.ios?.bundleIdentifier,
          distributionType: iosDistributionType,
        }).catch((error) => ({ ok: false, reason: `erro: ${error.message}` }))
      : Promise.resolve(null),
    platforms.includes("android") ? checkCommand("java", ["-version"]) : Promise.resolve(true),
    platforms.includes("ios") && process.platform === "darwin"
      ? runCapture({
          command: "xcodebuild",
          args: ["-version"],
          cwd: ROOT,
          timeoutMs: 30_000,
          allowFailure: true,
        })
      : Promise.resolve(null),
    platforms.includes("ios") && process.platform === "darwin"
      ? checkCommand("pod", ["--version"])
      : Promise.resolve(true),
    runCapture({
      command: "git",
      args: ["status", "--porcelain"],
      cwd: ROOT,
      timeoutMs: 30_000,
      allowFailure: true,
    }),
    runCodeChecks ? checkCommand("npm", ["run", "typecheck"]) : Promise.resolve(true),
    runCodeChecks ? checkCommand("npm", ["run", "test:release"]) : Promise.resolve(true),
    runCapture({
      command: process.execPath,
      args: ["scripts/check-privacy-manifest.mjs"],
      cwd: ROOT,
      timeoutMs: 60_000,
      allowFailure: true,
    }),
  ]);

  let eas = null;
  if (easDetectResult.ok) {
    eas = easDetectResult.value;
    record(!eas.tooOld, "eas-cli", `v${eas.version}${eas.tooOld ? " (antigo)" : ""}`, {
      warning: eas.tooOld,
      hint: "Atualiza: npm install -g eas-cli",
    });
  } else {
    record(false, "eas-cli", easDetectResult.error.message, { hint: easDetectResult.error.hint });
  }

  let easUser = easUserResult;
  if (needsEas) {
    record(Boolean(easUser), "Sessão EAS", easUser ?? "sem login", {
      warning: Boolean(options.dryRun),
      hint: "Corre `eas login` ou define EXPO_TOKEN.",
    });
  } else {
    record(true, "Sessão EAS", "não necessária");
  }

  try {
    getBuildProfile(easConfig, options.profile);
    record(true, `Perfil de build`, options.profile);
  } catch (error) {
    record(false, "Perfil de build", error.message, { hint: error.hint });
  }
  /** Fallback to "production" when no submit profile is provided, so no submit lookup runs undefined. */
  const submitProfileName = options.submitProfile ?? options.profile ?? "production";
  const submitProfile = getSubmitProfile(easConfig, submitProfileName);
  if (options.submit) {
    record(Boolean(submitProfile), "Perfil de submissão", submitProfileName, {
      hint: "Cria o perfil em eas.json (submit.<perfil>).",
    });
  }

  if (platforms.includes("android")) {
    record(javaOk, "Java", process.env.JAVA_HOME ?? "JAVA_HOME não definido", {
      warning: false,
      hint: "Instala um JDK 17+ e define JAVA_HOME.",
    });

    record(existsSync(files.gradle), "Projeto Android", rel(files.gradle), {
      hint: "Falta android/app/build.gradle; o projeto nativo Android existe?",
    });

    const sdk =
      process.env.ANDROID_HOME ||
      process.env.ANDROID_SDK_ROOT ||
      join(process.env.HOME ?? "", "Library", "Android", "sdk");
    record(existsSync(sdk), "Android SDK", sdk);

    const hasLocalKeystoreProps = existsSync(files.androidKeystoreProperties);
    let usingLocalKeystore = false;
    if (hasLocalKeystoreProps) {
      const properties = readFileSync(files.androidKeystoreProperties, "utf8");
      const isPlaceholder = /YOUR_KEYSTORE_PASSWORD|YOUR_KEY_ALIAS|YOUR_KEY_PASSWORD/i.test(
        properties
      );
      const storeFile = /^(?:storeFile|MYAPP_UPLOAD_STORE_FILE)=(.+)$/m
        .exec(properties)?.[1]
        ?.trim();
      const keystorePath = storeFile
        ? storeFile.startsWith("/")
          ? storeFile
          : join(ROOT, "android", "app", storeFile)
        : null;
      const altKeystorePath = storeFile && !storeFile.startsWith("/")
        ? join(ROOT, "android", storeFile)
        : null;
      const resolvedKeystore =
        keystorePath && existsSync(keystorePath)
          ? keystorePath
          : altKeystorePath && existsSync(altKeystorePath)
            ? altKeystorePath
            : null;
      if (isPlaceholder || (!resolvedKeystore && !storeFile)) {
        record(true, "Keystore release", "EAS remoto (keystore.properties é template)");
      } else if (resolvedKeystore) {
        usingLocalKeystore = true;
        record(true, "Keystore release", rel(resolvedKeystore));
      } else {
        record(true, "Keystore release", "EAS remoto (keystore local ausente)");
      }
    } else {
      record(true, "Keystore release", "EAS remoto (credenciais injetadas no build)");
    }

    if (existsSync(files.gradle)) {
      const gradleText = readFileSync(files.gradle, "utf8");
      const signingConfigsBlock = gradleBlock(gradleText, "signingConfigs");
      const hasReleaseSigning = Boolean(
        signingConfigsBlock && /\brelease\s*\{/.test(signingConfigsBlock)
      );
      if (hasReleaseSigning || !usingLocalKeystore) {
        record(
          true,
          "Assinatura release",
          hasReleaseSigning ? "signingConfigs.release" : "EAS remoto (injetado no build)"
        );
      } else {
        record(false, "Assinatura release", "build.gradle assina release com debug", {
          warning: true,
          hint:
            "Sem signingConfigs.release o build local só fica válido para a Play Store se o EAS injectar a chave de upload. " +
            "Configura com `eas credentials -p android` ou android/keystore.properties.",
        });
      }
    }

    const playKey =
      submitProfile?.android?.serviceAccountKeyPath ?? "./pc-api-key.json";
    record(
      existsSync(join(ROOT, playKey)),
      "Chave da Play Store",
      playKey,
      {
        warning: !options.submit,
        hint: "Necessária para verificar versões e submeter à Play Store.",
      }
    );
  }

  if (platforms.includes("ios")) {
    record(process.platform === "darwin", "macOS", process.platform, {
      hint: "Builds iOS locais só correm em macOS.",
    });
    record(Boolean(files.pbxproj && existsSync(files.pbxproj)), "Projeto Xcode", files.pbxproj ? rel(files.pbxproj) : "em falta", {
      hint: "Falta ios/*.xcodeproj; o projeto nativo iOS existe?",
    });
    record(
      privacyResult.code === 0,
      "Privacy manifest",
      privacyResult.code === 0
        ? "rastreamento coerente"
        : brief(privacyResult.stdout.trim() || privacyResult.stderr.trim() || "falhou", 90),
      {
        hint:
          "Corrige `npm run check:privacy`: NSPrivacyTracking=true exige NSPrivacyTrackingDomains " +
          "preenchido, senão a App Store rejeita com ITMS-91064.",
      }
    );
    if (process.platform === "darwin" && xcodeResult) {
      const version = xcodeResult.stdout.split("\n")[0] ?? "";
      const buildLine = xcodeResult.stdout.split("\n")[1] ?? "";
      const buildVersion = /^Build version\s+(\S+)/i.exec(buildLine)?.[1] ?? "";
      const isXcodeBeta =
        xcodeResult.code === 0 && (/beta/i.test(xcodeResult.stdout) || /[a-z]$/i.test(buildVersion) && /[a-z]$/.test(buildVersion));
      record(xcodeResult.code === 0, "Xcode", version || "xcodebuild indisponível", {
        hint: "Instala o Xcode e corre `sudo xcode-select -s /Applications/Xcode.app`.",
      });
      if (isXcodeBeta && options.submit && !options.skipBuild) {
        record(false, "Xcode Release", `${version} (${buildVersion}) é beta`, {
          warning: Boolean(options.force || options.dryRun),
          hint:
            "A App Store Connect rejeita builds de Xcode beta (erro 90534). " +
            "Instala o Xcode oficial e corre `sudo xcode-select -s /Applications/Xcode-Release.app/Contents/Developer` " +
            "(ou usa --no-submit / --force).",
        });
      }
      record(podOk, "CocoaPods", podOk ? "ok" : "em falta", { warning: true });
      if (!options.skipBuild) {
        const provCheck = checkProvisioningProfilesWritable();
        if (provCheck.fixed.length > 0) {
          log(`Corrigidas permissões de ${provCheck.fixed.length} ficheiro(s) .mobileprovision`);
        }
        record(
          provCheck.ok,
          "Provisioning Profiles",
          provCheck.ok ? "gravável" : `${provCheck.unwritable.length} ficheiro(s) bloqueados`,
          {
            hint: "Corre `chmod -R u+w ~/Library/MobileDevice/Provisioning\\ Profiles`.",
          }
        );
      }
    }

    if (iosCredentialsResult) {
      if (iosCredentialsResult.ok) {
        record(
          true,
          "Credenciais iOS",
          `certificado ${iosCredentialsResult.certificate.serialNumber}${
            iosCredentialsResult.profileStatus ? ` · perfil ${iosCredentialsResult.profileStatus}` : ""
          }`
        );
      } else if (iosCredentialsResult.reason === "perfil-expirado") {
        const targetNote = iosCredentialsResult.failedTarget
          ? ` (${iosCredentialsResult.failedTarget})`
          : "";
        record(
          false,
          "Credenciais iOS",
          `perfil expirado${targetNote} em ${iosCredentialsResult.profileExpiresAt} - o EAS regenera`,
          {
            warning: true,
            hint: "Se a regeneração automática falhar, corre `eas credentials -p ios`.",
          }
        );
      } else if (
        iosCredentialsResult.reason === "certificado-em-falta" ||
        iosCredentialsResult.reason === "certificado-expirado"
      ) {
        const missing = iosCredentialsResult.reason === "certificado-em-falta";
        const targetNote = iosCredentialsResult.failedTarget
          ? ` em ${iosCredentialsResult.failedTarget}`
          : "";
        record(
          false,
          "Credenciais iOS",
          missing
            ? `sem certificado de distribuição ligado${targetNote}`
            : `certificado expirado${targetNote} em ${iosCredentialsResult.certificate.validityNotAfter}`,
          {
            warning: Boolean(options.dryRun),
            hint: IOS_CREDENTIALS_HINT,
          }
        );
      } else if (iosCredentialsResult.reason !== "sem-token") {
        record(false, "Credenciais iOS", `não verificadas (${iosCredentialsResult.reason})`, {
          warning: true,
          hint: "Confirma com `eas credentials -p ios` se o build falhar nas credenciais.",
        });
      }
    }
  }

  try {
    const stats = statfsSync(ROOT);
    if (stats) {
      const freeBytes = Number(stats.bavail) * Number(stats.bsize);
      const freeGb = freeBytes / 1024 ** 3;
      record(freeGb > 8, "Espaço em disco", `${freeGb.toFixed(1)} GB livres`, {
        warning: true,
        hint: "As builds locais precisam de ~8 GB livres.",
      });
    }
  } catch {
    /** Ignore when `statfsSync` is unavailable on the host filesystem. */
  }

  if (gitResult.code === 0) {
    const dirty = gitResult.stdout.split("\n").filter(Boolean);
    record(dirty.length === 0, "Git", dirty.length === 0 ? "limpo" : `${dirty.length} ficheiro(s) alterados`, {
      warning: true,
    });
  }

  if (runCodeChecks) {
    record(typecheckOk, "TypeScript", typecheckOk ? "ok" : "erros de tipos", {
      hint: "Corrige `npm run typecheck` antes do release (ou usa --skip-checks em emergência).",
    });

    record(releaseTestsOk, "Testes release", releaseTestsOk ? "ok" : "falhou", {
      hint: "Corrige `npm run test:release` antes do release (ou usa --skip-checks em emergência).",
    });
  }

  let releaseNotes = null;
  if (options.submit || options.requestedSubmit) {
    const notesPath = join(ROOT, "scripts", "release", "release-notes.json");
    try {
      const notesConfig = readReleaseNotesConfig(notesPath);
      releaseNotes = resolveReleaseNotes({
        config: notesConfig,
        notes: options.notes,
        notesPt: options.notesPt,
        notesEn: options.notesEn,
        platforms,
      });
      record(true, "Novidades", Object.keys(releaseNotes.locales).join(", "));
    } catch (error) {
      if (error instanceof ReleaseNotesError) {
        record(false, "Novidades", error.message, { hint: error.hint });
      } else {
        throw error;
      }
    }
  }

  let ascCredentials = null;
  if ((options.submit || options.requestedSubmit) && platforms.includes("ios")) {
    try {
      ascCredentials = findAscCredentials({ root: ROOT });
      if (ascCredentials) {
        createAscJwt(ascCredentials);
        record(true, "App Store Connect API", ascCredentials.source);
      } else {
        record(
          false,
          "App Store Connect API",
          "sem chave .p8 (iOS faz só upload via EAS; sem novidades/revisão automática)",
          {
            warning: true,
            hint: "Guarda asc-api-key.json + AuthKey_*.p8 em ~/.config/apple-release/ para automatizar novidades e revisão iOS.",
          }
        );
      }
    } catch (error) {
      if (error instanceof AppStoreError) {
        record(false, "App Store Connect API", error.message, { hint: error.hint });
      } else {
        throw error;
      }
    }
  }

  state.warnings.push(...warnings);

  if (errors.length > 0) {
    throw new ReleaseError(
      `Verificações falharam (${errors.length}):\n${errors
        .map((error) => `  ✖ ${error.label}: ${error.detail}${error.hint ? `\n     → ${error.hint}` : ""}`)
        .join("\n")}`,
      { hint: "Corrige os pontos acima e volta a correr o comando." }
    );
  }

  return {
    checks,
    warnings,
    easUser,
    eas,
    submitProfile,
    releaseNotes,
    ascCredentials,
    npmCache,
    prefetchedEas,
    prefetchedPlay,
  };
}

function resolveParallelBuilds(options, platforms) {
  if (platforms.length < 2 || options.skipBuild) return false;
  if (options.parallel !== null && options.parallel !== undefined) {
    return Boolean(options.parallel);
  }
  // 14 GB is enough for two parallel local EAS builds on Apple Silicon (M-series).
  // With EXPO_USE_PRECOMPILED_MODULES active the RSS per build is well under 6 GB.
  // The original 23 GB threshold was conservative and excluded 16 GB machines entirely.
  return totalmem() >= 14 * 1024 ** 3 && cpus().length >= 8;
}

function planLines({ options, platforms, plan, profile, submitProfileName, releaseNotes = null, artifacts = {}, easUser, play }) {
  const lines = [];
  const willSubmit = options.dryRun ? options.requestedSubmit : options.submit;
  const parallelBuilds = resolveParallelBuilds(options, platforms);
  lines.push("");
  lines.push(`  Versão        ${plan.versionName}`);
  lines.push(
    `  Android       versionCode ${plan.android.value}   (máx. ${plan.android.max}${
      plan.android.maxSource ? ` em ${plan.android.maxSource}` : ""
    })`
  );
  lines.push(
    `  iOS           buildNumber ${plan.ios.value}   (máx. ${plan.ios.max}${
      plan.ios.maxSource ? ` em ${plan.ios.maxSource}` : ""
    })`
  );
  lines.push(`  Plataformas   ${platforms.join(" + ")}${platforms.length === 2 ? ` (${parallelBuilds ? "builds em paralelo · RAM controlada" : "builds sequenciais"})` : ""}`);
  lines.push(`  Runtime (OTA) ${plan.runtimeVersion ?? "-"}`);
  lines.push(`  Perfil build  ${options.profile}${profile.channel ? ` (canal ${profile.channel})` : ""}`);
  lines.push(
    `  Expo upload   ${options.upload ? "sim - eas upload (opcional)" : "não (submissão direta via --path)"}`
  );
  lines.push(
    `  Limpeza local ${
      options.cleanArtifacts
        ? willSubmit || options.upload
          ? `sim - apaga .aab/.ipa no fim${options.cleanOnFail ? " e em caso de falha" : ""}`
          : options.cleanOnFail
            ? "apaga em caso de falha (mantém no sucesso)"
            : "não"
        : "não (--keep-artifacts)"
    }`
  );
  lines.push(
    `  OTA opcional  ${options.ota ? `sim - canal ${profile.channel ?? "production"}` : "não (ativa com --ota)"}`
  );
  lines.push(
    `  Submissão     ${
      willSubmit
        ? options.draft
          ? `rascunho (--draft · perfil ${submitProfileName} · NÃO envia para revisão)`
          : `automática para revisão (perfil ${submitProfileName})`
        : "não"
    }`
  );
  if (willSubmit && releaseNotes?.locales) {
    for (const [locale, text] of Object.entries(releaseNotes.locales)) {
      lines.push(`  Novidades     [${locale}] ${brief(text, 78)}`);
    }
  }
  const artifactLabel = (artifact) =>
    artifact ? (typeof artifact === "string" ? rel(artifact) : rel(artifact.path)) : null;
  if (artifacts.android) lines.push(`  Android       ${artifactLabel(artifacts.android)}`);
  if (artifacts.ios) lines.push(`  iOS           ${artifactLabel(artifacts.ios)}`);
  if (play) lines.push(`  Play Store    ${play}`);
  if (easUser) lines.push(`  Conta EAS     ${easUser}`);
  lines.push("");
  lines.push(`  Fontes do versionCode:`);
  for (const source of plan.android.sources) {
    lines.push(`    · ${pad(source.source, 28)} ${source.value}`);
  }
  if (plan.ios.sources.length > 0) {
    lines.push(`  Fontes do buildNumber:`);
    for (const source of plan.ios.sources) {
      lines.push(`    · ${pad(source.source, 28)} ${source.value}`);
    }
  }
  lines.push("");
  return lines;
}

async function askYesNo(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(question)).trim().toLowerCase();
    if (!answer) return true;
    return ["s", "sim", "y", "yes"].includes(answer);
  } finally {
    rl.close();
  }
}


function gradleBlock(text, name) {
  const match = new RegExp(`\\b${name}\\s*\\{`).exec(text);
  if (!match) return null;
  const open = text.indexOf("{", match.index);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return null;
}

function createStepLogger(logDir, stepId) {
  const stream = createWriteStream(join(logDir, `${stepId}.log`), { flags: "a" });
  return {
    write(line) {
      stream.write(`${line}\n`);
    },
    close() {
      stream.end();
    },
  };
}

function makeRunId() {
  const now = new Date();
  const pad2 = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(
    now.getHours()
  )}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
}

async function buildAndroid({
  options,
  plan,
  profile,
  slug,
  ui,
  signal,
  logDir,
  parallel = false,
  npmCacheDir = null,
}) {
  const extension = expectedAndroidExtension(profile);
  const output = artifactPath(ROOT, "android", plan, slug).replace(/\.aab$/, `.${extension}`);
  mkdirSync(dirname(output), { recursive: true });
  const tracker = androidTracker();
  const logger = createStepLogger(logDir, "android");
  ui.progress(
    "android",
    0.02,
    parallel ? "A preparar Gradle (paralelo · RAM controlada)…" : "A preparar Gradle…"
  );

  const env = releaseBuildEnv({
    platform: "android",
    parallel,
    npmCacheDir,
  });

  try {
    await runEas({
      cwd: ROOT,
      args: [
        "build",
        "--platform",
        "android",
        "--profile",
        options.profile,
        "--local",
        "--non-interactive",
        "--output",
        output,
      ],
      env,
      signal,
      onLog: (line) => logger.write(line),
      onLine: (line) => {
        const hit = tracker.feed(line);
        if (hit !== null) {
          ui.progress("android", hit, tracker.phase);
        } else if (tracker.phase) {
          ui.note("android", tracker.phase);
        }
        if (options.verbose && line.trim()) {
          ui.pushLog(`[android] ${brief(line, 96)}`);
        }
      },
    });
  } catch (error) {
    throw new ReleaseError("A build Android falhou.", {
      hint: hintForEasFailure("android", (error.tail ?? []).join("\n")),
      tail: error.tail,
    });
  } finally {
    logger.close();
  }

  ui.progress("android", 0.97, "A validar artefacto Android…");
  const artifact = await verifyArtifact({
    path: output,
    platform: "android",
    requireStoreBundle: options.submit,
  });
  if (artifact.kind === "apk") {
    ui.note("android", "APK gerado (submissão Play Store desativada)");
  }
  return artifact;
}

/**
 * Validates the privacy manifests of a packaged IPA before it can be submitted.
 *
 * The App Store rejects binaries whose manifest declares tracking without tracking domains
 * (ITMS-91064), and that rejection only surfaces minutes after the upload. Scanning the
 * packaged bundle catches the defect while the build is still local.
 *
 * @param ipa - Absolute path to the built IPA.
 * @param ui - Progress UI used to report the extra step.
 */
async function assertPackagedPrivacyManifests(ipa, ui) {
  const temp = mkdtempSync(join(tmpdir(), "expo-privacy-"));
  try {
    const unpack = await runCapture({
      command: "ditto",
      args: ["-x", "-k", ipa, temp],
      cwd: ROOT,
      timeoutMs: 300_000,
      allowFailure: true,
    });
    if (unpack.code !== 0) {
      throw new ReleaseError("Não consegui descomprimir o IPA para validar o manifesto de privacidade.", {
        hint: "Confirma que o artefacto existe e que o macOS tem o comando `ditto`.",
        tail: (unpack.stderr || unpack.stdout).split("\n"),
      });
    }
    ui.note("ios", "manifesto de privacidade: a validar o IPA empacotado");
    const check = await runCapture({
      command: process.execPath,
      args: ["scripts/check-privacy-manifest.mjs", "--path", temp],
      cwd: ROOT,
      timeoutMs: 120_000,
      allowFailure: true,
    });
    if (check.code !== 0) {
      throw new ReleaseError("O build empacotado tem manifestos de privacidade inválidos.", {
        hint:
          "Corrige `npm run check:privacy` antes de voltar a submeter: NSPrivacyTracking=true exige " +
          "NSPrivacyTrackingDomains preenchido (ITMS-91064).",
        tail: check.stdout.split("\n").filter(Boolean),
      });
    }
    ui.note("ios", "manifesto de privacidade: ok");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

async function buildIos({
  options,
  plan,
  slug,
  ui,
  signal,
  logDir,
  parallel = false,
  npmCacheDir = null,
}) {
  const output = artifactPath(ROOT, "ios", plan, slug);
  mkdirSync(dirname(output), { recursive: true });
  const tracker = iosTracker();
  const logger = createStepLogger(logDir, "ios");
  ui.progress(
    "ios",
    0.02,
    parallel ? "A preparar Xcode (ccache + prebuilt · paralelo)…" : "A preparar Xcode (ccache + prebuilt)…"
  );

  const env = releaseBuildEnv({
    platform: "ios",
    parallel,
    npmCacheDir,
  });

  try {
    await runEas({
      cwd: ROOT,
      args: [
        "build",
        "--platform",
        "ios",
        "--profile",
        options.profile,
        "--local",
        "--non-interactive",
        "--output",
        output,
      ],
      env,
      signal,
      onLog: (line) => logger.write(line),
      onLine: (line) => {
        const hit = tracker.feed(line);
        if (hit !== null) {
          ui.progress("ios", hit, tracker.phase);
        } else if (tracker.phase) {
          ui.note("ios", tracker.phase);
        }
        if (options.verbose && line.trim()) {
          ui.pushLog(`[ios] ${brief(line, 96)}`);
        }
      },
    });
  } catch (error) {
    throw new ReleaseError("A build iOS falhou.", {
      hint: hintForEasFailure("ios", (error.tail ?? []).join("\n")),
      tail: error.tail,
    });
  } finally {
    logger.close();
  }

  ui.progress("ios", 0.97, "A validar manifesto de privacidade e .ipa…");
  const artifact = await verifyArtifact({ path: output, platform: "ios", requireStoreBundle: false });
  await assertPackagedPrivacyManifests(output, ui);
  return artifact;
}


async function uploadBuilds({ ui, state, signal, logDir, artifacts, platforms }) {
  const logger = createStepLogger(logDir, "upload");
  const results = {};
  try {
    for (let index = 0; index < platforms.length; index++) {
      const platform = platforms[index];
      const artifact = artifacts[platform];
      const base = index / platforms.length;
      const span = 1 / platforms.length;
      ui.progress("upload", base + 0.02, `a enviar ${platform} para o Expo…`);

      let stdout = "";
      try {
        await runEas({
          cwd: ROOT,
          args: [
            "upload",
            "-p",
            platform,
            "--build-path",
            artifact.path,
            "--non-interactive",
            "--json",
          ],
          signal,
          onLog: (line) => logger.write(`[${platform}] ${line}`),
          onLine: (line, stream) => {
            if (stream === "stdout") stdout += `${line}\n`;
            const percent = percentFromLine(line);
            if (percent !== null) {
              ui.progress("upload", base + span * Math.min(0.95, percent));
            } else if (/Uploading|Uploaded|Enviando/i.test(line)) {
              ui.note("upload", brief(line));
            }
          },
        });
      } catch (error) {
        const joinedTail = (error.tail ?? []).join("\n");
        if (/used its local builds|free plan/i.test(joinedTail)) {
          const msg = `Upload ${platform} ignorado (limite mensal do plano gratuito EAS atingido).`;
          state.warnings.push(msg);
          results[platform] = { url: null, skipped: true, reason: "free-plan-quota" };
          state.uploads[platform] = results[platform];
          ui.progress("upload", base + span, `${platform} ignorado (quota EAS)`);
          continue;
        }
        throw new ReleaseError(`O upload ${platform} para o Expo falhou.`, {
          hint:
            hintForEasFailure(platform, joinedTail) ??
            "Confirma a ligação e a sessão EAS (`eas whoami`); o passo usa `eas upload`.",
          tail: error.tail,
        });
      }

      const url = /"url"\s*:\s*"([^"]+)"/.exec(stdout)?.[1] ?? null;
      results[platform] = { url };
      state.uploads[platform] = results[platform];
      ui.progress("upload", base + span, `${platform} no Expo`);
    }
  } finally {
    logger.close();
  }
  return results;
}

async function publishOta({ options, plan, profile, ui, state, signal, logDir }) {
  const channel = profile.channel ?? "production";
  const environment = options.otaEnvironment ?? options.profile ?? "production";
  const message =
    options.otaMessage ?? `Release ${plan.versionName} (android ${plan.android.value}, ios ${plan.ios.value})`;
  const args = [
    "update",
    "--message",
    message,
    "--non-interactive",
    "--json",
    "--environment",
    environment,
  ];
  if (options.otaBranch) args.push("--branch", options.otaBranch);
  else args.push("--channel", channel);
  if (options.platform !== "all") args.push("--platform", options.platform);

  let stdout = "";
  const logger = createStepLogger(logDir, "ota");
  ui.progress("ota", 0.02, `a empacotar o bundle (canal ${channel})…`);

  try {
    await runEas({
      cwd: ROOT,
      args,
      signal,
      onLog: (line) => logger.write(line),
      onLine: (line, stream) => {
        if (stream === "stdout") stdout += `${line}\n`;
        const percent = percentFromLine(line);
        if (percent !== null) ui.progress("ota", Math.min(0.9, percent));
        if (/Exported|Exporting/i.test(line)) ui.progress("ota", 0.4, brief(line));
        else if (/Uploading|Compressing/i.test(line)) ui.progress("ota", 0.65, brief(line));
        else if (line.trim()) ui.note("ota", brief(line));
      },
    });
  } catch (error) {
    throw new ReleaseError("A publicação OTA no Expo falhou.", {
      hint: hintForEasFailure("ota", (error.tail ?? []).join("\n")),
      tail: error.tail,
    });
  } finally {
    logger.close();
  }

  let info = null;
  const start = stdout.indexOf("[");
  const end = stdout.lastIndexOf("]");
  if (start !== -1 && end !== -1) {
    try {
      const parsed = JSON.parse(stdout.slice(start, end + 1));
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const first = list[0];
      if (first) {
        info = {
          groupId: first.group ?? null,
          branch: first.branch ?? null,
          runtimeVersion: first.runtimeVersion ?? null,
          platforms: [...new Set(list.map((item) => item.platform).filter(Boolean))],
          manifestPermalink: first.manifestPermalink ?? null,
          message,
        };
      }
    } catch {
      /** Continue because the update succeeded even when JSON output cannot be parsed. */
    }
  }

  state.ota = info ?? { message, branch: options.otaBranch ?? null };
  ui.progress("ota", 0.99, "publicado");
  return state.ota;
}

async function submitStores({
  options,
  plan,
  local,
  preflight,
  ui,
  state,
  signal,
  logDir,
  artifacts,
  platforms,
  androidTrack,
}) {
  const submitProfile = options.submitProfile ?? options.profile ?? "production";
  const results = {};
  const logger = createStepLogger(logDir, "submit");

  const runAndroid = async () => {
    const stepId = "submit-android";
    const artifact = artifacts.android;
    if (!artifact?.path) {
      ui.skip(stepId, "sem artefacto");
      throw new ReleaseError("Não há artefacto android para submeter.");
    }
    ui.begin(stepId, "a iniciar envio para a Google Play…");
    const keyPath = join(
      ROOT,
      preflight.submitProfile?.android?.serviceAccountKeyPath ?? "./pc-api-key.json"
    );
    const playNotes = preflight.releaseNotes ? toPlayReleaseNotes(preflight.releaseNotes.locales) : [];
    const releaseStatus = options.draft ? "draft" : "completed";
    logger.write(
      `[android] Google Play API: track=${androidTrack}, status=${releaseStatus}, locales=${playNotes.map((n) => n.language).join(",")}`
    );
    try {
      const res = await publishPlayRelease({
        keyPath,
        packageName: local.androidPackage,
        aabPath: artifact.path,
        track: androidTrack,
        releaseStatus,
        releaseNotes: playNotes,
        releaseName: `${plan.versionName} (${plan.android.value})`,
        onProgress: (fraction, note) => {
          ui.progress(stepId, Math.min(0.99, fraction), note.replace(/^android:\s*/i, ""));
          logger.write(`[android] ${note}`);
        },
      });
      results.android = {
        id: null,
        status: res.status === "draft" ? "draft" : "in_review",
        track: res.track,
        locales: res.languages,
      };
      state.submissions.android = results.android;
      ui.succeed(
        stepId,
        res.status === "draft"
          ? `rascunho (track ${res.track})`
          : `enviado para revisão (track ${res.track})`
      );
    } catch (error) {
      const err = new ReleaseError(`A submissão android falhou: ${error.message}`, {
        hint: error.hint ?? hintForEasFailure("android", error.message),
      });
      if (!signal?.aborted) ui.fail(stepId, err.message);
      throw err;
    }
  };

  const runIos = async () => {
    const stepId = "submit-ios";
    const artifact = artifacts.ios;
    if (!artifact?.path) {
      ui.skip(stepId, "sem artefacto");
      throw new ReleaseError("Não há artefacto ios para submeter.");
    }
    ui.begin(stepId, "a iniciar envio para a App Store…");
    const hasAscApi = Boolean(preflight.ascCredentials && preflight.submitProfile?.ios?.ascAppId);
    const useDirectAltool = process.platform === "darwin" && Boolean(preflight.ascCredentials);
    let submissionId = null;

    try {
      if (useDirectAltool) {
        logger.write(`[ios] Upload direto via xcrun altool (sem fila EAS Submit)`);
        const uploadRes = await uploadIosBinary({
          ipaPath: artifact.path,
          credentials: preflight.ascCredentials,
          cwd: ROOT,
          signal,
          onLog: (line) => logger.write(`[ios-altool] ${line}`),
          onProgress: (fraction, note) => {
            ui.progress(stepId, Math.min(0.55, fraction), note);
          },
        });
        submissionId = uploadRes.deliveryId ?? null;
      } else {
        const easWeight = hasAscApi ? 0.55 : 0.98;
        let output = "";
        logger.write(`[ios] Fallback: upload via eas submit --platform ios`);
        try {
          await runEas({
            cwd: ROOT,
            args: [
              "submit",
              "--platform",
              "ios",
              "--profile",
              submitProfile,
              "--path",
              artifact.path,
              "--non-interactive",
              "--wait",
            ],
            signal,
            timeoutMs: 15 * 60_000,
            onLog: (line) => logger.write(`[ios] ${line}`),
            onLine: (line) => {
              output += `${line}\n`;
              const percent = percentFromLine(line);
              if (percent !== null) {
                ui.progress(stepId, Math.min(easWeight, percent * easWeight));
              } else if (/Uploading|Sending|Enviando/i.test(line)) {
                ui.progress(stepId, 0.25, "a enviar .ipa via EAS Submit…");
              } else if (/Uploaded|Submitted|Submetido|Waiting/i.test(line)) {
                ui.progress(stepId, 0.45, brief(line));
              }
            },
          });
        } catch (error) {
          throw new ReleaseError("A submissão ios falhou.", {
            hint: hintForEasFailure("ios", (error.tail ?? []).join("\n")),
            tail: error.tail,
          });
        }
        submissionId = /submissions\/([0-9a-f-]{36})/i.exec(output)?.[1] ?? null;
      }

      if (hasAscApi) {
        try {
          const ascRes = await submitAppStoreRelease({
            credentials: preflight.ascCredentials,
            ascAppId: preflight.submitProfile.ios.ascAppId,
            versionName: plan.versionName,
            buildNumber: plan.ios.value,
            notesMap: preflight.releaseNotes?.locales ?? {},
            defaultLocale: preflight.releaseNotes?.defaultLocale,
            draft: options.draft,
            signal,
            onProgress: (fraction, note) => {
              ui.progress(stepId, Math.min(0.99, fraction), note.replace(/^ios:\s*/i, ""));
              logger.write(`[ios-asc] ${note}`);
            },
          });
          results.ios = {
            id: submissionId,
            status: ascRes.status,
            locales: ascRes.locales,
            reviewSubmissionId: ascRes.reviewSubmissionId ?? null,
            url: ascRes.url,
          };
        } catch (error) {
          throw new ReleaseError(
            `O .ipa iOS foi enviado, mas a finalização no App Store Connect falhou: ${error.message}`,
            { hint: error.hint }
          );
        }
      } else {
        results.ios = {
          id: submissionId,
          status: "uploaded",
        };
      }

      state.submissions.ios = results.ios;
      ui.succeed(
        stepId,
        results.ios.status === "draft"
          ? "rascunho (Preparar para envio)"
          : results.ios.status === "in_review"
            ? "enviado para revisão da Apple"
            : "binário enviado ao App Store Connect"
      );
    } catch (error) {
      const err =
        error instanceof ReleaseError
          ? error
          : new ReleaseError(`A submissão ios falhou: ${error.message}`, {
              hint: error.hint ?? hintForEasFailure("ios", error.message),
              tail: error.tail,
            });
      if (!signal?.aborted) ui.fail(stepId, err.message);
      throw err;
    }
  };

  const runOne = (platform) => (platform === "android" ? runAndroid() : runIos());

  try {
    const settled = await Promise.allSettled(platforms.map((platform) => runOne(platform)));
    const failures = settled
      .map((item, idx) => ({ item, platform: platforms[idx] }))
      .filter(({ item }) => item.status === "rejected");
    if (failures.length === 1) {
      const err = failures[0].item.reason;
      err.stepId = `submit-${failures[0].platform}`;
      throw err;
    }
    if (failures.length > 1) {
      const err = new ReleaseError(
        failures.map(({ item }) => item.reason.message).join(" | "),
        {
          hint: failures.map(({ item }) => item.reason.hint).filter(Boolean).join("\n  → ") || undefined,
          tail: failures.flatMap(({ item }) => item.reason.tail ?? []).slice(-12),
        }
      );
      err.stepId = `submit-${failures[0].platform}`;
      throw err;
    }
  } finally {
    logger.close();
  }
  return results;
}

async function commitAndPushRelease({ commitMessage, push, primaryLog, ui, versionFiles = [] }) {
  const existingFiles = versionFiles.filter((filePath) => filePath && existsSync(filePath));
  const addArgs =
    existingFiles.length > 0
      ? ["add", "--", ...existingFiles.map((filePath) => rel(filePath))]
      : ["add", "-A"];
  const add = await runCapture({
    command: "git",
    args: addArgs,
    cwd: ROOT,
    timeoutMs: 30_000,
    allowFailure: true,
  });
  if (add.code !== 0) {
    primaryLog.write(`GIT ADD FAILED: ${add.stderr || add.stdout}`);
    console.log(`  ${ui.palette.yellow("!")} Git add falhou: ${(add.stderr || add.stdout).trim()}`);
    return;
  }

  const diff = await runCapture({
    command: "git",
    args: ["diff", "--cached", "--quiet"],
    cwd: ROOT,
    timeoutMs: 30_000,
    allowFailure: true,
  });
  if (diff.code === 0) {
    console.log(`  ${ui.palette.dim("•")} Git: sem alterações para commitar.\n`);
    return;
  }

  const commit = await runCapture({
    command: "git",
    args: ["commit", "-m", commitMessage],
    cwd: ROOT,
    timeoutMs: 30_000,
    allowFailure: true,
  });
  if (commit.code !== 0) {
    primaryLog.write(`GIT COMMIT FAILED: ${commit.stderr || commit.stdout}`);
    console.log(`  ${ui.palette.yellow("!")} Git commit falhou: ${(commit.stderr || commit.stdout).trim()}\n`);
    return;
  }
  primaryLog.write(`GIT COMMIT OK: ${commitMessage}`);
  console.log(`  ${ui.palette.green("✔")} Git commit: ${commitMessage}`);

  if (push) {
    let pushResult = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      pushResult = await runCapture({
        command: "git",
        args: ["push"],
        cwd: ROOT,
        timeoutMs: 60_000,
        allowFailure: true,
      });
      if (pushResult.code === 0) break;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }
    if (pushResult.code !== 0) {
      primaryLog.write(`GIT PUSH FAILED: ${pushResult.stderr || pushResult.stdout}`);
      console.log(`  ${ui.palette.yellow("!")} Git push falhou: ${(pushResult.stderr || pushResult.stdout).trim()}`);
      console.log(`    Corre manualmente: git push\n`);
      return;
    }
    primaryLog.write("GIT PUSH OK");
    console.log(`  ${ui.palette.green("✔")} Git push concluído.\n`);
  } else {
    console.log("");
  }
}

async function main() {
  let rawAppName = "App";
  try {
    rawAppName = readJson(join(ROOT, "app.json"), "app.json")?.expo?.name ?? "App";
  } catch {
    rawAppName = "App";
  }

  let options;
  try {
    options = parseArgs();
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`\n✖ ${error.message}\n`);
      console.error(helpText({ appName: rawAppName }));
      process.exit(2);
    }
    throw error;
  }

  if (options.help) {
    console.log(helpText({ appName: rawAppName }));
    return;
  }

  if (options.cleanOnly) {
    const buildsDir = join(ROOT, "artifacts", "builds");
    const { removed, bytes } = cleanStaleArtifacts({ buildsDir });
    const { removed: removedLogs } = pruneOldLogs({ logsDir: LOGS_DIR, keep: 5 });
    console.log(
      `\n  ✔ Limpeza concluída: ${removed.length} artefacto(s) apagados (${formatBytes(bytes)} libertados)` +
        `${removedLogs.length > 0 ? ` · ${removedLogs.length} pasta(s) de logs antigas removidas` : ""}.\n`
    );
    return;
  }

  if (
    options.skipBuild &&
    (options.versionName ||
      options.versionCode ||
      options.buildNumber ||
      options.runtimeVersion)
  ) {
    console.error(
      "\n✖ --skip-build reutiliza as versões da execução anterior; não combines com --version-name/--version-code/--build-number/--runtime-version.\n"
    );
    process.exit(2);
  }

  const platforms = platformsFor(options.platform);
  let config;
  let files;
  let easConfig;
  let profile;
  const easPath = join(ROOT, "eas.json");
  try {
    config = resolveAppConfig(ROOT);
    files = detectProjectFiles(ROOT);
    easConfig = readEasConfig(easPath);
    profile = getBuildProfile(easConfig, options.profile);
  } catch (error) {
    console.error(`\n✖ ${error.message}`);
    if (error.hint) console.error(`\n  → ${error.hint}`);
    console.error("");
    process.exit(2);
  }
  const appName = config.expo?.name ?? "App";
  const currentVersion = config.expo?.version ?? "";
  const slug = config.expo?.slug ?? "app";
  /** Fallback to "production" when no submit profile is provided, so no submit lookup runs undefined. */
  const submitProfileName = options.submitProfile ?? options.profile ?? "production";
  const androidExt = expectedAndroidExtension(profile);

  const willCleanOnSuccess = options.cleanArtifacts && (options.submit || options.upload);

  const stepPlan = options.dryRun
    ? [
        { id: "preflight", label: "Validar ambiente", weight: 4 },
        { id: "versions", label: "Calcular versões", weight: 4 },
      ]
    : [
        { id: "preflight", label: "Validar ambiente", weight: 3 },
        { id: "versions", label: "Calcular versões", weight: 2 },
        { id: "apply", label: "Atualizar versões", weight: 2 },
        ...(platforms.includes("android")
          ? [{ id: "android", label: `Build Android (.${androidExt})`, weight: 28 }]
          : []),
        ...(platforms.includes("ios")
          ? [{ id: "ios", label: "Build iOS (.ipa)", weight: 32 }]
          : []),
        ...(options.upload
          ? [{ id: "upload", label: "Upload ao Expo", weight: 5 }]
          : []),
        ...(options.ota ? [{ id: "ota", label: "Publicar OTA", weight: 5 }] : []),
        ...(options.submit && platforms.includes("android")
          ? [{ id: "submit-android", label: "Submeter Google Play", weight: 10 }]
          : []),
        ...(options.submit && platforms.includes("ios")
          ? [{ id: "submit-ios", label: "Submeter App Store", weight: 12 }]
          : []),
        ...(willCleanOnSuccess
          ? [{ id: "clean", label: "Limpeza final", weight: 1 }]
          : []),
      ];

  const subtitle = options.dryRun ? `simulação · ${options.profile}` : options.profile;
  const ui = new ProgressUI({
    steps: stepPlan,
    title: `${appName} · Release ${options.versionName ?? currentVersion}`,
    subtitle,
    verbose: options.verbose,
    color: options.color,
  });
  ui.start();

  const state = newState(options, platforms);
  state.logDir = options.dryRun
    ? mkdtempSync(join(tmpdir(), `${slug}-release-`))
    : join(LOGS_DIR, makeRunId());
  mkdirSync(state.logDir, { recursive: true });

  const controller = new AbortController();
  let interrupted = false;
  let confirmActive = false;
  const stopCaffeinate = options.dryRun ? () => {} : startCaffeinate();

  const emergencyShutdown = () => {
    controller.abort();
    stopCaffeinate();
    try {
      exitLocalVersionMode({ easPath, stateDir: STATE_DIR });
      sanitizeNativeUpdatesTemplates(files);
    } catch {
      /** Ignore synchronous restore errors during emergency exit. */
    }
    ui.restoreTerminal?.();
    process.exit(130);
  };

  const onSignal = () => {
    if (confirmActive || interrupted) {
      emergencyShutdown();
      return;
    }
    interrupted = true;
    ui.print(ui.palette.yellow("\nA cancelar… (Ctrl+C outra vez força a saída imediata)"));
    controller.abort();
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  let currentStep = "preflight";
  let buildsCompleted = Boolean(options.skipBuild);
  const completedPlatforms = new Set(options.skipBuild ? platforms : []);
  const primaryLog = createStepLogger(state.logDir, "release");

  try {
    if (!options.dryRun) {
      recoverEasJson({ easPath, stateDir: STATE_DIR, log: (line) => primaryLog.write(line) });
    } else if (existsSync(join(STATE_DIR, "tmp", "eas-json-patch.json"))) {
      ui.print(
        "Aviso: existe um eas.json temporário de uma execução anterior. Corre `npm run release` (sem --dry-run) para o restaurar."
      );
    }

    /** Step 1: Preflight checks. */
    ui.begin("preflight");
    const preflight = await runPreflight({
      options,
      platforms,
      config,
      easConfig,
      files,
      ui,
      state,
      log: (line) => primaryLog.write(line),
    });
    const okChecks = preflight.checks.filter((check) => check.ok).length;
    ui.succeed(
      "preflight",
      `${okChecks}/${preflight.checks.length} verificações ok${preflight.warnings.length ? ` · ${preflight.warnings.length} aviso(s)` : ""}`
    );
    for (const warning of preflight.warnings) {
      primaryLog.write(`WARN ${warning}`);
    }

    /** Step 2: Version resolution across local files, EAS, and Google Play. */
    currentStep = "versions";
    ui.begin("versions");
    const local = readLocalVersions(files);
    let eas = null;
    let play = null;
    let plan;

    if (options.skipBuild) {
      const previous = loadState();
      if (!previous?.versions) {
        throw new ReleaseError(
          "Não encontrei versões de uma execução anterior para reutilizar com --skip-build.",
          { hint: "Corre o release completo primeiro, sem --skip-build." }
        );
      }
      plan = previous.versions;
      state.versions = plan;
      state.artifacts = previous.artifacts ?? {};
      ui.progress("versions", 0.3, `a reutilizar Android ${plan.android.value} · iOS ${plan.ios.value}`);

      /** Confirm reused versions remain unused remotely before publishing or submitting. */
      if (options.ota || options.submit) {
        const remote = await readEasVersions({ cwd: ROOT });
        state.sources.eas = remote;
        ui.progress(
          "versions",
          0.5,
          `EAS: Android ${remote.versionCode ?? "-"} · iOS ${remote.buildNumber ?? "-"}`
        );
        let playState = null;
        if (options.playCheck) {
          const keyPath = join(
            ROOT,
            getSubmitProfile(easConfig, submitProfileName)?.android?.serviceAccountKeyPath ??
              "./pc-api-key.json"
          );
          if (existsSync(keyPath)) {
            playState = await readPlayState({ keyPath, packageName: local.androidPackage });
            state.sources.play = playState;
          }
        }
        const taken = [];
        const androidAlreadySynced = Boolean(previous.remoteSynced?.android);
        const iosAlreadySynced = Boolean(previous.remoteSynced?.ios);
        if (
          remote.versionCode !== null &&
          (androidAlreadySynced
            ? remote.versionCode > plan.android.value
            : remote.versionCode >= plan.android.value)
        ) {
          taken.push(`EAS remoto já tem o versionCode ${remote.versionCode}`);
        }
        if (
          remote.buildNumber !== null &&
          (iosAlreadySynced
            ? remote.buildNumber > plan.ios.value
            : remote.buildNumber >= plan.ios.value)
        ) {
          taken.push(`EAS remoto já tem o buildNumber ${remote.buildNumber}`);
        }
        if (playState && playState.maxVersionCode >= plan.android.value) {
          taken.push(`a Google Play já tem o versionCode ${playState.maxVersionCode}`);
        }
        if (taken.length > 0 && !options.force) {
          throw new ReleaseError(
            `As versões da execução anterior já não estão livres:\n${taken
              .map((item) => `  · ${item}`)
              .join("\n")}`,
            { hint: "Corre sem --skip-build para gerar versões novas (ou usa --force se souberes o que estás a fazer)." }
          );
        }
      }

      for (const platform of platforms) {
        const artifact = state.artifacts[platform];
        const absolute = artifact?.path ? join(ROOT, artifact.path) : null;
        if (artifact?.deleted) {
          throw new ReleaseError(
            `O artefacto ${platform} foi apagado no fim do último release (ficou no Expo, mas o ficheiro local já não existe).`,
            { hint: "Corre sem --skip-build para gerar um novo binário." }
          );
        }
        if (!absolute || !existsSync(absolute)) {
          throw new ReleaseError(
            `O artefacto ${platform} da execução anterior já não existe.`,
            { hint: "Corre sem --skip-build para gerar de novo." }
          );
        }
        await verifyArtifact({
          path: absolute,
          platform,
          requireStoreBundle: options.submit,
        });
      }
    } else {
      const keyPath = join(
        ROOT,
        getSubmitProfile(easConfig, submitProfileName)?.android?.serviceAccountKeyPath ??
          "./pc-api-key.json"
      );
      const canQueryPlay = options.playCheck && existsSync(keyPath);

      ui.progress("versions", 0.25, "A consolidar versões (EAS + Play)…");
      const [easResult, playResult] = await Promise.all([
        preflight.prefetchedEas ??
          readEasVersions({ cwd: ROOT }).then(
            (value) => ({ ok: true, value }),
            (error) => ({ ok: false, error })
          ),
        canQueryPlay
          ? preflight.prefetchedPlay ??
            readPlayState({ keyPath, packageName: local.androidPackage }).then(
              (value) => ({ ok: true, value }),
              (error) => ({ ok: false, error })
            )
          : Promise.resolve(null),
      ]);

      if (easResult.ok) {
        eas = easResult.value;
        state.sources.eas = eas;
        ui.progress("versions", 0.45, `EAS: Android ${eas.versionCode ?? "-"} · iOS ${eas.buildNumber ?? "-"}`);
      } else if (options.dryRun && easResult.error instanceof EasError) {
        state.warnings.push(easResult.error.message);
        ui.note("versions", "EAS indisponível no modo simulação");
      } else {
        throw easResult.error;
      }

      if (options.playCheck) {
        if (!existsSync(keyPath)) {
          if (options.requirePlayCheck) {
            throw new ReleaseError(`Chave da Play Store não encontrada: ${rel(keyPath)}`, {
              hint: "Confirma submit.<perfil>.android.serviceAccountKeyPath em eas.json.",
            });
          }
          state.warnings.push(`Google Play não verificada (sem ${rel(keyPath)}).`);
          ui.note("versions", "Play Store não verificada (sem chave)");
        } else if (playResult?.ok) {
          play = playResult.value;
          state.sources.play = play;
          ui.progress("versions", 0.7, `Play: máximo ${play.maxVersionCode}`);
        } else if (playResult && !playResult.ok) {
          const error = playResult.error;
          if (error instanceof PlayError) {
            if (options.dryRun) {
              state.warnings.push(error.message);
              ui.note("versions", "Play Store indisponível no modo simulação");
            } else if (!platforms.includes("android")) {
              state.warnings.push(`Google Play não verificada: ${error.message}`);
              ui.note("versions", "Play Store indisponível (plataforma iOS)");
            } else {
              throw new ReleaseError(`Não consegui verificar a Play Store: ${error.message}`, {
                hint: error.hint ?? "Usa --no-play-check se quiseres avançar sem esta verificação.",
              });
            }
          } else {
            throw error;
          }
        }
      } else {
        ui.note("versions", "Google Play não verificada (--no-play-check)");
      }

      plan = planVersions({
        local,
        eas,
        play,
        versionName: options.versionName,
        versionCode: options.versionCode,
        buildNumber: options.buildNumber,
        bump: options.bump,
        force: options.force,
        requireStoreCompliance: Boolean(options.submit || options.requestedSubmit),
      });
      state.versions = plan;
      ui.progress(
        "versions",
        0.9,
        `${plan.versionName} · Android ${plan.android.value} · iOS ${plan.ios.value}`
      );
    }

    plan.runtimeVersion =
      plan.runtimeVersion ?? options.runtimeVersion ?? plan.versionName;
    if (currentVersion && plan.versionName && plan.versionName !== currentVersion) {
      ui.setTitle(`${appName} · Release ${currentVersion} → ${plan.versionName}`, subtitle);
    } else if (plan.versionName) {
      ui.setTitle(`${appName} · Release ${plan.versionName}`, subtitle);
    }
    if (!options.dryRun) saveState(state);

    const plannedArtifacts = options.skipBuild
      ? Object.fromEntries(
          Object.entries(state.artifacts).map(([platform, artifact]) => [
            platform,
            { ...artifact, path: join(ROOT, artifact.path) },
          ])
        )
      : {
          ...(platforms.includes("android")
            ? {
                android: artifactPath(ROOT, "android", plan, slug).replace(
                  /\.aab$/,
                  `.${expectedAndroidExtension(profile)}`
                ),
              }
            : {}),
          ...(platforms.includes("ios")
            ? { ios: artifactPath(ROOT, "ios", plan, slug) }
            : {}),
        };

    const planText = planLines({
      options,
      platforms,
      plan,
      profile,
      submitProfileName,
      releaseNotes: preflight.releaseNotes,
      artifacts: plannedArtifacts,
      easUser: preflight.easUser,
      play: play ? describePlayState(play) : null,
    }).join("\n");
    ui.print(planText);

    if (
      local.versionName &&
      plan.versionName !== local.versionName &&
      plan.runtimeVersion === local.runtimeVersion
    ) {
      const warning =
        `A versão mudou para ${plan.versionName} mas o runtimeVersion continua ${plan.runtimeVersion}. ` +
        "A OTA será publicada para binários com esse runtimeVersion; usa --runtime-version se houve mudanças nativas.";
      state.warnings.push(warning);
      ui.print(`  ${ui.palette.yellow("!")} ${warning}`);
    }

    ui.succeed("versions", `${plan.versionName} · Android ${plan.android.value} · iOS ${plan.ios.value}`);
    primaryLog.write(`PLAN ${JSON.stringify({ versions: plan, eas, play })}`);
    if (play) primaryLog.write(`PLAY ${describePlayState(play)}`);

    if (options.dryRun) {
      ui.stop();
      const notes = [];
      if (!eas) {
        notes.push(
          "  ! EAS remoto indisponível (eas login / EXPO_TOKEN): o plano usou apenas as fontes locais e a Play Store."
        );
      }
      for (const warning of state.warnings) notes.push(`  ! ${warning}`);
      console.log(
        [
          "",
          "  Simulação concluída. Nenhum ficheiro foi alterado e nada foi publicado.",
          ...notes,
          `  Para executar: npm run release${options.platform !== "all" ? ` -- -p ${options.platform}` : ""}`,
          "",
        ].join("\n")
      );
      return;
    }

    /** Step 3: Interactive confirmation. */
    const shouldRun = options.yes
      ? true
      : process.stdin.isTTY
        ? await (async () => {
            ui.pause();
            confirmActive = true;
            const action = options.skipBuild
              ? `reutilizar os artefactos de ${platforms.join(" + ")}`
              : `construir ${platforms.join(" + ")}`;
            const answer = await askYesNo(
              `\n  Vou ${action} com versionCode ${plan.android.value} / buildNumber ${plan.ios.value}` +
                `${options.upload ? ", enviar os binários para o Expo" : ""}` +
                `${options.ota ? `, publicar OTA no canal ${profile.channel ?? "production"}` : ""}` +
                `${options.submit ? " e submeter às lojas" : ""}` +
                `${
                  willCleanOnSuccess
                    ? " e apagar os .aab/.ipa locais no fim"
                    : ""
                }. Continuar? [S/n] `
            );
            confirmActive = false;
            ui.resume();
            return answer;
          })()
        : false;

    if (!shouldRun) {
      if (!process.stdin.isTTY && !options.yes) {
        throw new ReleaseError("Sem terminal interativo para confirmar.", {
          hint: "Corre com --yes para automação.",
        });
      }
      throw new ReleaseError("Cancelado pelo utilizador.");
    }

    /** Step 4: Write resolved versions to project files. */
    if (options.skipBuild) {
      ui.skip("apply", "versões já aplicadas na execução anterior");
    } else {
      currentStep = "apply";
      ui.begin("apply");
      const changes = applyVersions(ROOT, files, plan, {
        runtimeVersion: plan.runtimeVersion,
      });
      state.versions = plan;
      saveState(state);
      ui.succeed("apply", `${changes.length} ficheiro(s) atualizados`);
      if (changes.length > 0) {
        for (const change of changes) {
          primaryLog.write(`CHANGE ${change.file}: ${change.from} -> ${change.to}`);
        }
        ui.print(changes.map((c) => `  ${ui.palette.dim("•")} ${c.file}: ${c.to}`).join("\n"));
      }
    }

    /** Step 5: Run local Android and/or iOS builds. */
    const artifacts = Object.fromEntries(
      Object.entries(state.artifacts).map(([platform, artifact]) => [
        platform,
        { ...artifact, path: join(ROOT, artifact.path) },
      ])
    );
    if (!options.skipBuild && options.cleanArtifacts) {
      const stale = cleanStaleArtifacts({ buildsDir: join(ROOT, "artifacts", "builds") });
      if (stale.removed.length > 0) {
        const msg = `Limpeza pré-build: ${stale.removed.length} artefacto(s) antigo(s) apagados (${formatBytes(stale.bytes)} libertados).`;
        primaryLog.write(msg);
      }
    }
    if (!options.skipBuild) {
      enterLocalVersionMode({
        easPath,
        profile: options.profile,
        stateDir: STATE_DIR,
        log: (line) => primaryLog.write(line),
      });
    }

    const npmCacheDir = preflight.npmCache?.path ?? null;

    const runAndroidBuild = async (parallel) => {
      if (options.skipBuild) {
        ui.skip("android", "artefacto reutilizado");
        return;
      }
      ui.begin("android");
      try {
        const artifact = await buildAndroid({
          options,
          plan,
          profile,
          slug,
          ui,
          signal: controller.signal,
          logDir: state.logDir,
          parallel,
          npmCacheDir,
        });
        state.artifacts.android = {
          path: rel(artifact.path),
          size: artifact.size,
          kind: artifact.kind,
        };
        artifacts.android = artifact;
        completedPlatforms.add("android");
        saveState(state);
        ui.succeed("android", describeArtifact(ROOT, artifact));
      } catch (err) {
        if (!interrupted) ui.fail("android", err.message);
        throw err;
      }
    };

    const runIosBuild = async (parallel) => {
      if (options.skipBuild) {
        ui.skip("ios", "artefacto reutilizado");
        return;
      }
      ui.begin("ios");
      try {
        const artifact = await buildIos({
          options,
          plan,
          slug,
          ui,
          signal: controller.signal,
          logDir: state.logDir,
          parallel,
          npmCacheDir,
        });
        state.artifacts.ios = {
          path: rel(artifact.path),
          size: artifact.size,
          kind: artifact.kind,
        };
        artifacts.ios = artifact;
        completedPlatforms.add("ios");
        saveState(state);
        ui.succeed("ios", describeArtifact(ROOT, artifact));
      } catch (err) {
        if (!interrupted) ui.fail("ios", err.message);
        throw err;
      }
    };

    const useParallelBuilds = resolveParallelBuilds(options, platforms);
    try {
      if (useParallelBuilds) {
        currentStep = "android";
        const settled = await Promise.allSettled([
          runAndroidBuild(true),
          runIosBuild(true),
        ]);
        const failures = settled
          .map((item, idx) => ({ item, platform: idx === 0 ? "android" : "ios" }))
          .filter(({ item }) => item.status === "rejected");
        if (failures.length > 0) {
          currentStep = failures[0].platform;
          if (failures.length === 1) throw failures[0].item.reason;
          throw new ReleaseError(
            failures.map(({ item }) => item.reason.message).join(" | "),
            {
              hint:
                failures
                  .map(({ item }) => item.reason.hint)
                  .filter(Boolean)
                  .join("\n  → ") || undefined,
              tail: failures.flatMap(({ item }) => item.reason.tail ?? []).slice(-12),
            }
          );
        }
      } else {
        if (platforms.includes("android")) {
          currentStep = "android";
          await runAndroidBuild(false);
        }
        if (platforms.includes("ios")) {
          currentStep = "ios";
          await runIosBuild(false);
        }
      }
    } finally {
      exitLocalVersionMode({
        easPath,
        stateDir: STATE_DIR,
        log: (line) => primaryLog.write(line),
      });
      const sanitized = sanitizeNativeUpdatesTemplates(files);
      for (const filePath of sanitized) {
        primaryLog.write(`SANITIZED ${rel(filePath)} (placeholders expo-updates restaurados)`);
      }
    }
    buildsCompleted = true;

    const syncRemoteVersionsIfNeeded = async () => {
      if (!options.remoteSync || !state.versions) return;
      const runtimeVersion = plan.runtimeVersion ?? config.expo?.runtimeVersion;
      if (platforms.includes("android") && !state.remoteSynced.android) {
        const sync = await syncRemoteVersion({
          platform: "ANDROID",
          buildVersion: plan.android.value,
          storeVersion: plan.versionName,
          runtimeVersion,
          applicationIdentifier: local.androidPackage,
          projectId: config.expo?.extra?.eas?.projectId,
        });
        primaryLog.write(`EAS SYNC android ${JSON.stringify(sync)}`);
        if (sync.ok) {
          state.remoteSynced.android = true;
          ui.print(`  ${ui.palette.dim("•")} EAS remoto atualizado: Android ${plan.android.value}`);
        } else {
          state.warnings.push(
            `EAS remoto (Android) não sincronizado (${sync.reason}). Para alinhar: eas build:version:set -p android e define ${plan.android.value}.`
          );
        }
      }
      if (platforms.includes("ios") && !state.remoteSynced.ios) {
        const sync = await syncRemoteVersion({
          platform: "IOS",
          buildVersion: plan.ios.value,
          storeVersion: plan.versionName,
          runtimeVersion,
          applicationIdentifier: local.iosBundleId,
          projectId: config.expo?.extra?.eas?.projectId,
        });
        primaryLog.write(`EAS SYNC ios ${JSON.stringify(sync)}`);
        if (sync.ok) {
          state.remoteSynced.ios = true;
          ui.print(`  ${ui.palette.dim("•")} EAS remoto atualizado: iOS ${plan.ios.value}`);
        } else {
          state.warnings.push(
            `EAS remoto (iOS) não sincronizado (${sync.reason}). Para alinhar: eas build:version:set -p ios e define ${plan.ios.value}.`
          );
        }
      }
      saveState(state);
    };

    /** If submission is disabled, sync remote EAS versions right after builds finish. */
    if (!options.submit && !options.skipBuild) {
      await syncRemoteVersionsIfNeeded();
    }

    /** Step 7: Upload local builds to Expo. */
    if (options.upload) {
      currentStep = "upload";
      const uploadable = platforms.filter((platform) => artifacts[platform]);
      if (uploadable.length === 0) {
        ui.skip("upload", "sem artefactos para enviar");
      } else {
        ui.begin("upload");
        const uploads = await uploadBuilds({
          ui,
          state,
          signal: controller.signal,
          logDir: state.logDir,
          artifacts,
          platforms: uploadable,
        });
        saveState(state);
        ui.succeed(
          "upload",
          Object.entries(uploads)
            .map(([platform, result]) => `${platform}${result.url ? " (link gerado)" : ""}`)
            .join(" · ")
        );
      }
    }

    /** Step 8: Optional EAS OTA update publication. */
    if (options.ota) {
      currentStep = "ota";
      ui.begin("ota");
      const ota = await publishOta({
        options,
        plan,
        profile,
        ui,
        state,
        signal: controller.signal,
        logDir: state.logDir,
      });
      saveState(state);
      ui.succeed(
        "ota",
        ota?.groupId ? `grupo ${ota.groupId}` : "publicado no Expo"
      );
    }

    /** Step 9: Submit builds to app stores in parallel (Play Store + App Store). */
    if (options.submit) {
      const submittable = platforms.filter((platform) => artifacts[platform]);
      for (const platform of platforms) {
        if (!artifacts[platform]) {
          ui.skip(`submit-${platform}`, "sem artefacto para submeter");
        }
      }
      if (submittable.length > 0) {
        currentStep = `submit-${submittable[0]}`;
        await submitStores({
          options,
          plan,
          local,
          preflight,
          ui,
          state,
          signal: controller.signal,
          logDir: state.logDir,
          artifacts,
          platforms: submittable,
          androidTrack: resolveAndroidTrack(preflight.submitProfile),
        });
        saveState(state);
        /** Sync remote EAS versions only after store submission succeeds so failed runs never burn version codes. */
        await syncRemoteVersionsIfNeeded();
      }
    }

    /** Step 10: Clean up local build artifacts and old logs after submission/upload succeeds. */
    if (willCleanOnSuccess) {
      currentStep = "clean";
      ui.begin("clean");
      const { removed, bytes } = removeLocalArtifacts({
        artifacts,
        buildsDir: join(ROOT, "artifacts", "builds"),
      });
      const { removed: removedLogs } = pruneOldLogs({
        logsDir: LOGS_DIR,
        keep: 5,
        preserveDir: state.logDir,
      });
      for (const [platform, artifact] of Object.entries(artifacts)) {
        if (artifact?.path && !existsSync(artifact.path)) {
          state.artifacts[platform] = { ...state.artifacts[platform], deleted: true };
          artifacts[platform] = { ...artifact, deleted: true };
        }
      }
      state.cleaned = removed.map((item) => rel(item.path));
      saveState(state);
      const parts = [
        `${removed.length} ficheiro(s) apagados (${formatBytes(bytes)} libertados)`,
      ];
      if (removedLogs.length > 0) {
        parts.push(`${removedLogs.length} log(s) antigo(s) removidos`);
      }
      ui.succeed("clean", parts.join(" · "));
    }

    /** Step 11: Persist final state, print summary, and commit/push release changes. */
    state.status = "success";
    state.finishedAt = new Date().toISOString();
    saveState(state);
    ui.stop();
    printSummary({ platforms, plan, state, ui, artifacts, play });

    const commitMessage = `chore(release): bump version to ${plan.versionName} (android ${plan.android.value}, ios ${plan.ios.value})`;
    const versionFiles = [
      files.appJson,
      files.packageJson,
      files.gradle,
      files.infoPlist,
      files.pbxproj,
      files.stringsXml,
      files.expoPlist,
    ];
    if (options.commit && !options.dryRun) {
      await commitAndPushRelease({
        commitMessage,
        push: options.push,
        primaryLog,
        ui,
        versionFiles,
      });
    } else {
      console.log(`\n  Próximo passo: commit das versões`);
      console.log(`    git add ${versionFiles.filter((f) => f && existsSync(f)).map((f) => rel(f)).join(" ")}`);
      console.log(`    git commit -m "${commitMessage}"\n`);
    }
  } catch (error) {
    const cancelledByUser = /Cancelado pelo utilizador|Operação cancelada/.test(error.message);
    if (interrupted || cancelledByUser) {
      state.status = "cancelled";
    } else {
      state.status = "failed";
      state.error = error.message;
    }
    state.finishedAt = new Date().toISOString();
    let failureCleanupSummary = null;
    let preservedArtifactsHint = null;
    const preservePaths = [...completedPlatforms]
      .map((platform) => state.artifacts?.[platform]?.path)
      .filter(Boolean)
      .map((p) => join(ROOT, p));

    if (
      shouldCleanOnFailure({
        dryRun: options.dryRun,
        skipBuild: options.skipBuild,
        cleanArtifacts: options.cleanArtifacts,
        cleanOnFail: options.cleanOnFail,
        buildsCompleted,
      })
    ) {
      try {
        const buildsDir = join(ROOT, "artifacts", "builds");
        const { removed, bytes } = cleanStaleArtifacts({ buildsDir, preservePaths });
        for (const [platform, artifact] of Object.entries(state.artifacts ?? {})) {
          if (artifact?.path && !existsSync(join(ROOT, artifact.path))) {
            state.artifacts[platform] = { ...artifact, deleted: true };
          }
        }
        if (removed.length > 0) {
          state.cleaned = removed.map((item) => rel(item.path));
          failureCleanupSummary = `${removed.length} artefacto(s) incompleto(s) apagados (${formatBytes(bytes)} libertados)`;
          primaryLog.write(`FAIL CLEANUP: ${failureCleanupSummary}`);
        }
      } catch {
        /** Best-effort cleanup on failure. */
      }
    }
    if (
      !options.dryRun &&
      (buildsCompleted || preservePaths.length > 0) &&
      Object.values(state.artifacts ?? {}).some(
        (artifact) => artifact?.path && !artifact.deleted && existsSync(join(ROOT, artifact.path))
      )
    ) {
      preservedArtifactsHint = buildsCompleted
        ? "Os binários compilados foram preservados em artifacts/builds/. Para retomar sem recompilar: npm run release:resume"
        : `Artefacto(s) concluído(s) (${[...completedPlatforms].join(", ")}) preservados em artifacts/builds/.`;
      primaryLog.write(`ARTIFACTS PRESERVED: ${preservedArtifactsHint}`);
    }
    if (!options.dryRun) {
      try {
        pruneOldLogs({ logsDir: LOGS_DIR, keep: 5, preserveDir: state.logDir });
      } catch {
        /** Best-effort log pruning. */
      }
    }

    /** Preserve prior run state when failure occurs before versions or artifacts are recorded. */
    if (!options.dryRun && (state.versions || Object.keys(state.artifacts).length > 0)) {
      saveState(state);
    }

    const isCancel = /Cancelado pelo utilizador|Operação cancelada/.test(error.message);
    if (!isCancel) ui.fail(error.stepId ?? currentStep, error.message);
    ui.stop();

    if (!isCancel) {
      console.error(`\n✖ ${error.message}`);
      const tail = error.tail ?? [];
      if (tail.length > 0) {
        console.error(`\n  Últimas linhas do comando:\n${summarizeFailure(tail).replace(/^/gm, "  │ ")}`);
      }
      if (error.hint) console.error(`\n  → ${error.hint}`);
      if (preservedArtifactsHint) {
        console.error(`\n  ℹ ${preservedArtifactsHint}`);
      }
      if (failureCleanupSummary) {
        console.error(`\n  ✔ Limpeza após falha: ${failureCleanupSummary}`);
      }
      console.error(`\n  Logs: ${rel(state.logDir)}\n`);
      process.exitCode = 1;
    } else {
      console.error(`\n  Cancelado. O eas.json foi restaurado.`);
      if (failureCleanupSummary) {
        console.error(`  ✔ Limpeza após cancelamento: ${failureCleanupSummary}`);
      }
      console.error("");
      process.exitCode = 130;
    }
  } finally {
    stopCaffeinate();
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    /** Safety net to ensure `eas.json` is always restored. */
    try {
      exitLocalVersionMode({ easPath, stateDir: STATE_DIR, log: (line) => primaryLog.write(line) });
    } catch {
      /** Ignore cleanup errors during shutdown. */
    }
    primaryLog.close();
  }
}

function printSummary({ platforms, plan, state, ui, artifacts, play }) {
  const lines = [];
  const elapsed = state.startedAt ? Date.now() - Date.parse(state.startedAt) : 0;
  lines.push("");
  lines.push(ui.palette.bold("  Release concluído"));
  lines.push("");
  lines.push(`  Versão            ${plan.versionName}`);
  lines.push(`  Android           versionCode ${plan.android.value}`);
  lines.push(`  iOS               buildNumber ${plan.ios.value}`);
  for (const platform of platforms) {
    lines.push(
      `  ${pad(platform === "android" ? "Artefacto Android" : "Artefacto iOS", 17)} ${describeArtifact(ROOT, artifacts[platform])}`
    );
  }
  for (const [platform, result] of Object.entries(state.uploads ?? {})) {
    lines.push(
      `  ${pad(platform === "android" ? "Expo Android" : "Expo iOS", 17)} ${result.url ?? "enviado"}`
    );
  }
  if (state.ota) {
    lines.push(
      `  OTA               ${state.ota.groupId ? `grupo ${state.ota.groupId}` : "publicado"}${
        state.ota.branch ? ` · branch ${state.ota.branch}` : ""
      }`
    );
    if (state.ota.manifestPermalink) lines.push(`                    ${state.ota.manifestPermalink}`);
  }
  for (const [platform, result] of Object.entries(state.submissions ?? {})) {
    const localesInfo = result.locales?.length ? ` · novidades: ${result.locales.join(", ")}` : "";
    if (platform === "android") {
      const track = result.track ? ` · track ${result.track}` : "";
      const modeLabel = result.status === "draft" ? "rascunho (--draft)" : "submetido para revisão";
      lines.push(
        `  Play Store        ${modeLabel} (versionCode ${plan.android.value}${track}${localesInfo})${result.id ? ` · ${result.id}` : ""}`
      );
      if (result.status === "draft") {
        lines.push(
          `                    Abre a Play Console para atualizar screenshots/metadados e enviar para revisão.`
        );
      } else {
        lines.push(
          `                    Se a Publicação gerenciada estiver ativa, confirma em "Visão geral da publicação".`
        );
      }
    } else {
      const modeLabel =
        result.status === "draft"
          ? "rascunho (Preparar para envio · --draft)"
          : result.status === "in_review"
            ? "submetido para revisão da Apple"
            : "binário enviado ao App Store Connect";
      lines.push(
        `  App Store         ${modeLabel}${localesInfo}${result.id ? ` · ${result.id}` : ""}`
      );
      if (result.url) {
        lines.push(`                    ${result.url}`);
      }
    }
  }
  if (state.cleaned?.length) {
    lines.push(`  Limpeza local     ${state.cleaned.length} ficheiro(s) apagados (binários ficam no Expo)`);
  }
  if (play) lines.push(`  Play Store        ${describePlayState(play)}`);
  lines.push(`  Tempo total       ${formatDuration(elapsed)}`);
  if (state.warnings.length > 0) {
    lines.push("");
    lines.push("  Avisos:");
    for (const warning of state.warnings) lines.push(`    · ${warning}`);
  }
  lines.push("");
  console.log(lines.join("\n"));
}

main().catch((error) => {
  /** Handles uncaught errors thrown outside `main`'s try/catch block. */
  console.error(`\n✖ ${error?.stack ?? error}\n`);
  process.exitCode = 1;
});
