/**
 * Google Play Developer API (Android Publisher v3) client used to find the
 * highest versionCode that already exists in the Play Console.
 *
 * We talk to the API directly (service account -> JWT -> OAuth token) instead of
 * adding googleapis as a dependency: this command has to stay lightweight.
 */

import { createSign } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { formatBytes } from "./ui.mjs";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_BASE = "https://androidpublisher.googleapis.com/androidpublisher/v3";
const UPLOAD_BASE = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3";
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const RETRYABLE_PLAY_STATUS = new Set([429, 500, 502, 503, 504]);

/** Error raised when Google Play Developer API authentication or requests fail. */
export class PlayError extends Error {
  constructor(message, { cause, hint } = {}) {
    super(message);
    this.name = "PlayError";
    this.hint = hint;
    this.cause = cause;
  }
}

let cachedToken = null;

function base64url(input) {
  return Buffer.from(input).toString("base64url");
}

function readServiceAccount(path) {
  if (!existsSync(path)) {
    throw new PlayError(`Chave de serviço não encontrada: ${path}`, {
      hint: "Confirma o caminho em eas.json (submit.production.android.serviceAccountKeyPath).",
    });
  }
  let account;
  try {
    account = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new PlayError(`Chave de serviço inválida (${path}): ${error.message}`);
  }
  if (!account.client_email || !account.private_key) {
    throw new PlayError(
      `A chave ${path} não parece uma conta de serviço (falta client_email/private_key).`
    );
  }
  return account;
}

async function fetchJson(url, options, timeoutMs = 25_000, maxAttempts = 3) {
  let response;
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
      if (attempt < maxAttempts && RETRYABLE_PLAY_STATUS.has(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
        continue;
      }
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
        continue;
      }
    }
  }
  if (lastError) {
    throw new PlayError(`Falha de rede ao contactar a Google Play API: ${lastError.message}`, {
      cause: lastError,
    });
  }
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { response, body };
}

