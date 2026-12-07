/**
 * Version handling: reads every source of truth (native files, EAS remote and
 * Google Play), computes the next build number and writes it back everywhere.
 *
 * The rule is simple and deliberate: `next = max(all known versions) + 1`.
 * That is the only way to guarantee a versionCode that was never uploaded to
 * the Play Store - Google Play only accepts a code strictly greater than the
 * highest one it has ever seen.
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";

/** Error raised when reading, validating, or updating project version files fails. */
export class VersionError extends Error {}

/**
 * Resolves paths to Expo, Android, and iOS configuration files under the project root.
 *
 * @param {string} root
 */
export function detectProjectFiles(root) {
  const files = {
    appJson: join(root, "app.json"),
    easJson: join(root, "eas.json"),
    packageJson: join(root, "package.json"),
    gradle: join(root, "android", "app", "build.gradle"),
    androidManifest: join(root, "android", "app", "src", "main", "AndroidManifest.xml"),
    androidKeystoreProperties: join(root, "android", "keystore.properties"),
    stringsXml: join(root, "android", "app", "src", "main", "res", "values", "strings.xml"),
    ios: join(root, "ios"),
    infoPlist: null,
    expoPlist: null,
    pbxproj: null,
  };

  if (existsSync(files.ios)) {
    const appDirs = safeReaddir(files.ios).filter((entry) => {
      const absolute = join(files.ios, entry);
      return (
        isDirectory(absolute) &&
        existsSync(join(absolute, "Info.plist")) &&
        !entry.endsWith(".xcodeproj") &&
        !entry.endsWith(".xcworkspace")
      );
    });
    const projects = safeReaddir(files.ios).filter((entry) =>
      entry.endsWith(".xcodeproj")
    );
    if (projects.length > 0) {
      files.pbxproj = join(files.ios, projects[0], "project.pbxproj");
    }
    if (appDirs.length > 0) {
      const preferredName = projects[0]?.replace(/\.xcodeproj$/, "");
      const appDir = preferredName && appDirs.includes(preferredName) ? preferredName : appDirs[0];
      files.infoPlist = join(files.ios, appDir, "Info.plist");
      files.expoPlist = join(files.ios, appDir, "Supporting", "Expo.plist");
    }
  }

  return files;
}

function safeReaddir(directory) {
  try {
    return readdirSync(directory);
  } catch {
    return [];
  }
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Reads and parses a JSON file, throwing {@link VersionError} on failure. */
export function readJson(path, label = path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new VersionError(`Não consegui ler ${label}: ${error.message}`);
  }
}

/** Reads `app.json` and validates that the top-level `expo` block exists. */
export function readAppConfig(files) {
  const config = readJson(files.appJson, "app.json");
  if (!config?.expo) {
    throw new VersionError("app.json não tem o bloco `expo`.");
  }
  return config;
}

/**
 * Resolves the effective Expo config for a project root, evaluating `app.config.js`
 * when present (so dynamic overrides such as `.env.local` / `EXPO_PROJECT_ID` are
 * respected) and falling back to static `app.json`.
 *
 * @param {string} root
 */
export function resolveAppConfig(root) {
  const appJsonPath = join(root, "app.json");
  const appConfigPath = join(root, "app.config.js");

  if (existsSync(appConfigPath)) {
    const require = createRequire(import.meta.url);
    const baseConfig = existsSync(appJsonPath) ? readJson(appJsonPath, "app.json") : {};
    try {
      delete require.cache[require.resolve(appConfigPath)];
      if (existsSync(appJsonPath)) {
        delete require.cache[require.resolve(appJsonPath)];
      }
      const loaded = require(appConfigPath);
      const exported = loaded?.default ?? loaded;
      const evaluated =
        typeof exported === "function" ? exported({ config: baseConfig?.expo ?? {} }) : exported;
      const resolved = evaluated?.expo ? evaluated : { expo: evaluated };
      if (!resolved?.expo) {
        throw new VersionError("app.config.js não devolveu um bloco `expo` válido.");
      }
      return resolved;
    } catch (error) {
      if (error instanceof VersionError) throw error;
      throw new VersionError(`Não consegui avaliar app.config.js: ${error.message}`);
    }
  }

  return readAppConfig({ appJson: appJsonPath });
}

