#!/usr/bin/env node
/**
 * Local `preview` build & USB install CLI (Android, iOS, or both).
 *
 * Works identically across Expo/RN apps sharing `scripts/release/*` without
 * mutating production versions or Git state:
 *   1. Self-healing preflight (npm cache EPERM, Provisioning Profiles EPERM,
 *      EAS session, runtimeVersion sync, USB devices, EAS UDID registration).
 *   2. SHA-256 fingerprint cache to skip unchanged builds in ~0.2s.
 *   3. Maximum-performance local EAS builds (ccache, prebuilt RNCore/Expo,
 *      offline npm, no expo-doctor, Android single-ABI + optional --fast-android,
 *      M5 16 GB RAM-aware parallel caps, macOS caffeinate).
 *   4. Deep pre-install audit (APK validity, IPA `preview` channel + non-expired
 *      Ad Hoc profiles containing the connected iPhone's UDID across all targets).
 *   5. Fault-tolerant USB installation (`adb install -r -d` with signature-conflict
 *      recovery; `xcrun devicectl device install app` with extracted `.app`) + launch.
 */

import { spawn } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statfsSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

import { parsePreviewArgs, previewHelpText, PreviewUsageError } from "./preview/args.mjs";
import {
  checkIosDeviceRegistered,
  DeviceError,
  getAndroidAbi,
  listAndroidDevices,
  listIosDevices,
  resolveAppleTeamId,
  selectAndroidDevice,
  selectIosDevice,
  waitForDevice,
} from "./preview/devices.mjs";
import {
  buildPerformanceEnv,
  checkProvisioningProfilesWritable,
  computeBuildFingerprint,
  detectJsOnlyChanges,
  resolvePreviewParallel,
  resolveWritableNpmCache,
} from "./preview/env.mjs";
import {
  installAndroidApk,
  InstallError,
  installIosApp,
  launchAndroidApp,
  launchIosApp,
} from "./preview/install.mjs";
import { ArtifactVerifyError, inspectPreviewIpa, verifyPreviewApk } from "./preview/verify.mjs";
import { androidTracker, iosTracker, pruneOldLogs } from "./release/builds.mjs";
import {
  currentEasUser,
  detectEasCli,
  enterLocalVersionMode,
  exitLocalVersionMode,
  getBuildProfile,
  readEasConfig,
  recoverEasJson,
  runEas,
} from "./release/eas.mjs";
import { runCapture, summarizeFailure } from "./release/proc.mjs";
import { formatBytes, formatDuration, ProgressUI } from "./release/ui.mjs";
import { detectProjectFiles, readJson } from "./release/versions.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STATE_DIR = join(ROOT, ".release");
const STATE_FILE = join(STATE_DIR, "last-preview.json");
const LOGS_DIR = join(STATE_DIR, "logs");
const ARTIFACTS_DIR = join(ROOT, "artifacts", "preview");

class PreviewError extends Error {
  constructor(message, { hint, tail } = {}) {
    super(message);
    this.name = "PreviewError";
    this.hint = hint;
    this.tail = tail;
  }
}

function rel(filePath) {
  return relative(ROOT, filePath);
}

function brief(value, width = 110) {
  const single = String(value ?? "").replace(/\s+/g, " ").trim();
  return single.length > width ? `${single.slice(0, width - 1)}…` : single;
}

function makeRunId() {
  const now = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `preview-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(
    now.getHours()
  )}${p(now.getMinutes())}${p(now.getSeconds())}`;
}

function loadPreviewState() {
  if (!existsSync(STATE_FILE)) return { artifacts: {} };
  try {
    const parsed = JSON.parse(readFileSync(STATE_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : { artifacts: {} };
  } catch {
    return { artifacts: {} };
  }
}

function savePreviewState(state) {
  mkdirSync(STATE_DIR, { recursive: true });
  state.updatedAt = new Date().toISOString();
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function createStepLogger(logDir, name) {
  mkdirSync(logDir, { recursive: true });
  const stream = createWriteStream(join(logDir, `${name}.log`), { flags: "a" });
  return {
    write(line) {
      stream.write(`${line}\n`);
    },
    close() {
      stream.end();
    },
  };
}

async function checkCommand(command, args) {
  const result = await runCapture({
    command,
    args,
    cwd: ROOT,
    timeoutMs: 20_000,
    allowFailure: true,
  });
  return result.code === 0;
}

async function askYesNo(question, defaultYes = true) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(question)).trim().toLowerCase();
    if (!answer) return defaultYes;
    return ["s", "sim", "y", "yes"].includes(answer);
  } finally {
    rl.close();
  }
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
        /** Ignore if caffeinate already exited. */
      }
    };
  } catch {
    return () => {};
  }
}

