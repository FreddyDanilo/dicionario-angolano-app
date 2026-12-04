/**
 * EAS CLI and Expo GraphQL integration.
 *
 * Key guarantees:
 * 1. `eas.json` uses `appVersionSource: "remote"`. For local builds we temporarily
 *    switch to `"local"` (with a crash-recovery marker file) so EAS uses the exact
 *    `versionCode`/`buildNumber` computed from `max(local, EAS, Play) + 1`.
 * 2. Fast local session lookup (`~/.expo/state.json`) avoids unnecessary `eas whoami`
 *    process spawns when possible.
 * 3. Pre-build iOS credential verification (`inspectIosBuildCredentials`) checks both
 *    the main app and any iOS app extensions (`bundleIdentifier.*`) for missing or
 *    expired certificates before spending minutes compiling.
 * 4. GraphQL calls retry transient network / 5xx / 429 failures automatically.
 */

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { CommandError, runCapture, runStreaming } from "./proc.mjs";

/** Error raised when an EAS CLI command, config lookup, or version query fails. */
export class EasError extends Error {
  constructor(message, { hint } = {}) {
    super(message);
    this.name = "EasError";
    this.hint = hint;
  }
}

/** Shared environment variables passed to all EAS CLI child processes. */
export const EAS_ENV = {
  EAS_NO_VCS: "1",
  NO_COLOR: "1",
  FORCE_COLOR: "0",
  EXPO_NO_TELEMETRY: "1",
};

const MIN_EAS_VERSION = [12, 5, 1];
const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504]);

/**
 * Compares two dot-separated numeric version strings (`-1`, `0`, or `1`).
 *
 * @param {string} a
 * @param {string} b
 * @returns {-1 | 0 | 1}
 */
