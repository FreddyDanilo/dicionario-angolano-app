/**
 * Pre-install artifact verification for local `preview` APK and IPA files.
 *
 * Validates that:
 * - Android artifacts are real APKs (never AABs).
 * - iOS artifacts embed the expected `preview` Expo Updates channel, matching
 *   `runtimeVersion`, and valid non-expired Ad Hoc / Development provisioning
 *   profiles across the main `.app` AND every extension in `PlugIns/*.appex`
 *   containing the connected iPhone's UDID.
 */

import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCapture } from "../release/proc.mjs";
import { formatBytes } from "../release/ui.mjs";

/** Error raised when a built preview artifact fails pre-install verification. */
export class ArtifactVerifyError extends Error {
  constructor(message, { hint } = {}) {
    super(message);
    this.name = "ArtifactVerifyError";
    this.hint = hint;
  }
}

/**
 * Verifies that an Android preview artifact exists, is non-empty, and is an APK.
 *
 * @param {{ apkPath: string }} options
 * @returns {Promise<{ path: string, size: number, kind: "apk" }>}
 */
export async function verifyPreviewApk({ apkPath }) {
  if (!existsSync(apkPath)) {
    throw new ArtifactVerifyError(`APK não encontrado: ${apkPath}`);
  }
  const size = statSync(apkPath).size;
  if (size < 512 * 1024) {
    throw new ArtifactVerifyError(
      `APK demasiado pequeno (${formatBytes(size)}), possivelmente corrompido: ${apkPath}`
    );
  }

  const listing = await runCapture({
    command: "unzip",
    args: ["-l", apkPath],
    timeoutMs: 30_000,
    allowFailure: true,
  });
  const entries = `${listing.stdout}\n${listing.stderr}`;
  if (/base\/manifest\/AndroidManifest\.xml/.test(entries)) {
    throw new ArtifactVerifyError(
      "O artefacto gerado é um AAB e não um APK instalável via `adb install`.",
      {
        hint: 'Confirma `"android": { "buildType": "apk" }` no perfil `preview` do `eas.json`.',
      }
    );
  }
  if (!/^\s*\d+.*\sAndroidManifest\.xml$/m.test(entries)) {
    throw new ArtifactVerifyError(`APK inválido (sem AndroidManifest.xml): ${apkPath}`);
  }

  return { path: apkPath, size, kind: "apk" };
}

/**
 * Evaluates a decoded mobileprovision JSON dictionary against expiry, profile type,
 * and an optional target iPhone UDID.
 *
 * @param {object} profile
 * @param {{ targetName: string, expectedUdid?: string | null, now?: Date }} options
 * @returns {{ targetName: string, name: string, expirationDate: string | null, provisionedDevices: string[], isExpired: boolean, isAdHocOrDev: boolean, includesUdid: boolean | null }}
 */
export function evaluateProvisioningProfile(
  profile,
  { targetName, expectedUdid = null, now = new Date() }
) {
  const name = String(profile?.Name ?? targetName);
  const expirationRaw = profile?.ExpirationDate ?? null;
  const expirationDate = expirationRaw ? new Date(expirationRaw) : null;
  const isExpired = Boolean(expirationDate && !Number.isNaN(expirationDate.getTime()) && expirationDate <= now);
  const provisionedDevices = Array.isArray(profile?.ProvisionedDevices)
    ? profile.ProvisionedDevices.map(String)
    : [];
  const isAdHocOrDev = provisionedDevices.length > 0;
  const includesUdid = expectedUdid
    ? provisionedDevices.some((u) => u.toLowerCase() === expectedUdid.toLowerCase())
    : null;

  return {
    targetName,
    name,
    expirationDate: expirationDate ? expirationDate.toISOString() : null,
    provisionedDevices,
    isExpired,
    isAdHocOrDev,
    includesUdid,
  };
}

/**
 * Decodes XML entity references inside plist text nodes.
 *
 * @param {string} value
 * @returns {string}
 */
function decodeXmlEntities(value) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/**
 * Extracts `Name`, `ExpirationDate`, and `ProvisionedDevices` directly from
 * the XML plist emitted by `security cms -D -i <profile>`.
 *
 * Avoids `plutil -convert json`, which rejects `.mobileprovision` plists because
 * they contain `<date>` and `<data>` nodes unsupported by JSON conversion.
 *
 * @param {string} xml
 * @returns {{ Name: string | null, ExpirationDate: string | null, ProvisionedDevices: string[] }}
 */