function checkRuntimeVersionSync(appConfig, files) {
  const expected = appConfig?.expo?.runtimeVersion;
  if (typeof expected !== "string" || !expected) {
    return { ok: false, detail: "expo.runtimeVersion ausente em app.json" };
  }
  const mismatches = [];
  if (files.stringsXml && existsSync(files.stringsXml)) {
    const match = readFileSync(files.stringsXml, "utf8").match(
      /<string name="expo_runtime_version">([^<]+)<\/string>/
    );
    if (match?.[1] && match[1] !== expected) {
      mismatches.push(`strings.xml=${match[1]}`);
    }
  }
  if (files.expoPlist && existsSync(files.expoPlist)) {
    const match = readFileSync(files.expoPlist, "utf8").match(
      /<key>EXUpdatesRuntimeVersion<\/key>\s*<string>([^<]+)<\/string>/
    );
    if (match?.[1] && match[1] !== expected) {
      mismatches.push(`Expo.plist=${match[1]}`);
    }
  }
  if (mismatches.length > 0) {
    return {
      ok: false,
      detail: `app.json=${expected}, mas ${mismatches.join(", ")}`,
    };
  }
  return { ok: true, detail: expected };
}

function previewArtifactPath(slug, platform, runtimeVersion, suffix = "") {
  const ext = platform === "android" ? "apk" : "ipa";
  const tag = suffix ? `-${suffix}` : "";
  return join(ARTIFACTS_DIR, `${slug}-preview-${runtimeVersion}${tag}.${ext}`);
}

function pruneStalePlatformArtifacts(platform, keepPath) {
  if (!existsSync(ARTIFACTS_DIR)) return;
  const ext = platform === "android" ? ".apk" : ".ipa";
  for (const entry of readdirSync(ARTIFACTS_DIR)) {
    if (!entry.toLowerCase().endsWith(ext)) continue;
    const full = join(ARTIFACTS_DIR, entry);
    if (full === keepPath) continue;
    try {
      unlinkSync(full);
    } catch {
      /** Ignore race conditions during cleanup. */
    }
  }
}

function hintForPreviewBuildFailure(platform, text) {
  const output = String(text ?? "");
  if (/EPERM.*_cacache/i.test(output)) {
    return "Erro de permissões na cache npm (`~/.npm`). Corre `sudo chown -R $(id -u):$(id -g) ~/.npm` ou tenta novamente (o script já redireciona NPM_CONFIG_CACHE).";
  }
  if (/EPERM.*Provisioning Profiles/i.test(output)) {
    return "Erro de permissões em `~/Library/MobileDevice/Provisioning Profiles`. Corre `chmod -R u+w ~/Library/MobileDevice/Provisioning\\ Profiles`.";
  }
  if (/credential|provisioning|certificate|device|ad\s?hoc/i.test(output)) {
    return platform === "ios"
      ? "Regista o iPhone com `eas device:create` e regenera os perfis Ad Hoc com `eas credentials -p ios`."
      : "Confirma as credenciais Android com `eas credentials -p android`.";
  }
  if (/ARCHIVE FAILED|swiftc|Exit status: 65/i.test(output)) {
    return "Erro no archive do Xcode. Consulta o log em `.release/logs/` e limpa DerivedData se necessário.";
  }
  return undefined;
}