/** Locates the balanced `defaultConfig { ... }` block range in `android/app/build.gradle`. */
export function findGradleDefaultConfig(text) {
  const match = /\bdefaultConfig\s*\{/.exec(text);
  if (!match) return null;
  const open = text.indexOf("{", match.index);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0) return { start: match.index, open, close: i };
    }
  }
  return null;
}

/** Extracts `versionCode` and `versionName` from `defaultConfig` in `build.gradle`. */
export function parseGradleVersions(text) {
  const range = findGradleDefaultConfig(text);
  if (!range) return { versionCode: null, versionName: null };
  const block = text.slice(range.start, range.close + 1);
  const codeMatch = /\bversionCode\s*[=:]?\s*(\d+)/.exec(block);
  const nameMatch = /\bversionName\s*[=:]?\s*(["'])([^"']*)\1/.exec(block);
  return {
    versionCode: codeMatch ? Number(codeMatch[1]) : null,
    versionName: nameMatch ? nameMatch[2] : null,
  };
}

/** Replaces `versionCode` and/or `versionName` inside `defaultConfig` in `build.gradle`. */
export function replaceGradleVersions(text, { versionCode, versionName }) {
  const range = findGradleDefaultConfig(text);
  if (!range) {
    throw new VersionError(
      "Não encontrei o bloco `defaultConfig { ... }` em android/app/build.gradle."
    );
  }
  let block = text.slice(range.start, range.close + 1);
  const changes = [];
  if (versionCode !== undefined && versionCode !== null) {
    let replaced = false;
    block = block.replace(
      /(\bversionCode\s*[=:]?\s*)(\d+)/,
      (full, prefix, current) => {
        replaced = true;
        changes.push({ field: "versionCode", from: current, to: String(versionCode) });
        return `${prefix}${versionCode}`;
      }
    );
    if (!replaced) {
      throw new VersionError(
        "android/app/build.gradle não tem `versionCode` dentro de defaultConfig."
      );
    }
  }
  if (versionName) {
    let replaced = false;
    block = block.replace(
      /(\bversionName\s*[=:]?\s*)(["'])([^"']*)\2/,
      (full, prefix, quote, current) => {
        replaced = true;
        changes.push({ field: "versionName", from: current, to: versionName });
        return `${prefix}${quote}${versionName}${quote}`;
      }
    );
    if (!replaced) {
      throw new VersionError(
        "android/app/build.gradle não tem `versionName` dentro de defaultConfig."
      );
    }
  }
  return {
    text: text.slice(0, range.start) + block + text.slice(range.close + 1),
    changes,
  };
}

/** Extracts `CFBundleShortVersionString` and `CFBundleVersion` from `Info.plist`. */
export function parseInfoPlistVersions(text) {
  const shortVersion = /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]*)<\/string>/.exec(
    text
  )?.[1];
  const buildNumber = /<key>CFBundleVersion<\/key>\s*<string>([^<]*)<\/string>/.exec(
    text
  )?.[1];
  return {
    shortVersion: shortVersion ?? null,
    buildNumber: buildNumber ?? null,
  };
}

/** Replaces `CFBundleShortVersionString` and/or `CFBundleVersion` in `Info.plist`. */
export function replaceInfoPlistVersions(text, { shortVersion, buildNumber }) {
  let updated = text;
  const changes = [];
  if (shortVersion) {
    let replaced = false;
    updated = updated.replace(
      /(<key>CFBundleShortVersionString<\/key>\s*<string>)([^<]*)(<\/string>)/,
      (full, prefix, current, suffix) => {
        replaced = true;
        changes.push({ field: "CFBundleShortVersionString", from: current, to: shortVersion });
        return `${prefix}${shortVersion}${suffix}`;
      }
    );
    if (!replaced) {
      throw new VersionError("Info.plist não tem CFBundleShortVersionString.");
    }
  }
  if (buildNumber) {
    let replaced = false;
    updated = updated.replace(
      /(<key>CFBundleVersion<\/key>\s*<string>)([^<]*)(<\/string>)/,
      (full, prefix, current, suffix) => {
        replaced = true;
        changes.push({ field: "CFBundleVersion", from: current, to: String(buildNumber) });
        return `${prefix}${buildNumber}${suffix}`;
      }
    );
    if (!replaced) {
      throw new VersionError("Info.plist não tem CFBundleVersion.");
    }
  }
  return { text: updated, changes };
}

/** Extracts all unique `CURRENT_PROJECT_VERSION` and `MARKETING_VERSION` values from `project.pbxproj`. */
export function parsePbxprojVersions(text) {
  const projectVersions = new Set();
  const marketingVersions = new Set();
  for (const match of text.matchAll(/CURRENT_PROJECT_VERSION\s*=\s*"?([0-9.]+)"?\s*;/g)) {
    projectVersions.add(match[1]);
  }
  for (const match of text.matchAll(/MARKETING_VERSION\s*=\s*"?([^";]+)"?\s*;/g)) {
    marketingVersions.add(match[1].trim());
  }
  return {
    projectVersions: [...projectVersions],
    marketingVersions: [...marketingVersions],
  };
}

/**
 * Updates `CURRENT_PROJECT_VERSION` and `MARKETING_VERSION` entries in `project.pbxproj`.
 * Extension targets with independent marketing versions are preserved when `previousShortVersion` is provided.
 */
export function replacePbxprojVersions(text, { buildNumber, shortVersion, previousShortVersion }) {
  const changes = [];
  let updated = text;
  if (buildNumber) {
    updated = updated.replace(
      /(CURRENT_PROJECT_VERSION\s*=\s*)("?[0-9.]+"?)(\s*;)/g,
      (full, prefix, current, suffix) => {
        changes.push({ field: "CURRENT_PROJECT_VERSION", from: current, to: String(buildNumber) });
        return `${prefix}${buildNumber}${suffix}`;
      }
    );
  }
  if (shortVersion) {
    updated = updated.replace(
      /(MARKETING_VERSION\s*=\s*)("[^"]+"|[^";]+)(\s*;)/g,
      (full, prefix, current, suffix) => {
        const clean = current.replace(/^"|"$/g, "").trim();
        /** Keep independent extension target versions unchanged; only update targets tracking the app version. */
        if (previousShortVersion && clean !== previousShortVersion) return full;
        changes.push({ field: "MARKETING_VERSION", from: current, to: shortVersion });
        return `${prefix}${shortVersion}${suffix}`;
      }
    );
  }
  return { text: updated, changes };
}