export function compareVersions(a, b) {
  const left = String(a).split(".").map(Number);
  const right = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * Performs an HTTP `fetch` with exponential backoff on transient network or 5xx/429 errors.
 *
 * @param {typeof fetch} fetchImpl
 * @param {string} url
 * @param {RequestInit} init
 * @param {{ timeoutMs?: number, maxAttempts?: number }} [options]
 * @returns {Promise<Response>}
 */
async function fetchWithRetry(fetchImpl, url, init, { timeoutMs = 30_000, maxAttempts = 3 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (attempt < maxAttempts && RETRYABLE_HTTP_STATUS.has(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        continue;
      }
    }
  }
  throw lastError;
}

/**
 * Verifies that `eas` is installed on `PATH` and checks whether it meets the minimum version.
 *
 * @param {{ cwd: string }} options
 * @returns {Promise<{ command: string, version: string, tooOld: boolean }>}
 */
export async function detectEasCli({ cwd }) {
  let stdout;
  try {
    const result = await runCapture({
      command: "eas",
      args: ["--version"],
      cwd,
      timeoutMs: 60_000,
      env: EAS_ENV,
    });
    stdout = result.stdout;
  } catch {
    throw new EasError("eas-cli não encontrado no PATH.", {
      hint: "Instala com `npm install -g eas-cli` e confirma com `eas --version`.",
    });
  }
  const version = /(\d+\.\d+\.\d+)/.exec(stdout)?.[1] ?? "desconhecida";
  return {
    command: "eas",
    version,
    tooOld: version !== "desconhecida" && compareVersions(version, MIN_EAS_VERSION.join(".")) < 0,
  };
}

/**
 * Reads the cached Expo username from `~/.expo/state.json` in ~1ms when available.
 *
 * @param {string} [homeDir]
 * @returns {string | null}
 */
export function readCachedExpoUsername(homeDir = homedir()) {
  const statePath = join(homeDir, ".expo", "state.json");
  if (!existsSync(statePath)) return null;
  try {
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    const username = state?.auth?.username;
    if (
      typeof username === "string" &&
      username.trim() &&
      (state?.auth?.sessionSecret || state?.auth?.accessToken)
    ) {
      return username.trim();
    }
  } catch {
    /** Ignore unreadable state files and fall back to CLI. */
  }
  return null;
}

/**
 * Returns the currently authenticated Expo username, checking `~/.expo/state.json`
 * first (<5ms) before falling back to `eas whoami`.
 *
 * @param {{ cwd: string }} options
 * @returns {Promise<string | null>}
 */
export async function currentEasUser({ cwd }) {
  if (!process.env.EXPO_TOKEN) {
    const cached = readCachedExpoUsername();
    if (cached) return cached;
  }
  const result = await runCapture({
    command: "eas",
    args: ["whoami"],
    cwd,
    timeoutMs: 60_000,
    allowFailure: true,
    env: EAS_ENV,
  });
  const output = `${result.stdout}\n${result.stderr}`;
  if (result.code !== 0 || /not logged in/i.test(output)) return null;
  const username = result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^eas-cli\//.test(line))[0];
  return username || null;
}

/**
 * Queries remote Android `versionCode` and iOS `buildNumber` stored on EAS.
 *
 * @param {{ cwd: string }} options
 * @returns {Promise<{ versionCode: number | null, buildNumber: number | null }>}
 */
export async function readEasVersions({ cwd }) {
  let stdout;
  try {
    const result = await runCapture({
      command: "eas",
      args: ["build:version:get", "--platform", "all", "--json", "--non-interactive"],
      cwd,
      timeoutMs: 120_000,
      env: EAS_ENV,
    });
    stdout = result.stdout;
  } catch (error) {
    const detail = error instanceof CommandError ? error.tail.join("\n") : error.message;
    if (/logged in|EXPO_TOKEN/i.test(detail)) {
      throw new EasError("Sem sessão no Expo/EAS; não consigo verificar a versão remota.", {
        hint: "Corre `eas login` (ou define EXPO_TOKEN) e volta a tentar.",
      });
    }
    throw new EasError(
      `Não consegui obter a versão remota do EAS: ${detail || error.message}`
    );
  }

  const start = stdout.indexOf("{");
  const end = stdout.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new EasError(`Resposta inesperada do EAS (build:version:get): ${stdout.trim()}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(stdout.slice(start, end + 1));
  } catch (error) {
    throw new EasError(`Resposta inválida do EAS: ${error.message}`);
  }
  return {
    versionCode: toInt(parsed.versionCode),
    buildNumber: toInt(parsed.buildNumber),
  };
}

function toInt(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

/** Reads and parses `eas.json`. */
export function readEasConfig(easPath) {
  try {
    return JSON.parse(readFileSync(easPath, "utf8"));
  } catch (error) {
    throw new EasError(`Não consegui ler eas.json: ${error.message}`);
  }
}

/** Looks up a build profile by name in parsed `eas.json` config, throwing if missing. */
export function getBuildProfile(config, name) {
  const profile = config.build?.[name];
  if (!profile) {
    throw new EasError(`O perfil de build "${name}" não existe em eas.json.`, {
      hint: `Perfis disponíveis: ${Object.keys(config.build ?? {}).join(", ")}.`,
    });
  }
  return profile;
}

/** Looks up a submit profile by name in parsed `eas.json` config, or returns `null`. */
export function getSubmitProfile(config, name) {
  return config.submit?.[name] ?? null;
}

/** Returns the recovery marker file path used while `eas.json` is temporarily patched. */
export function easJsonMarkerPath(stateDir) {
  return join(stateDir, "tmp", "eas-json-patch.json");
}

/**
 * Temporarily switches `eas.json` to `appVersionSource: "local"` and disables
 * `autoIncrement` for the target profile, storing a recovery marker for restoration.
 */
export function enterLocalVersionMode({ easPath, profile, stateDir, log = () => {} }) {
  const original = readFileSync(easPath, "utf8");
  const config = JSON.parse(original);
  const buildProfile = getBuildProfile(config, profile);

  if (
    config.cli?.appVersionSource === "local" &&
    buildProfile.autoIncrement === false
  ) {
    return { applied: false };
  }

  const patched = structuredClone(config);
  patched.cli = { ...(patched.cli ?? {}), appVersionSource: "local" };
  if (patched.build?.[profile]) {
    patched.build[profile].autoIncrement = false;
  }
  const patchedText = `${JSON.stringify(patched, null, 2)}\n`;
  if (patchedText === original) return { applied: false };

  const marker = easJsonMarkerPath(stateDir);
  mkdirSync(dirname(marker), { recursive: true });
  writeFileSync(marker, `${JSON.stringify({ original, patched: patchedText }, null, 2)}\n`, "utf8");
  writeFileSync(easPath, patchedText, "utf8");
  log(
    `eas.json: appVersionSource temporariamente "local" (perfil ${profile}) para o build usar as versões calculadas.`
  );
  return { applied: true };
}

/** Restores `eas.json` from the recovery marker if it has not been modified externally. */
export function exitLocalVersionMode({ easPath, stateDir, log = () => {} }) {
  const marker = easJsonMarkerPath(stateDir);
  if (!existsSync(marker)) return false;
  try {
    const { original, patched } = JSON.parse(readFileSync(marker, "utf8"));
    const current = readFileSync(easPath, "utf8");
    if (current === patched) {
      writeFileSync(easPath, original, "utf8");
      log("eas.json restaurado (fonte de versões remota).");
    } else {
      log(
        "eas.json foi alterado durante o build; não restaurei automaticamente. Confirma o conteúdo manualmente."
      );
    }
  } finally {
    try {
      unlinkSync(marker);
    } catch {
      /** Ignore marker removal failures. */
    }
  }
  return true;
}

/** Restores `eas.json` if an interrupted run left a recovery marker behind. */
export function recoverEasJson({ easPath, stateDir, log = () => {} }) {
  const marker = easJsonMarkerPath(stateDir);
  if (!existsSync(marker)) return false;
  log("Encontrei um eas.json temporário de uma execução anterior; a restaurar…");
  return exitLocalVersionMode({ easPath, stateDir, log });
}

/** Reads the Expo auth credential from `EXPO_TOKEN` or `~/.expo/state.json`. */
export function readExpoToken() {
  if (process.env.EXPO_TOKEN) {
    return { kind: "accessToken", value: process.env.EXPO_TOKEN };
  }
  const statePath = join(homedir(), ".expo", "state.json");
  if (!existsSync(statePath)) return null;
  try {
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    if (state?.auth?.sessionSecret) {
      return { kind: "sessionSecret", value: state.auth.sessionSecret };
    }
    if (state?.auth?.accessToken) {
      return { kind: "accessToken", value: state.auth.accessToken };
    }
  } catch {
    /** Ignore unreadable or malformed Expo state files. */
  }
  return null;
}

const CREATE_APP_VERSION_MUTATION = `
  mutation CreateAppVersion($appVersionInput: AppVersionInput!) {
    appVersion {
      createAppVersion(appVersionInput: $appVersionInput) {
        id
      }
    }
  }
`;

/**
 * Best effort: keeps the remote EAS version in sync with what we just built, so
 * future cloud builds / `eas build:version:get` do not fall behind the store.
 */
export async function syncRemoteVersion({
  platform,
  buildVersion,
  storeVersion,
  runtimeVersion,
  applicationIdentifier,
  projectId,
  fetchImpl = fetch,
}) {
  const token = readExpoToken();
  if (!token) {
    return { ok: false, reason: "sem token do Expo (~/.expo/state.json ou EXPO_TOKEN)" };
  }
  if (typeof runtimeVersion !== "string" || !runtimeVersion) {
    return { ok: false, reason: "runtimeVersion não é uma string fixa" };
  }

  const headers = { "Content-Type": "application/json" };
  if (token.kind === "accessToken") headers.Authorization = `Bearer ${token.value}`;
  else headers["expo-session"] = token.value;

  let response;
  try {
    response = await fetchWithRetry(
      fetchImpl,
      "https://api.expo.dev/graphql",
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          query: CREATE_APP_VERSION_MUTATION,
          variables: {
            appVersionInput: {
              appId: projectId,
              platform,
              applicationIdentifier,
              storeVersion,
              buildVersion: String(buildVersion),
              runtimeVersion,
            },
          },
        }),
      },
      { timeoutMs: 30_000, maxAttempts: 3 }
    );
  } catch (error) {
    return { ok: false, reason: `rede: ${error.message}` };
  }

  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, reason: `resposta inválida (HTTP ${response.status})` };
  }
  const errorMessage = body?.errors?.[0]?.message;
  if (!response.ok || errorMessage) {
    return {
      ok: false,
      reason: errorMessage ?? `HTTP ${response.status}`,
    };
  }
  return { ok: true, id: body?.data?.appVersion?.createAppVersion?.id ?? null };
}

/** Hint shown when the iOS distribution certificate is missing from the app's EAS credentials. */
export const IOS_CREDENTIALS_HINT =
  "O EAS não consegue reparar credenciais em modo --non-interactive. Corre `eas credentials -p ios` → " +
  'Build Credentials → "Distribution Certificate: Use an existing one for your project" e reaproveita o ' +
  "certificado da equipa; depois repete o release.";

/**
 * Localised hint for the most common EAS CLI failures.
 *
 * @param {"android" | "ios" | "ota"} platform
 * @param {string} text
 * @returns {string | undefined}
 */
export function hintForEasFailure(platform, text) {
  const output = String(text ?? "");
  if (/used its local builds|free plan|reset in/i.test(output)) {
    return "Atingiste o limite mensal de `eas upload` no plano gratuito do Expo. O release padrão já submete diretamente via `eas submit --path` sem usar essa quota.";
  }
  if (/patch-package|npm ci/i.test(output)) {
    return "Falha no `npm ci` / `patch-package` durante a build local. Confirma se `package-lock.json` e `patches/` estão sincronizados (`npm ci`).";
  }
  if (/ARCHIVE FAILED|swiftc|Exit status: 65/i.test(output)) {
    return "Erro no archive do Xcode. Tenta limpar DerivedData (`bash scripts/cleanup_xcode.sh`) e correr de novo.";
  }
  if (/version code|already been used|já .*utilizad/i.test(output)) {
    return "A loja recusou a versão. Confirma o máximo real na consola da Play Console e corre com --version-code <maior>.";
  }
  if (/Distribution Certificate is not validated|Credentials are not set up|Failed to set up credentials/i.test(output)) {
    return IOS_CREDENTIALS_HINT;
  }
  if (/credential|provisioning|keystore|certificate|Apple ID|ascApiKey|app-specific/i.test(output)) {
    return `Configura as credenciais com \`eas credentials --platform ${platform}\` e volta a tentar.`;
  }
  if (/channel|branch/i.test(output) && platform === "ota") {
    return "Confirma o canal/branch: `eas channel:list` e `eas channel:view production`. Podes forçar a branch com --ota-branch.";
  }
  if (/403|permission|service account|forbidden/i.test(output)) {
    return "Confirma o acesso da conta de serviço à app na Play Console e a Play Developer API ativa no Google Cloud.";
  }
  return undefined;
}

const IOS_CREDENTIALS_QUERY = `
  query IosBuildCredentialsByApp($appId: String!) {
    app {
      byId(appId: $appId) {
        id
        iosAppCredentials {
          id
          appleAppIdentifier {
            id
            bundleIdentifier
          }
          iosAppBuildCredentialsList {
            id
            iosDistributionType
            distributionCertificate {
              id
              serialNumber
              validityNotAfter
            }
            provisioningProfile {
              id
              status
              expiration
            }
          }
        }
      }
    }
  }
`;

function evaluateSingleTargetCredentials(credentials, distributionType, targetBundleId) {
  const lookup = { bundleIdentifier: targetBundleId ?? null, distributionType };
  const buildCredentials = (credentials.iosAppBuildCredentialsList ?? []).find(
    (entry) => entry?.iosDistributionType === distributionType
  );
  if (!buildCredentials) return { ok: false, reason: "sem-perfil", ...lookup };

  const profileStatus = buildCredentials.provisioningProfile?.status ?? null;
  const profileExpiresAt = buildCredentials.provisioningProfile?.expiration ?? null;
  const certificate = buildCredentials.distributionCertificate ?? null;
  if (!certificate) {
    return { ok: false, reason: "certificado-em-falta", profileStatus, profileExpiresAt, ...lookup };
  }

  const expiresAt = certificate.validityNotAfter ? new Date(certificate.validityNotAfter) : null;
  if (expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= Date.now()) {
    return {
      ok: false,
      reason: "certificado-expirado",
      certificate,
      profileStatus,
      profileExpiresAt,
      ...lookup,
    };
  }

  const profileExpired =
    profileExpiresAt && !Number.isNaN(new Date(profileExpiresAt).getTime())
      ? new Date(profileExpiresAt).getTime() <= Date.now()
      : false;
  if (profileExpired) {
    return {
      ok: false,
      reason: "perfil-expirado",
      certificate,
      profileStatus,
      profileExpiresAt,
      ...lookup,
    };
  }

  return { ok: true, certificate, profileStatus, profileExpiresAt, ...lookup };
}

/**
 * Evaluates the EAS GraphQL payload for a project's iOS build credentials across
 * the main bundle identifier AND any child app extensions (`bundleIdentifier.*`).
 *
 * @param {object | null} app Payload from `app { byId }`.
 * @param {{ bundleIdentifier?: string, distributionType?: string }} [options]
 * @returns {{ ok: boolean, reason?: string, certificate?: object, profileStatus?: string | null, profileExpiresAt?: string | null, bundleIdentifier?: string | null, failedTarget?: string | null, distributionType?: string }}
 */
export function evaluateIosBuildCredentials(
  app,
  { bundleIdentifier, distributionType = "APP_STORE" } = {}
) {
  const lookup = { bundleIdentifier: bundleIdentifier ?? null, distributionType };
  const allEntries = app?.iosAppCredentials ?? [];
  const mainEntry = allEntries.find(
    (entry) => !bundleIdentifier || entry?.appleAppIdentifier?.bundleIdentifier === bundleIdentifier
  );
  if (!mainEntry) return { ok: false, reason: "sem-credenciais", ...lookup };

  const mainResult = evaluateSingleTargetCredentials(mainEntry, distributionType, bundleIdentifier);
  if (!mainResult.ok) return mainResult;

  if (bundleIdentifier) {
    const extensionEntries = allEntries.filter((entry) => {
      const bid = entry?.appleAppIdentifier?.bundleIdentifier;
      return typeof bid === "string" && bid.startsWith(`${bundleIdentifier}.`);
    });
    for (const extEntry of extensionEntries) {
      const extBundleId = extEntry.appleAppIdentifier.bundleIdentifier;
      const extResult = evaluateSingleTargetCredentials(extEntry, distributionType, extBundleId);
      if (!extResult.ok && extResult.reason !== "sem-perfil") {
        return {
          ...extResult,
          bundleIdentifier,
          failedTarget: extBundleId,
        };
      }
    }
  }

  return mainResult;
}

/**
 * Read-only check of the iOS build credentials stored on the EAS servers.
 *
 * @param {{ appId?: string, bundleIdentifier?: string, distributionType?: string, fetchImpl?: typeof fetch, timeoutMs?: number }} options
 * @returns {Promise<ReturnType<typeof evaluateIosBuildCredentials> & { reason?: string }>}
 */
export async function inspectIosBuildCredentials({
  appId,
  bundleIdentifier,
  distributionType = "APP_STORE",
  fetchImpl = fetch,
  timeoutMs = 30_000,
}) {
  if (!appId) return { ok: false, reason: "sem-project-id" };

  const token = readExpoToken();
  if (!token) return { ok: false, reason: "sem-token" };

  const headers = { "Content-Type": "application/json" };
  if (token.kind === "accessToken") headers.Authorization = `Bearer ${token.value}`;
  else headers["expo-session"] = token.value;

  let response;
  try {
    response = await fetchWithRetry(
      fetchImpl,
      "https://api.expo.dev/graphql",
      {
        method: "POST",
        headers,
        body: JSON.stringify({ query: IOS_CREDENTIALS_QUERY, variables: { appId } }),
      },
      { timeoutMs, maxAttempts: 3 }
    );
  } catch (error) {
    return { ok: false, reason: `rede: ${error.message}` };
  }

  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, reason: `resposta inválida (HTTP ${response.status})` };
  }

  const errorMessage = body?.errors?.[0]?.message;
  if (!response.ok || errorMessage) {
    return { ok: false, reason: errorMessage ?? `HTTP ${response.status}` };
  }

  const app = body?.data?.app?.byId;
  if (!app) return { ok: false, reason: "app não encontrada no EAS" };

  return evaluateIosBuildCredentials(app, { bundleIdentifier, distributionType });
}

/** Returns a shallow copy of the shared EAS CLI environment variables. */
export function buildEnv() {
  return { ...EAS_ENV };
}

/**
 * Runs an EAS command with the shared environment and line streaming.
 */
export async function runEas({ cwd, args, onLine, onLog, signal, timeoutMs, env = {} }) {
  await runStreaming({
    command: "eas",
    args,
    cwd,
    env: { ...buildEnv(), ...env },
    onLine,
    onLog,
    signal,
    timeoutMs,
  });
}