async function getAccessToken(account) {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: account.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${claims}`;
  let signature;
  try {
    signature = createSign("RSA-SHA256")
      .update(unsigned)
      .sign(account.private_key)
      .toString("base64url");
  } catch (error) {
    throw new PlayError(`Não consegui assinar o JWT com a chave da conta de serviço: ${error.message}`);
  }

  const { response, body } = await fetchJson(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });

  if (!response.ok || !body?.access_token) {
    throw new PlayError(
      `A Google recusou a autenticação da conta de serviço (HTTP ${response.status}).`,
      {
        hint:
          body?.error_description ??
          "Verifica se a conta de serviço ainda está autorizada na Play Console (Users and permissions).",
      }
    );
  }

  cachedToken = {
    value: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
  return cachedToken.value;
}

async function googleRequest(url, token, options = {}) {
  const { response, body } = await fetchJson(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  return { response, body };
}

/**
 * Queries the Google Play Developer API for all uploaded bundles, APKs, and
 * track releases to determine the highest existing `versionCode`.
 *
 * @param {object} options
 * @param {string} options.keyPath
 * @param {string} options.packageName
 * @returns {Promise<{packageName:string, maxVersionCode:number, bundles:number[], apks:number[], tracks:Array<{track:string, versionCodes:number[]}>}>}
 */
export async function readPlayState({ keyPath, packageName }) {
  if (!packageName) {
    throw new PlayError(
      "app.json não define `expo.android.package`; não sei que aplicação consultar na Play Store."
    );
  }
  const account = readServiceAccount(keyPath);
  const token = await getAccessToken(account);
  const base = `${API_BASE}/applications/${encodeURIComponent(packageName)}`;

  const edit = await googleRequest(`${base}/edits`, token, {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (!edit.response.ok || !edit.body?.id) {
    const message = edit.body?.error?.message ?? `HTTP ${edit.response.status}`;
    throw new PlayError(`Não consegui abrir um edit na Play Console: ${message}`, {
      hint:
        edit.response.status === 403 || edit.response.status === 401
          ? "A conta de serviço precisa de acesso à app na Play Console (Users and permissions) e a Play Developer API ativa no Google Cloud."
          : undefined,
    });
  }
  const editId = edit.body.id;

  try {
    const bundles = await listVersionCodes({ base, editId, token, kind: "bundles" });
    const apks = await listVersionCodes({ base, editId, token, kind: "apks" });

    const tracksResult = await googleRequest(`${base}/edits/${editId}/tracks`, token);
    const tracks = [];
    if (tracksResult.response.ok) {
      for (const track of tracksResult.body?.tracks ?? []) {
        const versionCodes = (track.releases ?? [])
          .flatMap((release) => release.versionCodes ?? [])
          .map((value) => Number(value))
          .filter((value) => Number.isInteger(value));
        tracks.push({ track: track.track, versionCodes });
      }
    }

    const allCodes = [
      ...bundles,
      ...apks,
      ...tracks.flatMap((track) => track.versionCodes),
    ];
    const maxVersionCode = allCodes.reduce((max, value) => Math.max(max, value), 0);
    return {
      packageName,
      maxVersionCode,
      bundles: [...new Set(bundles)].sort((a, b) => a - b),
      apks: [...new Set(apks)].sort((a, b) => a - b),
      tracks,
    };
  } finally {
    /** Edits are transactional; delete the edit so it does not block subsequent requests. */
    await googleRequest(`${base}/edits/${editId}`, token, { method: "DELETE" }).catch(
      () => undefined
    );
  }
}

async function listVersionCodes({ base, editId, token, kind }) {
  const codes = [];
  let pageToken = "";
  for (let page = 0; page < 30; page++) {
    const query = pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : "";
    const result = await googleRequest(`${base}/edits/${editId}/${kind}${query}`, token);
    if (!result.response.ok) {
      throw new PlayError(
        `Não consegui listar ${kind} da Play Store: ${
          result.body?.error?.message ?? `HTTP ${result.response.status}`
        }`
      );
    }
    const items = kind === "bundles" ? result.body?.bundles : result.body?.apks;
    for (const item of items ?? []) {
      if (Number.isInteger(item.versionCode)) codes.push(item.versionCode);
    }
    pageToken = result.body?.nextPageToken ?? "";
    if (!pageToken) break;
  }
  return codes;
}

/**
 * Uploads an `.aab` bundle directly to Google Play Developer API v3, attaches
 * localized release notes, assigns it to the target track with `status`
 * (`"completed"` for automatic review or `"draft"` to pause for manual edits),
 * and commits the transactional edit.
 *
 * @param {{
 *   keyPath: string,
 *   packageName: string,
 *   aabPath: string,
 *   track?: string,
 *   releaseStatus?: "completed" | "draft",
 *   releaseNotes?: Array<{ language: string, text: string }>,
 *   releaseName?: string,
 *   onProgress?: (fraction: number, note: string) => void,
 * }} params
 * @returns {Promise<{ versionCode: number, track: string, status: string, languages: string[] }>}
 */
export async function publishPlayRelease({
  keyPath,
  packageName,
  aabPath,
  track = "production",
  releaseStatus = "completed",
  releaseNotes = [],
  releaseName,
  onProgress = () => {},
}) {
  if (!packageName) {
    throw new PlayError("app.json não define `expo.android.package` para submissão à Google Play.");
  }
  if (!existsSync(aabPath)) {
    throw new PlayError(`Artefacto Android (.aab) não encontrado: ${aabPath}`);
  }
  const account = readServiceAccount(keyPath);
  const token = await getAccessToken(account);
  const encodedPkg = encodeURIComponent(packageName);
  const base = `${API_BASE}/applications/${encodedPkg}`;
  const uploadBase = `${UPLOAD_BASE}/applications/${encodedPkg}`;

  onProgress(0.15, "android: a abrir edit na Google Play…");
  const edit = await googleRequest(`${base}/edits`, token, {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (!edit.response.ok || !edit.body?.id) {
    const message = edit.body?.error?.message ?? `HTTP ${edit.response.status}`;
    throw new PlayError(`Não consegui abrir um edit na Play Console: ${message}`, {
      hint:
        edit.response.status === 403 || edit.response.status === 401
          ? "A conta de serviço precisa de acesso à app na Play Console (Users and permissions) e a Play Developer API ativa no Google Cloud."
          : undefined,
    });
  }
  const editId = edit.body.id;
  let committed = false;

  try {
    const aabSize = formatBytes(statSync(aabPath).size);
    onProgress(0.35, `android: a enviar .aab (${aabSize}) para a Google Play…`);
    const bundleBytes = readFileSync(aabPath);
    const upload = await fetchJson(
      `${uploadBase}/edits/${editId}/bundles?uploadType=media`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream",
        },
        body: bundleBytes,
      },
      10 * 60_000
    );
    if (!upload.response.ok || !upload.body?.versionCode) {
      const message = upload.body?.error?.message ?? `HTTP ${upload.response.status}`;
      throw new PlayError(`Falha ao enviar o .aab para a Google Play: ${message}`);
    }
    const versionCode = Number(upload.body.versionCode);

    onProgress(
      0.75,
      `android: a configurar track ${track} (${releaseStatus === "draft" ? "rascunho" : "revisão"}) e novidades…`
    );
    const releaseEntry = {
      ...(releaseName ? { name: releaseName } : {}),
      versionCodes: [String(versionCode)],
      status: releaseStatus,
      ...(releaseNotes.length > 0 ? { releaseNotes } : {}),
    };
    const trackUpdate = await googleRequest(
      `${base}/edits/${editId}/tracks/${encodeURIComponent(track)}`,
      token,
      {
        method: "PUT",
        body: JSON.stringify({
          track,
          releases: [releaseEntry],
        }),
      }
    );
    if (!trackUpdate.response.ok) {
      const message = trackUpdate.body?.error?.message ?? `HTTP ${trackUpdate.response.status}`;
      throw new PlayError(`Não consegui atualizar a track "${track}" na Google Play: ${message}`);
    }

    onProgress(0.9, "android: a confirmar publicação na Google Play…");
    let commit = await googleRequest(`${base}/edits/${editId}:commit`, token, {
      method: "POST",
    });
    if (
      !commit.response.ok &&
      releaseStatus === "draft" &&
      /changesNotSentForReview/i.test(String(commit.body?.error?.message ?? ""))
    ) {
      commit = await googleRequest(
        `${base}/edits/${editId}:commit?changesNotSentForReview=true`,
        token,
        { method: "POST" }
      );
    }
    if (!commit.response.ok) {
      const message = commit.body?.error?.message ?? `HTTP ${commit.response.status}`;
      throw new PlayError(`Não consegui confirmar o edit na Google Play: ${message}`);
    }
    committed = true;
    onProgress(
      1,
      releaseStatus === "draft"
        ? `android guardado em rascunho (track ${track})`
        : `android submetido para revisão (track ${track})`
    );
    return {
      versionCode,
      track,
      status: releaseStatus,
      languages: releaseNotes.map((entry) => entry.language),
    };
  } finally {
    if (!committed) {
      await googleRequest(`${base}/edits/${editId}`, token, { method: "DELETE" }).catch(
        () => undefined
      );
    }
  }
}

/**
 * Formats a concise single-line summary of the Play Store version state.
 *
 * @param {{ maxVersionCode: number, bundles: number[], apks?: number[], tracks: Array<{ track: string, versionCodes: number[] }> }} state
 * @returns {string}
 */
export function describePlayState(state) {
  const tracks = state.tracks
    .filter((track) => track.versionCodes.length > 0)
    .map((track) => `${track.track}: ${track.versionCodes.join(", ")}`)
    .join(" | ");
  const legacy = state.apks?.length ? ` · apks: ${state.apks.join(", ")}` : "";
  return `máximo=${state.maxVersionCode}${
    state.bundles.length ? ` (bundles: ${state.bundles.join(", ")})` : " (sem bundles)"
  }${legacy}${tracks ? ` · ${tracks}` : ""}`;
}