/** Reads current version metadata from `app.json`, `build.gradle`, `Info.plist`, and `project.pbxproj`. */
export function readLocalVersions(files) {
  const app = readAppConfig(files);
  const gradleText = existsSync(files.gradle)
    ? readFileSync(files.gradle, "utf8")
    : null;
  const gradle = gradleText
    ? parseGradleVersions(gradleText)
    : { versionCode: null, versionName: null };
  const plistText =
    files.infoPlist && existsSync(files.infoPlist)
      ? readFileSync(files.infoPlist, "utf8")
      : null;
  const plist = plistText
    ? parseInfoPlistVersions(plistText)
    : { shortVersion: null, buildNumber: null };
  const pbxprojText =
    files.pbxproj && existsSync(files.pbxproj)
      ? readFileSync(files.pbxproj, "utf8")
      : null;
  const pbxproj = pbxprojText
    ? parsePbxprojVersions(pbxprojText)
    : { projectVersions: [], marketingVersions: [] };

  return {
    versionName: app.expo.version ?? null,
    runtimeVersion:
      typeof app.expo.runtimeVersion === "string" ? app.expo.runtimeVersion : null,
    androidPackage: app.expo.android?.package ?? null,
    iosBundleId: app.expo.ios?.bundleIdentifier ?? null,
    appJson: {
      versionCode: toPositiveInt(app.expo.android?.versionCode),
      buildNumber: toPositiveInt(app.expo.ios?.buildNumber),
    },
    gradle,
    plist,
    pbxproj,
    files,
  };
}