async function resolveTargetPlatformsAndDevices({ options, files, appConfig, easConfig, ui, log }) {
  const requested = options.platform;
  const devices = { android: null, ios: null };
  const androidAbis = { android: null };

  if (requested === "auto") {
    if (!options.install) {
      throw new PreviewError(
        "Com `--no-install`, especifica a plataforma explícita: `-p android`, `-p ios` ou `-p all`."
      );
    }
    const [androidList, iosList] = await Promise.all([
      listAndroidDevices({ cwd: ROOT }).catch(() => []),
      listIosDevices({ cwd: ROOT }).catch(() => []),
    ]);

    const readyAndroid = androidList.filter((d) => d.ready);
    const readyIos = iosList.filter((d) => d.ready);
    const detected = [];

    if (readyAndroid.length > 0) {
      devices.android = selectAndroidDevice(androidList, { serial: options.androidDevice });
      detected.push("android");
    }
    if (readyIos.length > 0) {
      devices.ios = selectIosDevice(iosList, { selector: options.iosDevice });
      detected.push("ios");
    }

    if (detected.length === 0) {
      const unauthorizedAndroid = androidList.find((d) => d.state === "unauthorized");
      if (unauthorizedAndroid) {
        throw new DeviceError(
          `Android ${unauthorizedAndroid.serial} ligado mas não autorizado (unauthorized).`,
          { hint: "Aceita 'Permitir depuração USB' no telemóvel e volta a correr (ou usa --wait-device)." }
        );
      }
      const pairedIos = iosList[0];
      const hint = pairedIos
        ? `Liga o iPhone "${pairedIos.name}" (ou um Android) por USB e desbloqueia-o, ou força a plataforma com \`npm run preview:android\` / \`npm run preview:ios\`.`
        : "Liga um Android ou iPhone por USB e volta a tentar, ou usa `-p android --no-install` / `-p ios --no-install`.";
      throw new DeviceError("Nenhum dispositivo físico Android ou iOS pronto ligado por USB.", { hint });
    }

    if (devices.android) {
      androidAbis.android = await getAndroidAbi(devices.android.serial, { cwd: ROOT });
    }

    log(`Auto-deteção USB: ${detected.join(" + ")}`);
    return { platforms: detected, devices, androidAbis };
  }

  const platforms = requested === "all" ? ["android", "ios"] : [requested];

  if (options.install && !options.dryRun) {
    for (const platform of platforms) {
      const selector = platform === "android" ? options.androidDevice : options.iosDevice;
      if (options.waitDevice) {
        devices[platform] = await waitForDevice({
          platform,
          selector,
          cwd: ROOT,
          onStatus: (msg) => ui.note("preflight", msg),
        });
      } else if (platform === "android") {
        const list = await listAndroidDevices({ cwd: ROOT });
        devices.android = selectAndroidDevice(list, { serial: selector });
      } else {
        const list = await listIosDevices({ cwd: ROOT });
        devices.ios = selectIosDevice(list, { selector });
      }
    }
  } else if (options.install && options.dryRun) {
    const [androidList, iosList] = await Promise.all([
      platforms.includes("android") ? listAndroidDevices({ cwd: ROOT }).catch(() => []) : Promise.resolve([]),
      platforms.includes("ios") ? listIosDevices({ cwd: ROOT }).catch(() => []) : Promise.resolve([]),
    ]);
    try {
      if (platforms.includes("android")) {
        devices.android = selectAndroidDevice(androidList, { serial: options.androidDevice });
      }
    } catch {
      devices.android = null;
    }
    try {
      if (platforms.includes("ios")) {
        devices.ios = selectIosDevice(iosList, { selector: options.iosDevice });
      }
    } catch {
      devices.ios = null;
    }
  }

  if (devices.android) {
    androidAbis.android = await getAndroidAbi(devices.android.serial, { cwd: ROOT });
  }

  if (platforms.includes("ios") && devices.ios?.udid && !options.skipBuild) {
    const appleTeamId = resolveAppleTeamId({
      appConfig,
      easConfig,
      pbxprojPath: files.pbxproj,
    });
    const reg = await checkIosDeviceRegistered({
      cwd: ROOT,
      udid: devices.ios.udid,
      appleTeamId,
    });
    if (reg.checked && !reg.registered) {
      throw new DeviceError(
        `O iPhone "${devices.ios.name}" (UDID ${devices.ios.udid}) não está registado na equipa Apple ${reg.teamId ?? ""} no EAS.`,
        {
          hint: "Regista o iPhone uma única vez com `eas device:create` e volta a correr o comando.",
        }
      );
    }
    if (reg.checked) {
      log(`iOS UDID registado no EAS (equipa ${reg.teamId ?? "padrão"}): ${devices.ios.udid}`);
    }
  }

  return { platforms, devices, androidAbis };
}