export function parseMobileProvisionXml(xml) {
  const text = String(xml ?? "");
  const nameMatch = text.match(/<key>Name<\/key>\s*<string>([\s\S]*?)<\/string>/);
  const expMatch = text.match(/<key>ExpirationDate<\/key>\s*<date>([\s\S]*?)<\/date>/);
  const devicesBlock = text.match(
    /<key>ProvisionedDevices<\/key>\s*<array>([\s\S]*?)<\/array>/
  );
  const provisionedDevices = [];
  if (devicesBlock) {
    for (const match of devicesBlock[1].matchAll(/<string>([\s\S]*?)<\/string>/g)) {
      const udid = decodeXmlEntities(match[1]).trim();
      if (udid) provisionedDevices.push(udid);
    }
  }
  return {
    Name: nameMatch ? decodeXmlEntities(nameMatch[1]).trim() : null,
    ExpirationDate: expMatch ? expMatch[1].trim() : null,
    ProvisionedDevices: provisionedDevices,
  };
}

/**
 * Decodes a `.mobileprovision` file on macOS via `security cms -D` and XML parsing.
 *
 * @param {string} profilePath
 * @returns {Promise<{ Name: string | null, ExpirationDate: string | null, ProvisionedDevices: string[] }>}
 */
async function decodeMobileProvision(profilePath) {
  const cms = await runCapture({
    command: "security",
    args: ["cms", "-D", "-i", profilePath],
    timeoutMs: 15_000,
    allowFailure: true,
  });
  if (cms.code !== 0 || !cms.stdout.trim()) {
    throw new ArtifactVerifyError(
      `Não consegui ler o provisioning profile: ${profilePath}`
    );
  }
  const parsed = parseMobileProvisionXml(cms.stdout);
  if (!parsed.Name && !parsed.ExpirationDate) {
    throw new ArtifactVerifyError(
      `Provisioning profile inválido (XML inesperado): ${profilePath}`
    );
  }
  return parsed;
}

/**
 * Decodes an `Expo.plist` file into a JSON object via `plutil`.
 *
 * @param {string} plistPath
 * @returns {Promise<object | null>}
 */
async function readExpoPlistJson(plistPath) {
  if (!existsSync(plistPath)) return null;
  const res = await runCapture({
    command: "plutil",
    args: ["-convert", "json", "-o", "-", plistPath],
    timeoutMs: 15_000,
    allowFailure: true,
  });
  if (res.code !== 0) return null;
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}

/**
 * Extracts a built `.ipa` once into a temporary directory, audits `Expo.plist`
 * (`channel` and `runtimeVersion`) and every `embedded.mobileprovision` (main `.app`
 * and all `PlugIns/*.appex`), and returns `{ appPath, cleanup, ... }` ready for
 * `xcrun devicectl device install app`.
 *
 * Caller MUST invoke `cleanup()` inside a `finally` block.
 *
 * @param {object} options
 * @param {string} options.ipaPath
 * @param {string} [options.expectedChannel="preview"]
 * @param {string | null} [options.expectedRuntimeVersion=null]
 * @param {string | null} [options.expectedUdid=null]
 * @returns {Promise<{ path: string, size: number, kind: "ipa", appPath: string, channel: string | null, runtimeVersion: string | null, targets: ReturnType<typeof evaluateProvisioningProfile>[], cleanup: () => void }>}
 */