/** Parses a positive integer value, returning `null` for empty or invalid inputs. */
export function toPositiveInt(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function pushSource(list, source, value) {
  const parsed = toPositiveInt(value);
  if (parsed !== null) list.push({ source, value: parsed });
}

/** Collects all known Android `versionCode` values from local files, EAS, and Google Play. */
export function collectAndroidSources({ local, eas, play }) {
  const sources = [];
  pushSource(sources, "app.json", local.appJson.versionCode);
  pushSource(sources, "android/app/build.gradle", local.gradle.versionCode);
  pushSource(sources, "EAS (remoto)", eas?.versionCode);
  pushSource(sources, "Google Play", play?.maxVersionCode);
  return sources;
}

/** Collects all known iOS `buildNumber` values from local files and EAS. */
export function collectIosSources({ local, eas }) {
  const sources = [];
  pushSource(sources, "app.json", local.appJson.buildNumber);
  pushSource(sources, "Info.plist", local.plist.buildNumber);
  for (const value of local.pbxproj.projectVersions) {
    pushSource(sources, "project.pbxproj", value);
  }
  pushSource(sources, "EAS (remoto)", eas?.buildNumber);
  return sources;
}

function maxSource(sources) {
  return sources.reduce(
    (best, item) => (!best || item.value > best.value ? item : best),
    null
  );
}

/**
 * Computes the next Android `versionCode` and iOS `buildNumber` strictly above all known sources.
 *
 * @returns {{
 *   versionName: string,
 *   android: { value: number, max: number, maxSource: string|null, sources: {source:string,value:number}[] },
 *   ios: { value: number, max: number, maxSource: string|null, sources: {source:string,value:number}[] },
 * }}
 */
/** Maximum Android versionCode accepted by Google Play Console. */
export const MAX_PLAY_VERSION_CODE = 2_100_000_000;

/** Maximum CFBundleShortVersionString length accepted by Apple App Store Connect. */
export const MAX_APPLE_SHORT_VERSION_LENGTH = 18;

/**
 * Compares two `X.Y.Z` numeric version strings (`-1`, `0`, or `1`).
 *
 * @param {string} a
 * @param {string} b
 * @returns {-1 | 0 | 1}
 */
export function compareSemver(a, b) {
  const left = String(a ?? "")
    .split(".")
    .map((part) => Number(part));
  const right = String(b ?? "")
    .split(".")
    .map((part) => Number(part));
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * Increments a `major.minor.patch` version string using base-10 rollover on
 * patch and minor (`15.0.9 -> 15.1.0`, `15.9.9 -> 16.0.0`, `15.0.11 -> 15.1.0`).
 */
export function bumpSemver(version, kind = "patch") {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version ?? "").trim());
  if (!match) {
    throw new VersionError(`Versão "${version}" não está no formato X.Y.Z para incremento automático.`);
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (kind === "major") return `${major + 1}.0.0`;
  if (kind === "minor") {
    if (minor >= 9) return `${major + 1}.0.0`;
    return `${major}.${minor + 1}.0`;
  }
  if (kind === "patch") {
    if (patch >= 9) {
      if (minor >= 9) return `${major + 1}.0.0`;
      return `${major}.${minor + 1}.0`;
    }
    return `${major}.${minor}.${patch + 1}`;
  }
  throw new VersionError(`Tipo de incremento inválido: "${kind}".`);
}

/**
 * Validates version numbers against Apple App Store and Google Play Store policies.
 */
export function validateStorePolicies({
  currentVersionName,
  nextVersionName,
  versionCode,
  buildNumber,
  requireStoreCompliance = true,
  force = false,
}) {
  if (requireStoreCompliance) {
    if (!/^\d+\.\d+\.\d+$/.test(String(nextVersionName ?? ""))) {
      throw new VersionError(
        `Versão "${nextVersionName}" não cumpre a política da App Store: usa exatamente 3 números X.Y.Z (sem sufixos como -beta).`
      );
    }
    if (String(nextVersionName).length > MAX_APPLE_SHORT_VERSION_LENGTH) {
      throw new VersionError(
        `Versão "${nextVersionName}" excede o limite de ${MAX_APPLE_SHORT_VERSION_LENGTH} caracteres da App Store.`
      );
    }
    if (
      !force &&
      currentVersionName &&
      /^\d+\.\d+\.\d+$/.test(currentVersionName) &&
      compareSemver(nextVersionName, currentVersionName) < 0
    ) {
      throw new VersionError(
        `A versão ${nextVersionName} é inferior à versão atual (${currentVersionName}). A App Store exige versões estritamente crescentes.`
      );
    }
  }

  if (versionCode > MAX_PLAY_VERSION_CODE) {
    throw new VersionError(
      `versionCode ${versionCode} excede o limite máximo da Google Play (${MAX_PLAY_VERSION_CODE}).`
    );
  }
  if (!Number.isInteger(buildNumber) || buildNumber <= 0) {
    throw new VersionError(`buildNumber inválido para a App Store: ${buildNumber}.`);
  }
}

/**
 * Computes the next version name, version code, and build number for a release.
 *
 * @param local - Versions read from the local native projects.
 * @param eas - Versions reported by EAS for the current app.
 * @param play - Highest version code published on Google Play.
 * @param versionName - Version name requested on the command line, when provided.
 * @param versionCode - Android version code requested on the command line.
 * @param buildNumber - iOS build number requested on the command line.
 * @param bump - Semver segment bumped when no version name is requested.
 * @param force - Allows reusing an already published version code or build number.
 * @param requireStoreCompliance - Enforces the stores' monotonic version rules.
 * @returns The resolved plan with the version name, codes, and their sources.
 */
export function planVersions({
  local,
  eas,
  play,
  versionName,
  versionCode,
  buildNumber,
  bump = "patch",
  force = false,
  requireStoreCompliance = true,
}) {
  const baseVersionName = local.versionName;
  if (!versionName && !baseVersionName) {
    throw new VersionError("app.json não tem `expo.version` e não foi passado --version-name.");
  }
  const nextVersionName =
    versionName ??
    (bump && bump !== "none" ? bumpSemver(baseVersionName, bump) : baseVersionName);

  const androidSources = collectAndroidSources({ local, eas, play });
  const iosSources = collectIosSources({ local, eas });
  const androidMax = maxSource(androidSources);
  const iosMax = maxSource(iosSources);
  const androidFloor = androidMax?.value ?? 0;
  const iosFloor = iosMax?.value ?? 0;

  let nextVersionCode = versionCode ?? androidFloor + 1;
  let nextBuildNumber = buildNumber ?? iosFloor + 1;

  if (!force) {
    if (versionCode !== null && versionCode !== undefined && versionCode <= androidFloor) {
      throw new VersionError(
        `O --version-code ${versionCode} não é maior que o máximo conhecido (${androidFloor}, em ${androidMax?.source}). Usa ${androidFloor + 1} ou --force.`
      );
    }
    if (buildNumber !== null && buildNumber !== undefined && buildNumber <= iosFloor) {
      throw new VersionError(
        `O --build-number ${buildNumber} não é maior que o máximo conhecido (${iosFloor}, em ${iosMax?.source}). Usa ${iosFloor + 1} ou --force.`
      );
    }
  }

  nextVersionCode = toPositiveInt(nextVersionCode);
  nextBuildNumber = toPositiveInt(nextBuildNumber);
  if (!nextVersionCode || !nextBuildNumber) {
    throw new VersionError("Não consegui calcular versões válidas (versionCode/buildNumber).");
  }

  validateStorePolicies({
    currentVersionName: baseVersionName,
    nextVersionName,
    versionCode: nextVersionCode,
    buildNumber: nextBuildNumber,
    requireStoreCompliance,
    force,
  });

  return {
    versionName: nextVersionName,
    android: {
      value: nextVersionCode,
      max: androidFloor,
      maxSource: androidMax?.source ?? null,
      sources: androidSources,
    },
    ios: {
      value: nextBuildNumber,
      max: iosFloor,
      maxSource: iosMax?.source ?? null,
      sources: iosSources,
    },
  };
}

/** Writes planned version values back to `app.json`, `build.gradle`, `Info.plist`, and `project.pbxproj`. */
export function applyVersions(root, files, plan, { runtimeVersion } = {}) {
  const changes = [];

  const appText = readFileSync(files.appJson, "utf8");
  const app = JSON.parse(appText);
  const previous = {
    version: app.expo.version,
    versionCode: app.expo.android?.versionCode,
    buildNumber: app.expo.ios?.buildNumber,
    runtimeVersion: app.expo.runtimeVersion,
  };
  app.expo.version = plan.versionName;
  app.expo.android = { ...(app.expo.android ?? {}), versionCode: plan.android.value };
  app.expo.ios = { ...(app.expo.ios ?? {}), buildNumber: String(plan.ios.value) };
  if (runtimeVersion) app.expo.runtimeVersion = runtimeVersion;
  const nextAppText = `${JSON.stringify(app, null, 2)}\n`;
  if (nextAppText !== appText) {
    writeFileSync(files.appJson, nextAppText, "utf8");
    changes.push({
      file: relative(root, files.appJson),
      from: `version=${previous.version}, versionCode=${previous.versionCode}, buildNumber=${previous.buildNumber}, runtimeVersion=${previous.runtimeVersion}`,
      to: `version=${plan.versionName}, versionCode=${plan.android.value}, buildNumber=${plan.ios.value}, runtimeVersion=${runtimeVersion ?? previous.runtimeVersion}`,
    });
  }

  if (files.packageJson && existsSync(files.packageJson)) {
    const pkgText = readFileSync(files.packageJson, "utf8");
    const pkg = JSON.parse(pkgText);
    if (pkg.version !== plan.versionName) {
      const prevPkgVersion = pkg.version;
      pkg.version = plan.versionName;
      writeFileSync(files.packageJson, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
      changes.push({
        file: relative(root, files.packageJson),
        from: `version=${prevPkgVersion}`,
        to: `version=${plan.versionName}`,
      });
    }
  }

  if (existsSync(files.gradle)) {
    const original = readFileSync(files.gradle, "utf8");
    const { text, changes: gradleChanges } = replaceGradleVersions(original, {
      versionCode: plan.android.value,
      versionName: plan.versionName,
    });
    if (text !== original) {
      writeFileSync(files.gradle, text, "utf8");
      changes.push({
        file: relative(root, files.gradle),
        from: gradleChanges.map((c) => `${c.field}=${c.from}`).join(", "),
        to: gradleChanges.map((c) => `${c.field}=${c.to}`).join(", "),
      });
    }
  }

  if (files.infoPlist && existsSync(files.infoPlist)) {
    const original = readFileSync(files.infoPlist, "utf8");
    const { text, changes: plistChanges } = replaceInfoPlistVersions(original, {
      shortVersion: plan.versionName,
      buildNumber: plan.ios.value,
    });
    if (text !== original) {
      writeFileSync(files.infoPlist, text, "utf8");
      changes.push({
        file: relative(root, files.infoPlist),
        from: plistChanges.map((c) => `${c.field}=${c.from}`).join(", "),
        to: plistChanges.map((c) => `${c.field}=${c.to}`).join(", "),
      });
    }
  }

  if (files.pbxproj && existsSync(files.pbxproj)) {
    const original = readFileSync(files.pbxproj, "utf8");
    const { text, changes: pbxChanges } = replacePbxprojVersions(original, {
      shortVersion: plan.versionName,
      buildNumber: plan.ios.value,
      previousShortVersion: previous.version,
    });
    if (text !== original) {
      writeFileSync(files.pbxproj, text, "utf8");
      changes.push({
        file: relative(root, files.pbxproj),
        from: pbxChanges.map((c) => `${c.field}=${c.from}`).join(", "),
        to: pbxChanges.map((c) => `${c.field}=${c.to}`).join(", "),
      });
    }
  }

  if (runtimeVersion && files.stringsXml && existsSync(files.stringsXml)) {
    const original = readFileSync(files.stringsXml, "utf8");
    /** Tolerate extra attributes on the element (`translatable="false"`). */
    const updated = original.replace(
      /(<string name="expo_runtime_version"[^>]*>)([^<]+)(<\/string>)/,
      `$1${runtimeVersion}$3`
    );
    if (updated !== original) {
      writeFileSync(files.stringsXml, updated, "utf8");
      changes.push({
        file: relative(root, files.stringsXml),
        from: `expo_runtime_version=${previous.runtimeVersion}`,
        to: `expo_runtime_version=${runtimeVersion}`,
      });
    }
  }

  if (runtimeVersion && files.expoPlist && existsSync(files.expoPlist)) {
    const original = readFileSync(files.expoPlist, "utf8");
    const updated = original.replace(
      /(<key>EXUpdatesRuntimeVersion<\/key>\s*<string>)([^<]+)(<\/string>)/,
      `$1${runtimeVersion}$3`
    );
    if (updated !== original) {
      writeFileSync(files.expoPlist, updated, "utf8");
      changes.push({
        file: relative(root, files.expoPlist),
        from: `EXUpdatesRuntimeVersion=${previous.runtimeVersion}`,
        to: `EXUpdatesRuntimeVersion=${runtimeVersion}`,
      });
    }
  }

  return changes;
}

/**
 * Restores dynamic placeholders in `AndroidManifest.xml` and `Expo.plist` after
 * `eas build --local`, preventing `eas-cli`'s pre-build updates sync from leaving
 * the real `EXPO_PROJECT_ID` URL in tracked native files.
 *
 * @param {{ androidManifest?: string | null, expoPlist?: string | null }} files
 * @returns {string[]} Paths of files that were sanitized.
 */
export function sanitizeNativeUpdatesTemplates(files) {
  const restored = [];

  if (files.androidManifest && existsSync(files.androidManifest)) {
    const original = readFileSync(files.androidManifest, "utf8");
    const updated = original
      .replace(
        /(<meta-data\s+android:name="expo\.modules\.updates\.ENABLED"\s+android:value=")[^"]*(")/,
        "$1${expoUpdatesEnabled}$2"
      )
      .replace(
        /(<meta-data\s+android:name="expo\.modules\.updates\.EXPO_UPDATE_URL"\s+android:value=")[^"]*(")/,
        "$1${expoUpdateUrl}$2"
      );
    if (updated !== original) {
      writeFileSync(files.androidManifest, updated, "utf8");
      restored.push(files.androidManifest);
    }
  }

  if (files.expoPlist && existsSync(files.expoPlist)) {
    const original = readFileSync(files.expoPlist, "utf8");
    const updated = original
      .replace(/(<key>EXUpdatesEnabled<\/key>\s*)<(?:true|false)\/>/, "$1<false/>")
      .replace(/(<key>EXUpdatesURL<\/key>\s*<string>)[^<]*(<\/string>)/, "$1$2");
    if (updated !== original) {
      writeFileSync(files.expoPlist, updated, "utf8");
      restored.push(files.expoPlist);
    }
  }

  return restored;
}

/** Formats a human-readable summary table of Android and iOS version sources and targets. */
export function versionTable(plan) {
  const rows = [];
  const buildRow = (label, info) => {
    const sources = info.sources
      .map((item) => `${item.source}=${item.value}`)
      .join(" · ");
    rows.push(
      `${label}: ${sources || "sem fontes"}  →  ${info.value}`,
      `   máximo conhecido: ${info.max}${info.maxSource ? ` (${info.maxSource})` : ""}`
    );
  };
  buildRow("Android versionCode", plan.android);
  buildRow("iOS buildNumber", plan.ios);
  return rows.join("\n");
}