async function runPreflight({ options, appConfig, easConfig, files, ui, log }) {
  const errors = [];
  const warnings = [];
  const record = (ok, label, detail, { warning = false, hint } = {}) => {
    if (!ok && warning) warnings.push(`${label}: ${detail}`);
    if (!ok && !warning) errors.push({ label, detail, hint });
    log(`${ok ? "OK " : warning ? "WRN" : "ERR"} ${label}${detail ? ` - ${detail}` : ""}`);
  };

  const nodeMajor = Number(process.versions.node.split(".")[0]);
  record(nodeMajor >= 20, "Node.js", process.versions.node, {
    hint: "Usa Node 20 ou superior.",
  });

  const profile = getBuildProfile(easConfig, options.profile);
  const channel = profile.channel ?? null;
  record(
    channel === "preview",
    `Perfil "${options.profile}"`,
    channel ? `canal ${channel}` : "sem canal definido",
    {
      warning: options.profile !== "preview",
      hint: 'Define `"channel": "preview"` no perfil `preview` do `eas.json`.',
    }
  );

  const rtCheck = checkRuntimeVersionSync(appConfig, files);
  record(rtCheck.ok, "runtimeVersion", rtCheck.detail, {
    warning: Boolean(options.skipBuild),
    hint: "Alinha `runtimeVersion` entre `app.json`, `strings.xml` e `Expo.plist` para OTAs preview funcionarem.",
  });

  const npmCache = resolveWritableNpmCache();
  record(true, "Cache npm", npmCache.fallback ? `${npmCache.path} (auto-cura EPERM)` : npmCache.path);
  if (npmCache.fallback) warnings.push(npmCache.reason);

  const [easDetect, easUser, jsChanges] = await Promise.all([
    options.skipBuild
      ? Promise.resolve({ ok: true, value: null })
      : detectEasCli({ cwd: ROOT }).then(
          (value) => ({ ok: true, value }),
          (error) => ({ ok: false, error })
        ),
    options.skipBuild ? Promise.resolve(null) : currentEasUser({ cwd: ROOT }),
    detectJsOnlyChanges(ROOT),
  ]);

  if (!options.skipBuild) {
    if (easDetect.ok) {
      record(true, "eas-cli", `v${easDetect.value.version}`);
    } else {
      record(false, "eas-cli", easDetect.error.message, { hint: easDetect.error.hint });
    }
    record(Boolean(easUser), "Sessão EAS", easUser ?? "sem login", {
      warning: Boolean(options.dryRun),
      hint: "Corre `eas login` ou define EXPO_TOKEN.",
    });
  }

  ui.progress("preflight", 0.5, "a detetar dispositivos USB…");
  const resolved = await resolveTargetPlatformsAndDevices({
    options,
    files,
    appConfig,
    easConfig,
    ui,
    log,
  });

  const { platforms } = resolved;

  const [javaOk, adbOk, xcodeRes, podOk] = await Promise.all([
    platforms.includes("android") && !options.skipBuild
      ? checkCommand("java", ["-version"])
      : Promise.resolve(true),
    platforms.includes("android") && options.install
      ? checkCommand("adb", ["version"])
      : Promise.resolve(true),
    platforms.includes("ios") && process.platform === "darwin"
      ? runCapture({ command: "xcodebuild", args: ["-version"], cwd: ROOT, timeoutMs: 20_000, allowFailure: true })
      : Promise.resolve(null),
    platforms.includes("ios") && !options.skipBuild && process.platform === "darwin"
      ? checkCommand("pod", ["--version"])
      : Promise.resolve(true),
  ]);

  if (platforms.includes("android")) {
    if (!options.skipBuild) {
      record(javaOk, "Java", process.env.JAVA_HOME ?? "PATH", {
        hint: "Instala JDK 17+ e define JAVA_HOME.",
      });
      const sdk =
        process.env.ANDROID_HOME ||
        process.env.ANDROID_SDK_ROOT ||
        join(process.env.HOME ?? "", "Library", "Android", "sdk");
      record(existsSync(sdk), "Android SDK", sdk, {
        hint: "Instala o Android SDK e define ANDROID_HOME.",
      });
    }
    if (options.install) {
      record(adbOk, "adb", adbOk ? "ok" : "não encontrado", {
        hint: "Adiciona Android platform-tools (`adb`) ao PATH.",
      });
    }
  }

  if (platforms.includes("ios")) {
    record(process.platform === "darwin", "macOS", process.platform, {
      hint: "Builds e instalações iOS locais exigem macOS.",
    });
    if (xcodeRes) {
      record(xcodeRes.code === 0, "Xcode", (xcodeRes.stdout.split("\n")[0] ?? "").trim() || "indisponível", {
        hint: "Instala o Xcode e ativa com `sudo xcode-select -s /Applications/Xcode.app`.",
      });
    }
    if (!options.skipBuild) {
      record(podOk, "CocoaPods", podOk ? "ok" : "em falta", { warning: true });
      const provCheck = checkProvisioningProfilesWritable();
      if (provCheck.fixed.length > 0) {
        log(`Corrigidas permissões de ${provCheck.fixed.length} ficheiro(s) .mobileprovision`);
      }
      record(
        provCheck.ok,
        "Provisioning Profiles",
        provCheck.ok ? "gravável" : `${provCheck.unwritable.length} ficheiro(s) sem permissão`,
        {
          hint: "Corre `chmod -R u+w ~/Library/MobileDevice/Provisioning\\ Profiles`.",
        }
      );
    }
  }

  try {
    const stats = statfsSync(ROOT);
    const freeGb = (Number(stats.bavail) * Number(stats.bsize)) / 1024 ** 3;
    record(freeGb > 8, "Espaço em disco", `${freeGb.toFixed(1)} GB livres`, {
      warning: true,
      hint: "Builds locais precisam de pelo menos ~8 GB livres.",
    });
  } catch {
    /** Ignore when statfsSync is unavailable. */
  }

  if (errors.length > 0) {
    throw new PreviewError(
      `Verificações falharam (${errors.length}):\n${errors
        .map((e) => `  ✖ ${e.label}: ${e.detail}${e.hint ? `\n     → ${e.hint}` : ""}`)
        .join("\n")}`
    );
  }

  return {
    ...resolved,
    profile,
    easUser,
    npmCache,
    jsChanges,
    warnings,
    runtimeVersion: appConfig.expo.runtimeVersion,
  };
}

