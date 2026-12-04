/**
 * Apple App Store Connect API v1 client for automated release finalization:
 * waiting for build processing, creating/updating the App Store version,
 * filling localized "What's New" (`whatsNew`), attaching the build, and either
 * leaving the version in draft (`--draft`) or submitting it for App Review.
 *
 * Zero external dependencies: signs ES256 JWTs with `node:crypto` directly.
 */

import { sign } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { percentFromLine } from "./builds.mjs";
import { pickNoteForLocale } from "./notes.mjs";
import { runStreaming } from "./proc.mjs";

const ASC_API_BASE = "https://api.appstoreconnect.apple.com/v1";

/** Error raised when App Store Connect API authentication or requests fail. */
export class AppStoreError extends Error {
  constructor(message, { hint, status } = {}) {
    super(message);
    this.name = "AppStoreError";
    this.hint = hint;
    this.status = status;
  }
}

/**
 * Discovers App Store Connect API credentials (`.p8` private key, Key ID, and
 * Issuer ID) from environment variables, project-local credentials, or the
 * shared user config at `~/.config/apple-release/asc-api-key.json`.
 *
 * @param {{ root: string, env?: NodeJS.ProcessEnv, homeDir?: string }} options
 * @returns {{ keyId: string, issuerId: string, privateKey: string, privateKeyPath: string | null, source: string } | null}
 */
export function findAscCredentials({ root, env = process.env, homeDir = homedir() }) {
  if (env.ASC_KEY_ID && env.ASC_ISSUER_ID && (env.ASC_PRIVATE_KEY || env.ASC_PRIVATE_KEY_PATH)) {
    const privateKeyPath = env.ASC_PRIVATE_KEY ? null : env.ASC_PRIVATE_KEY_PATH;
    const privateKey = env.ASC_PRIVATE_KEY
      ? env.ASC_PRIVATE_KEY.replace(/\\n/g, "\n")
      : readPrivateKey(env.ASC_PRIVATE_KEY_PATH);
    return {
      keyId: env.ASC_KEY_ID.trim(),
      issuerId: env.ASC_ISSUER_ID.trim(),
      privateKey,
      privateKeyPath,
      source: "variáveis de ambiente (ASC_*)",
    };
  }

  const candidates = [
    join(root, "credentials", "ios", "asc-api-key.json"),
    join(homeDir, ".config", "apple-release", "asc-api-key.json"),
  ];

  for (const configPath of candidates) {
    if (!existsSync(configPath)) continue;
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(configPath, "utf8"));
    } catch (error) {
      throw new AppStoreError(`Ficheiro ASC inválido (${configPath}): ${error.message}`);
    }
    const keyId = String(parsed?.keyId ?? "").trim();
    const issuerId = String(parsed?.issuerId ?? "").trim();
    const rawKeyPath = String(parsed?.privateKeyPath ?? "").trim();
    if (!keyId || !issuerId || !rawKeyPath) {
      throw new AppStoreError(
        `O ficheiro ${configPath} precisa de "keyId", "issuerId" e "privateKeyPath".`
      );
    }
    const keyPath = isAbsolute(rawKeyPath)
      ? rawKeyPath
      : resolve(dirname(configPath), rawKeyPath);
    const privateKey = readPrivateKey(keyPath);
    return { keyId, issuerId, privateKey, privateKeyPath: keyPath, source: configPath };
  }

  return null;
}

function readPrivateKey(keyPath) {
  if (!existsSync(keyPath)) {
    throw new AppStoreError(`Chave privada App Store Connect (.p8) não encontrada: ${keyPath}`, {
      hint: "Confirma o caminho em asc-api-key.json (campo privateKeyPath).",
    });
  }
  return readFileSync(keyPath, "utf8");
}

function base64url(input) {
  return Buffer.from(input).toString("base64url");
}

/**
 * Generates a short-lived ES256 JWT token for App Store Connect API requests.
 *
 * @param {{ keyId: string, issuerId: string, privateKey: string, nowSeconds?: number }} params
 * @returns {string}
 */