export async function inspectPreviewIpa({
  ipaPath,
  expectedChannel = "preview",
  expectedRuntimeVersion = null,
  expectedUdid = null,
}) {
  if (!existsSync(ipaPath)) {
    throw new ArtifactVerifyError(`IPA não encontrado: ${ipaPath}`);
  }
  const size = statSync(ipaPath).size;
  if (size < 512 * 1024) {
    throw new ArtifactVerifyError(
      `IPA demasiado pequeno (${formatBytes(size)}), possivelmente corrompido: ${ipaPath}`
    );
  }

  const tempDir = mkdtempSync(join(tmpdir(), "preview-ipa-"));
  const cleanup = () => {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      /** Ignore cleanup failures on temp directories. */
    }
  };

  try {
    const unpack = await runCapture({
      command: "ditto",
      args: ["-x", "-k", ipaPath, tempDir],
      timeoutMs: 180_000,
      allowFailure: true,
    });
    if (unpack.code !== 0) {
      throw new ArtifactVerifyError("Não consegui extrair o .ipa com `ditto`.", {
        hint: (unpack.stderr || unpack.stdout || "").trim().slice(-300),
      });
    }

    const payloadDir = join(tempDir, "Payload");
    if (!existsSync(payloadDir)) {
      throw new ArtifactVerifyError("IPA inválido: pasta Payload/ ausente.");
    }
    const appEntry = readdirSync(payloadDir).find((entry) => entry.endsWith(".app"));
    if (!appEntry) {
      throw new ArtifactVerifyError("IPA inválido: nenhum bundle .app encontrado em Payload/.");
    }
    const appPath = join(payloadDir, appEntry);

    /** 1. Audit Expo.plist channel and runtimeVersion */
    const expoPlist = await readExpoPlistJson(join(appPath, "Expo.plist"));
    const channel = expoPlist?.EXUpdatesRequestHeaders?.["expo-channel-name"] ?? null;
    const runtimeVersion = expoPlist?.EXUpdatesRuntimeVersion ?? null;

    if (expectedChannel && channel !== expectedChannel) {
      throw new ArtifactVerifyError(
        `Canal Expo no IPA incorreto: esperado "${expectedChannel}", encontrado "${channel ?? "nenhum"}".`,
        {
          hint: 'Confirma `"channel": "preview"` no perfil `preview` do `eas.json`.',
        }
      );
    }
    if (expectedRuntimeVersion && runtimeVersion && runtimeVersion !== expectedRuntimeVersion) {
      throw new ArtifactVerifyError(
        `runtimeVersion no IPA (${runtimeVersion}) difere do app.json (${expectedRuntimeVersion}).`,
        {
          hint: "Sincroniza `runtimeVersion` em `app.json` e `Expo.plist` antes de compilar.",
        }
      );
    }

    /** 2. Audit embedded.mobileprovision for main app + every PlugIns/*.appex */
    const bundleDirs = [{ name: appEntry, dir: appPath }];
    const pluginsDir = join(appPath, "PlugIns");
    if (existsSync(pluginsDir)) {
      for (const entry of readdirSync(pluginsDir)) {
        if (entry.endsWith(".appex")) {
          bundleDirs.push({ name: entry, dir: join(pluginsDir, entry) });
        }
      }
    }

    const targets = [];
    for (const bundle of bundleDirs) {
      const provPath = join(bundle.dir, "embedded.mobileprovision");
      if (!existsSync(provPath)) {
        throw new ArtifactVerifyError(
          `Target "${bundle.name}" não contém embedded.mobileprovision.`
        );
      }
      const decoded = await decodeMobileProvision(provPath);
      const evaluation = evaluateProvisioningProfile(decoded, {
        targetName: bundle.name,
        expectedUdid,
      });
      targets.push(evaluation);

      if (evaluation.isExpired) {
        throw new ArtifactVerifyError(
          `Provisioning profile expirado no target "${bundle.name}" (${evaluation.expirationDate}).`,
          { hint: "Regenera as credenciais Ad Hoc com `eas credentials -p ios`." }
        );
      }
      if (!evaluation.isAdHocOrDev) {
        throw new ArtifactVerifyError(
          `Target "${bundle.name}" foi assinado com perfil App Store ("${evaluation.name}"), não instalável por USB.`,
          {
            hint: 'Confirma `"distribution": "internal"` em `eas.json` e remove `credentialsSource: "local"`.',
          }
        );
      }
      if (expectedUdid && evaluation.includesUdid === false) {
        throw new ArtifactVerifyError(
          `O UDID ${expectedUdid} não está autorizado no provisioning profile de "${bundle.name}" ("${evaluation.name}").`,
          {
            hint: "Regista o iPhone com `eas device:create` e regenera os perfis Ad Hoc com `eas credentials -p ios`.",
          }
        );
      }
    }

    return {
      path: ipaPath,
      size,
      kind: "ipa",
      appPath,
      channel,
      runtimeVersion,
      targets,
      cleanup,
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}