async function buildOnePlatform({
  platform,
  options,
  slug,
  runtimeVersion,
  androidAbi,
  parallel,
  npmCacheDir,
  ui,
  signal,
  logDir,
}) {
  const abiSuffix = platform === "android" && androidAbi ? androidAbi : "";
  const fastSuffix = platform === "android" && options.fastAndroid ? "fast" : "";
  const suffix = [abiSuffix, fastSuffix].filter(Boolean).join("-");
  const output = previewArtifactPath(slug, platform, runtimeVersion, suffix);
  mkdirSync(dirname(output), { recursive: true });

  const tracker = platform === "android" ? androidTracker() : iosTracker();
  const logger = createStepLogger(logDir, platform);
  const env = buildPerformanceEnv({
    platform,
    parallel,
    androidAbi: platform === "android" ? androidAbi : null,
    fastAndroid: platform === "android" ? options.fastAndroid : false,
    npmCacheDir,
  });

  const stepId = `build-${platform}`;
  ui.progress(
    stepId,
    0.02,
    platform === "android"
      ? `a compilar APK preview${androidAbi ? ` (${androidAbi})` : ""}${options.fastAndroid ? " · fast" : ""}…`
      : "a compilar IPA preview (ccache + prebuilt)…"
  );

  try {
    await runEas({
      cwd: ROOT,
      args: [
        "build",
        "--platform",
        platform,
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
        if (hit !== null) ui.progress(stepId, hit, tracker.phase);
        else if (tracker.phase) ui.note(stepId, tracker.phase);
        if (options.verbose && line.trim()) {
          ui.pushLog(`[${platform}] ${brief(line, 96)}`);
        }
      },
    });
  } catch (error) {
    throw new PreviewError(`A build local ${platform} (preview) falhou.`, {
      hint: hintForPreviewBuildFailure(platform, (error.tail ?? []).join("\n")),
      tail: error.tail,
    });
  } finally {
    logger.close();
  }

  pruneStalePlatformArtifacts(platform, output);
  return output;
}