export function createAscJwt({
  keyId,
  issuerId,
  privateKey,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  const header = base64url(JSON.stringify({ alg: "ES256", kid: keyId, typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: issuerId,
      iat: nowSeconds,
      exp: nowSeconds + 1200,
      aud: "appstoreconnect-v1",
    })
  );
  const unsigned = `${header}.${payload}`;
  let signature;
  try {
    signature = sign("sha256", Buffer.from(unsigned), {
      key: privateKey,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
  } catch (error) {
    throw new AppStoreError(
      `Não consegui assinar o JWT da App Store Connect API com a chave .p8: ${error.message}`,
      { hint: "Confirma se o ficheiro .p8 é uma chave privada ECDSA válida da App Store Connect API." }
    );
  }
  return `${unsigned}.${signature}`;
}

async function ascRequest({
  path,
  method = "GET",
  body,
  credentials,
  fetchImpl = fetch,
  timeoutMs = 30_000,
}) {
  const token = createAscJwt(credentials);
  const url = path.startsWith("http") ? path : `${ASC_API_BASE}${path}`;
  let response;
  try {
    response = await fetchImpl(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new AppStoreError(`Falha de rede na App Store Connect API: ${error.message}`);
  }
  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }
  return { response, json };
}

function formatAscError(json, status) {
  const first = json?.errors?.[0];
  if (first) {
    return `${first.title ?? "Erro"}${first.detail ? `: ${first.detail}` : ""} (HTTP ${status})`;
  }
  return `HTTP ${status}`;
}

function defaultSleep(ms, signal) {
  return new Promise((resolvePromise, rejectPromise) => {
    if (signal?.aborted) {
      rejectPromise(new AppStoreError("Operação cancelada."));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolvePromise();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      rejectPromise(new AppStoreError("Operação cancelada."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Uploads an `.ipa` directly from macOS to App Store Connect via `xcrun altool`,
 * bypassing Expo's EAS Submit cloud queue.
 *
 * @param {{
 *   ipaPath: string,
 *   credentials: { keyId: string, issuerId: string, privateKey: string, privateKeyPath?: string | null },
 *   cwd?: string,
 *   signal?: AbortSignal,
 *   timeoutMs?: number,
 *   onProgress?: (fraction: number, note: string) => void,
 *   onLog?: (line: string) => void,
 *   runStreamingImpl?: typeof runStreaming,
 * }} params
 * @returns {Promise<{ deliveryId: string | null }>}
 */
export async function uploadIosBinary({
  ipaPath,
  credentials,
  cwd = process.cwd(),
  signal,
  timeoutMs = 15 * 60_000,
  onProgress = () => {},
  onLog = () => {},
  runStreamingImpl = runStreaming,
}) {
  if (!ipaPath || !existsSync(ipaPath)) {
    throw new AppStoreError(`Artefacto iOS (.ipa) não encontrado: ${ipaPath}`);
  }
  if (!credentials?.keyId || !credentials?.issuerId || !credentials?.privateKey) {
    throw new AppStoreError(
      "Credenciais da App Store Connect API incompletas para envio direto do .ipa."
    );
  }

  let tempKeyDir = null;
  let keyPath =
    credentials.privateKeyPath && existsSync(credentials.privateKeyPath)
      ? credentials.privateKeyPath
      : null;

  if (!keyPath) {
    tempKeyDir = mkdtempSync(join(tmpdir(), "asc-p8-"));
    keyPath = join(tempKeyDir, `AuthKey_${credentials.keyId}.p8`);
    writeFileSync(keyPath, credentials.privateKey, { encoding: "utf8", mode: 0o600 });
  }

  let output = "";
  onProgress(0.05, "a enviar .ipa diretamente à Apple (altool)…");

  try {
    await runStreamingImpl({
      command: "xcrun",
      args: [
        "altool",
        "--upload-package",
        ipaPath,
        "--api-key",
        credentials.keyId,
        "--api-issuer",
        credentials.issuerId,
        "--p8-file-path",
        keyPath,
        "--show-progress",
      ],
      cwd,
      env: {
        API_PRIVATE_KEYS_DIR: dirname(keyPath),
      },
      signal,
      timeoutMs,
      onLog,
      onLine: (line) => {
        output += `${line}\n`;
        const percent = percentFromLine(line);
        if (percent !== null) {
          onProgress(0.08 + Math.min(0.45, percent * 0.45), "a enviar .ipa à Apple…");
        } else if (/Analyzing|Validating/i.test(line)) {
          onProgress(0.12, "a analisar .ipa antes do envio…");
        } else if (/Uploading|Transferring/i.test(line)) {
          onProgress(0.28, "a transferir .ipa para a Apple…");
        } else if (/UPLOAD SUCCEEDED|No errors uploading/i.test(line)) {
          onProgress(0.55, ".ipa enviado à Apple");
        }
      },
    });
  } catch (error) {
    const tail = error.tail ?? [];
    const detail = tail.slice(-4).join(" · ") || error.message;
    throw new AppStoreError(`Falha ao enviar .ipa diretamente à Apple: ${detail}`, {
      hint:
        "Confirma que a chave .p8 em ~/.config/apple-release/ tem permissão App Manager / Admin e que o Xcode está atualizado.",
    });
  } finally {
    if (tempKeyDir) {
      rmSync(tempKeyDir, { recursive: true, force: true });
    }
  }

  const deliveryId =
    /delivery-uuid['":\s=]+([0-9a-f-]{36})/i.exec(output)?.[1] ??
    /Delivery UUID:\s*([0-9a-f-]{36})/i.exec(output)?.[1] ??
    null;
  onProgress(0.55, ".ipa enviado à Apple");
  return { deliveryId };
}

/**
 * Waits for the uploaded build to finish processing in App Store Connect,
 * creates/reuses the iOS App Store version, updates localized `whatsNew`,
 * attaches the build, and either stops in draft (`draft: true`) or submits the
 * version directly to App Review (`draft: false`).
 *
 * @param {{
 *   credentials: { keyId: string, issuerId: string, privateKey: string },
 *   ascAppId: string,
 *   versionName: string,
 *   buildNumber: number | string,
 *   notesMap: Record<string, string>,
 *   defaultLocale?: string,
 *   draft?: boolean,
 *   signal?: AbortSignal,
 *   onProgress?: (fraction: number, note: string) => void,
 *   fetchImpl?: typeof fetch,
 *   sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>,
 *   pollIntervalMs?: number,
 *   maxWaitMs?: number,
 * }} params
 */
export async function submitAppStoreRelease({
  credentials,
  ascAppId,
  versionName,
  buildNumber,
  notesMap,
  defaultLocale,
  draft = false,
  signal,
  onProgress = () => {},
  fetchImpl = fetch,
  sleepImpl = defaultSleep,
  pollIntervalMs = 15_000,
  maxWaitMs = 20 * 60_000,
}) {
  if (!ascAppId) {
    throw new AppStoreError("eas.json não define `submit.<perfil>.ios.ascAppId`.");
  }

  const targetBuild = String(buildNumber);
  const startedAt = Date.now();
  let build = null;

  onProgress(0.6, `a aguardar processamento do .ipa (build ${targetBuild}) na Apple…`);

  while (Date.now() - startedAt <= maxWaitMs) {
    if (signal?.aborted) throw new AppStoreError("Operação cancelada.");
    const query =
      `/builds?filter[app]=${encodeURIComponent(ascAppId)}` +
      `&filter[version]=${encodeURIComponent(targetBuild)}&sort=-uploadedDate&limit=5`;
    const { response, json } = await ascRequest({ path: query, credentials, fetchImpl });
    if (!response.ok) {
      throw new AppStoreError(
        `Não consegui consultar builds no App Store Connect: ${formatAscError(json, response.status)}`,
        { status: response.status }
      );
    }
    const candidate = (json?.data ?? []).find(
      (item) => String(item?.attributes?.version) === targetBuild
    );
    const state = candidate?.attributes?.processingState;
    if (state === "VALID") {
      build = candidate;
      break;
    }
    if (state === "INVALID" || state === "FAILED") {
      throw new AppStoreError(
        `O build iOS ${targetBuild} foi marcado como ${state} pelo App Store Connect.`,
        { hint: "Verifica o email da Apple / App Store Connect para detalhes (ex.: ITMS-90683)." }
      );
    }
    const waitedMin = Math.floor((Date.now() - startedAt) / 60_000);
    const pollFraction = Math.min(0.8, 0.62 + (waitedMin / 10) * 0.16);
    onProgress(
      pollFraction,
      `build ${targetBuild} a processar .ipa na Apple (${state ?? "aguardar"} · ${waitedMin}m)…`
    );
    await sleepImpl(pollIntervalMs, signal);
  }

  if (!build) {
    throw new AppStoreError(
      `Timeout a aguardar processamento do build iOS ${targetBuild} no App Store Connect.`,
      { hint: "O .ipa já foi enviado; confirma o estado no App Store Connect." }
    );
  }

  onProgress(0.84, `a preparar versão ${versionName} no App Store Connect…`);
  const editableStates =
    "PREPARE_FOR_SUBMISSION,DEVELOPER_REJECTED,REJECTED,METADATA_REJECTED,INVALID_BINARY";
  const versionsRes = await ascRequest({
    path: `/apps/${encodeURIComponent(ascAppId)}/appStoreVersions?filter[platform]=IOS&filter[appStoreState]=${editableStates}&limit=5`,
    credentials,
    fetchImpl,
  });
  if (!versionsRes.response.ok) {
    throw new AppStoreError(
      `Não consegui consultar versões no App Store Connect: ${formatAscError(versionsRes.json, versionsRes.response.status)}`,
      { status: versionsRes.response.status }
    );
  }

  let version = versionsRes.json?.data?.[0] ?? null;
  if (version) {
    if (version.attributes?.versionString !== versionName) {
      const patchVer = await ascRequest({
        path: `/appStoreVersions/${encodeURIComponent(version.id)}`,
        method: "PATCH",
        credentials,
        fetchImpl,
        body: {
          data: {
            type: "appStoreVersions",
            id: version.id,
            attributes: { versionString: versionName },
          },
        },
      });
      if (!patchVer.response.ok) {
        throw new AppStoreError(
          `Não consegui atualizar a versão para ${versionName}: ${formatAscError(patchVer.json, patchVer.response.status)}`,
          { status: patchVer.response.status }
        );
      }
      version = patchVer.json?.data ?? version;
    }
  } else {
    const createVer = await ascRequest({
      path: "/appStoreVersions",
      method: "POST",
      credentials,
      fetchImpl,
      body: {
        data: {
          type: "appStoreVersions",
          attributes: {
            platform: "IOS",
            versionString: versionName,
            releaseType: "AFTER_APPROVAL",
          },
          relationships: {
            app: { data: { type: "apps", id: ascAppId } },
          },
        },
      },
    });
    if (!createVer.response.ok || !createVer.json?.data?.id) {
      throw new AppStoreError(
        `Não consegui criar a versão ${versionName} no App Store Connect: ${formatAscError(createVer.json, createVer.response.status)}`,
        { status: createVer.response.status }
      );
    }
    version = createVer.json.data;
  }

  onProgress(0.93, `ios: a preencher novidades (whatsNew)…`);
  const locRes = await ascRequest({
    path: `/appStoreVersions/${encodeURIComponent(version.id)}/appStoreVersionLocalizations?limit=50`,
    credentials,
    fetchImpl,
  });
  if (!locRes.response.ok) {
    throw new AppStoreError(
      `Não consegui listar localizações da versão iOS: ${formatAscError(locRes.json, locRes.response.status)}`,
      { status: locRes.response.status }
    );
  }

  const updatedLocales = [];
  for (const loc of locRes.json?.data ?? []) {
    const locale = loc.attributes?.locale;
    if (!locale) continue;
    const text = pickNoteForLocale(notesMap, locale, defaultLocale);
    if (!text) continue;
    const patchLoc = await ascRequest({
      path: `/appStoreVersionLocalizations/${encodeURIComponent(loc.id)}`,
      method: "PATCH",
      credentials,
      fetchImpl,
      body: {
        data: {
          type: "appStoreVersionLocalizations",
          id: loc.id,
          attributes: { whatsNew: text },
        },
      },
    });
    if (!patchLoc.response.ok) {
      const detail = formatAscError(patchLoc.json, patchLoc.response.status);
      /** Apple disallows `whatsNew` on the very first published version of a brand-new app. */
      if (/whatsNew/i.test(detail) && (patchLoc.response.status === 409 || patchLoc.response.status === 422)) {
        continue;
      }
      throw new AppStoreError(
        `Não consegui atualizar novidades (${locale}) no App Store Connect: ${detail}`,
        { status: patchLoc.response.status }
      );
    }
    updatedLocales.push(locale);
  }

  onProgress(0.95, `ios: a associar build ${targetBuild} à versão ${versionName}…`);
  const attachRes = await ascRequest({
    path: `/appStoreVersions/${encodeURIComponent(version.id)}/relationships/build`,
    method: "PATCH",
    credentials,
    fetchImpl,
    body: {
      data: { type: "builds", id: build.id },
    },
  });
  if (!attachRes.response.ok) {
    throw new AppStoreError(
      `Não consegui associar o build ${targetBuild} à versão ${versionName}: ${formatAscError(attachRes.json, attachRes.response.status)}`,
      { status: attachRes.response.status }
    );
  }

  const appStoreUrl = `https://appstoreconnect.apple.com/apps/${ascAppId}/appstore/ios/version/inflight`;

  if (draft) {
    onProgress(1, `ios guardado em rascunho (${versionName} · build ${targetBuild})`);
    return {
      versionId: version.id,
      buildId: build.id,
      status: "draft",
      locales: updatedLocales,
      url: appStoreUrl,
    };
  }

  onProgress(0.97, `ios: a enviar versão ${versionName} para revisão da Apple…`);
  const openSubsRes = await ascRequest({
    path: `/apps/${encodeURIComponent(ascAppId)}/reviewSubmissions?filter[platform]=IOS&filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES&limit=5`,
    credentials,
    fetchImpl,
  });
  let submissionId = openSubsRes.response.ok ? openSubsRes.json?.data?.[0]?.id ?? null : null;

  if (!submissionId) {
    const createSub = await ascRequest({
      path: "/reviewSubmissions",
      method: "POST",
      credentials,
      fetchImpl,
      body: {
        data: {
          type: "reviewSubmissions",
          attributes: { platform: "IOS" },
          relationships: {
            app: { data: { type: "apps", id: ascAppId } },
          },
        },
      },
    });
    if (!createSub.response.ok || !createSub.json?.data?.id) {
      throw new AppStoreError(
        `Não consegui criar submissão de revisão na Apple: ${formatAscError(createSub.json, createSub.response.status)}`,
        { status: createSub.response.status }
      );
    }
    submissionId = createSub.json.data.id;
  }

  const addItem = await ascRequest({
    path: "/reviewSubmissionItems",
    method: "POST",
    credentials,
    fetchImpl,
    body: {
      data: {
        type: "reviewSubmissionItems",
        relationships: {
          reviewSubmission: { data: { type: "reviewSubmissions", id: submissionId } },
          appStoreVersion: { data: { type: "appStoreVersions", id: version.id } },
        },
      },
    },
  });
  if (!addItem.response.ok && addItem.response.status !== 409) {
    throw new AppStoreError(
      `Não consegui associar a versão à submissão de revisão: ${formatAscError(addItem.json, addItem.response.status)}`,
      { status: addItem.response.status }
    );
  }

  const confirmSub = await ascRequest({
    path: `/reviewSubmissions/${encodeURIComponent(submissionId)}`,
    method: "PATCH",
    credentials,
    fetchImpl,
    body: {
      data: {
        type: "reviewSubmissions",
        id: submissionId,
        attributes: { submitted: true },
      },
    },
  });
  if (!confirmSub.response.ok) {
    throw new AppStoreError(
      `Não consegui enviar para revisão da Apple: ${formatAscError(confirmSub.json, confirmSub.response.status)}`,
      {
        status: confirmSub.response.status,
        hint: `A versão ${versionName} já tem o build ${targetBuild} e as novidades preenchidas - confirma no App Store Connect: ${appStoreUrl}`,
      }
    );
  }

  onProgress(1, `ios submetido para revisão (${versionName} · build ${targetBuild})`);
  return {
    versionId: version.id,
    buildId: build.id,
    reviewSubmissionId: submissionId,
    status: "in_review",
    locales: updatedLocales,
    url: appStoreUrl,
  };
}