async function main() {
  const startedAt = Date.now();
  const files = detectProjectFiles(ROOT);
  const appConfig = readJson(files.appJson, "app.json");
  const appName = appConfig.expo?.name ?? "App";
  const slug = appConfig.expo?.slug ?? "app";
  const androidPackage = appConfig.expo?.android?.package ?? null;
  const iosBundleId = appConfig.expo?.ios?.bundleIdentifier ?? null;

  const options = parsePreviewArgs();
  if (options.help) {
    console.log(previewHelpText({ appName }));
    return;
  }

  const runId = makeRunId();
  const logDir = join(LOGS_DIR, runId);
  const mainLog = createStepLogger(logDir, "preview");
  const easConfig = readEasConfig(files.easJson);

  recoverEasJson({
    easPath: files.easJson,
    stateDir: STATE_DIR,
    log: (msg) => mainLog.write(msg),
  });

  const ui = new ProgressUI({
    title: `${appName} · Preview Local (${options.profile})`,
    steps: [
      { id: "preflight", label: "Preflight & dispositivos", weight: 8 },
      { id: "build-android", label: "Build Android (.apk)", weight: 42 },
      { id: "build-ios", label: "Build iOS (.ipa)", weight: 42 },
      { id: "install", label: "Auditoria & instalação USB", weight: 8 },
    ],
    color: options.color,
    verbose: options.verbose,
  });

  const controller = new AbortController();
  let localVersionModeApplied = false;
  const restoreEasSafe = () => {
    if (!localVersionModeApplied) return;
    localVersionModeApplied = false;
    try {
      exitLocalVersionMode({
        easPath: files.easJson,
        stateDir: STATE_DIR,
        log: (msg) => mainLog.write(msg),
      });
    } catch {
      /** Best-effort restoration on signal/crash. */
    }
  };

  const onSignal = (sig) => {
    mainLog.write(`Recebido sinal ${sig}; a cancelar e restaurar eas.json…`);
    controller.abort();
    restoreEasSafe();
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  const stopCaffeinate = startCaffeinate();

  try {
    ui.start();
    ui.begin("preflight");
    const preflight = await runPreflight({
      options,
      appConfig,
      easConfig,
      files,
      ui,
      log: (line) => mainLog.write(line),
    });
    ui.succeed("preflight", `${preflight.platforms.join(" + ")} pronto`);

    const { platforms, devices, androidAbis, runtimeVersion } = preflight;
    const prevState = loadPreviewState();

    const effectiveAndroidAbi =
      platforms.includes("android") && options.abiOnly && androidAbis.android
        ? androidAbis.android
        : null;

    const fingerprints = {};
    const reusableArtifacts = {};
    for (const platform of platforms) {
      const abi = platform === "android" ? effectiveAndroidAbi : null;
      const fp = options.skipBuild
        ? null
        : await computeBuildFingerprint({
            root: ROOT,
            platform,
            profile: options.profile,
            runtimeVersion,
            abi,
            fastAndroid: platform === "android" && options.fastAndroid,
          });
      fingerprints[platform] = fp;

      const prev = prevState.artifacts?.[platform];
      const prevExists = Boolean(prev?.path && existsSync(prev.path));
      if (options.skipBuild) {
        if (!prevExists) {
          throw new PreviewError(
            `Nenhum artefacto ${platform} encontrado para --skip-build.`,
            { hint: `Corre primeiro \`npm run preview:${platform}\` sem --skip-build.` }
          );
        }
        reusableArtifacts[platform] = prev.path;
      } else if (!options.forceBuild && prevExists && fp && prev.fingerprint === fp) {
        reusableArtifacts[platform] = prev.path;
      }
    }

    const toBuild = platforms.filter((p) => !reusableArtifacts[p]);
    const parallel = resolvePreviewParallel({
      requestedParallel: options.parallel,
      platforms: toBuild,
    });

    ui.stop();
    console.log("");
    console.log(`  App            ${appName} (${runtimeVersion})`);
    console.log(`  Perfil / Canal ${options.profile} (canal ${preflight.profile.channel ?? "preview"})`);
    console.log(
      `  Plataformas    ${platforms.join(" + ")}${toBuild.length === 2 ? ` (${parallel ? "paralelo · RAM M5 controlada" : "sequencial"})` : ""}`
    );
    if (platforms.includes("android")) {
      const devLabel = devices.android
        ? `${devices.android.model ?? devices.android.serial} [${devices.android.serial}]`
        : options.install
          ? "nenhum ligado (dry-run)"
          : "sem instalação (--no-install)";
      console.log(
        `  Android        ${devLabel} · ABI: ${effectiveAndroidAbi ?? "armeabi-v7a,arm64-v8a"}${options.fastAndroid ? " · FAST (sem R8)" : ""}`
      );
      if (reusableArtifacts.android) {
        console.log(`                 ✔ Cache hit - reutiliza ${rel(reusableArtifacts.android)}`);
      }
    }
    if (platforms.includes("ios")) {
      const devLabel = devices.ios
        ? `${devices.ios.name} (${devices.ios.model ?? "iPhone"} · iOS ${devices.ios.osVersion ?? "?"})`
        : options.install
          ? "nenhum ligado (dry-run)"
          : "sem instalação (--no-install)";
      console.log(`  iOS            ${devLabel}`);
      if (reusableArtifacts.ios) {
        console.log(`                 ✔ Cache hit - reutiliza ${rel(reusableArtifacts.ios)}`);
      }
    }
    if (preflight.jsChanges.jsOnly && toBuild.length > 0) {
      console.log(
        `  Dica OTA       Apenas ficheiros JS/TS alterados - se o dispositivo já tem preview ${runtimeVersion}, \`npm run update:preview\` atualiza em ~15s.`
      );
    }
    for (const warning of preflight.warnings) {
      console.log(`  ! Aviso        ${warning}`);
    }
    console.log("");

    if (options.dryRun) {
      console.log("  ✔ Simulação preview concluída. Nenhum ficheiro ou dispositivo foi alterado.\n");
      return;
    }

    if (!options.yes && process.stdin.isTTY) {
      const ok = await askYesNo("  Avançar com build e instalação preview? [S/n] ", true);
      if (!ok) {
        console.log("\n  Cancelado pelo utilizador.\n");
        return;
      }
    }

    ui.start();
    const builtPaths = { ...reusableArtifacts };

    for (const platform of ["android", "ios"]) {
      if (!platforms.includes(platform)) {
        ui.skip(`build-${platform}`, "não selecionada");
      } else if (reusableArtifacts[platform]) {
        ui.skip(`build-${platform}`, "cache hit (sem alterações)");
      }
    }

    if (toBuild.length > 0) {
      const modeRes = enterLocalVersionMode({
        easPath: files.easJson,
        profile: options.profile,
        stateDir: STATE_DIR,
        log: (msg) => mainLog.write(msg),
      });
      localVersionModeApplied = Boolean(modeRes.applied);

      try {
        const runBuild = async (platform) => {
          ui.begin(`build-${platform}`);
          const outPath = await buildOnePlatform({
            platform,
            options,
            slug,
            runtimeVersion,
            androidAbi: platform === "android" ? effectiveAndroidAbi : null,
            parallel,
            npmCacheDir: preflight.npmCache.path,
            ui,
            signal: controller.signal,
            logDir,
          });
          builtPaths[platform] = outPath;
          ui.succeed(`build-${platform}`, rel(outPath));
        };

        if (parallel) {
          const settled = await Promise.allSettled(toBuild.map((p) => runBuild(p)));
          const failed = settled.filter((r) => r.status === "rejected").map((r) => r.reason);
          if (failed.length > 0) throw failed[0];
        } else {
          for (const platform of toBuild) {
            await runBuild(platform);
          }
        }
      } finally {
        restoreEasSafe();
      }
    }

    const nextState = {
      ...prevState,
      runId,
      artifacts: { ...(prevState.artifacts ?? {}) },
    };
    for (const platform of platforms) {
      nextState.artifacts[platform] = {
        path: builtPaths[platform],
        fingerprint: fingerprints[platform] ?? prevState.artifacts?.[platform]?.fingerprint ?? null,
        runtimeVersion,
        channel: preflight.profile.channel ?? "preview",
        updatedAt: new Date().toISOString(),
      };
    }
    savePreviewState(nextState);

    ui.begin("install");
    const summary = {};

    for (const platform of platforms) {
      if (platform === "android") {
        ui.progress("install", 0.2, "a auditar APK…");
        const verified = await verifyPreviewApk({ apkPath: builtPaths.android });
        summary.android = { artifact: verified, installed: false, launched: false };

        if (options.install && devices.android) {
          ui.progress("install", 0.45, `a instalar no Android (${devices.android.serial})…`);
          await installAndroidApk({
            serial: devices.android.serial,
            apkPath: verified.path,
            packageName: androidPackage,
            reinstall: options.reinstall,
            confirmReinstall: process.stdin.isTTY
              ? async () => {
                  ui.stop();
                  const allowed = await askYesNo(
                    `\n  Conflito de assinatura no Android (${androidPackage}). Desinstalar a versão existente e instalar a build preview? [S/n] `,
                    true
                  );
                  ui.start();
                  return allowed;
                }
              : undefined,
            cwd: ROOT,
            onStatus: (msg) => ui.note("install", msg),
          });
          summary.android.installed = true;

          if (options.launch && androidPackage) {
            ui.progress("install", 0.58, "a abrir app no Android…");
            summary.android.launched = await launchAndroidApp({
              serial: devices.android.serial,
              packageName: androidPackage,
              cwd: ROOT,
            });
          }
        }
      } else {
        ui.progress("install", 0.65, "a extrair e auditar IPA (canal preview + perfis)…");
        const inspected = await inspectPreviewIpa({
          ipaPath: builtPaths.ios,
          expectedChannel: preflight.profile.channel ?? "preview",
          expectedRuntimeVersion: runtimeVersion,
          expectedUdid: devices.ios?.udid ?? null,
        });
        summary.ios = {
          artifact: { path: inspected.path, size: inspected.size },
          channel: inspected.channel,
          targets: inspected.targets.length,
          installed: false,
          launched: false,
        };

        try {
          if (options.install && devices.ios) {
            ui.progress("install", 0.8, `a instalar no iPhone (${devices.ios.name})…`);
            await installIosApp({
              deviceId: devices.ios.identifier,
              appPath: inspected.appPath,
              cwd: ROOT,
              signal: controller.signal,
              onLine: (line) => ui.note("install", brief(line)),
            });
            summary.ios.installed = true;

            if (options.launch && iosBundleId) {
              ui.progress("install", 0.94, "a abrir app no iPhone…");
              summary.ios.launched = await launchIosApp({
                deviceId: devices.ios.identifier,
                bundleId: iosBundleId,
                cwd: ROOT,
              });
            }
          }
        } finally {
          inspected.cleanup();
        }
      }

      if (options.cleanArtifact && summary[platform]?.installed) {
        try {
          rmSync(builtPaths[platform], { force: true });
        } catch {
          /** Ignore cleanup failures. */
        }
      }
    }

    ui.succeed("install", options.install ? "instalado com sucesso" : "auditado (--no-install)");
    ui.stop();

    pruneOldLogs({ logsDir: LOGS_DIR, keep: 5, preserveDir: logDir });

    console.log("");
    console.log(`  ✔ Preview local concluído em ${formatDuration(Date.now() - startedAt)}`);
    if (summary.android) {
      console.log(
        `    · Android : ${rel(summary.android.artifact.path)} (${formatBytes(summary.android.artifact.size)})${summary.android.installed ? " · instalado" : ""}${summary.android.launched ? " · aberto" : ""}`
      );
    }
    if (summary.ios) {
      console.log(
        `    · iOS     : ${rel(summary.ios.artifact.path)} (${formatBytes(summary.ios.artifact.size)}) · canal ${summary.ios.channel} · ${summary.ios.targets} target(s)${summary.ios.installed ? " · instalado" : ""}${summary.ios.launched ? " · aberto" : ""}`
      );
    }
    console.log(`    · Logs    : ${rel(logDir)}`);
    console.log("");
  } catch (error) {
    ui.stop();
    const isKnown =
      error instanceof PreviewUsageError ||
      error instanceof PreviewError ||
      error instanceof DeviceError ||
      error instanceof ArtifactVerifyError ||
      error instanceof InstallError;

    console.error(`\n  ✖ ${error.message}`);
    if (error.hint) {
      console.error(`    → ${error.hint}`);
    }
    if (error.tail?.length) {
      const excerpt = summarizeFailure(error.tail);
      if (excerpt) {
        console.error(`\n  Últimas linhas relevantes:\n${excerpt.split("\n").map((l) => `    ${l}`).join("\n")}`);
      }
    }
    if (!isKnown && options.verbose && error.stack) {
      console.error(`\n${error.stack}`);
    }
    console.error(`    Logs: ${rel(logDir)}\n`);
    process.exitCode = 1;
  } finally {
    stopCaffeinate();
    restoreEasSafe();
    mainLog.close();
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
  }
}

main();
