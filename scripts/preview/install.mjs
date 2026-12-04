/**
 * Fault-tolerant USB installation and app launch for Android (`adb`) and iOS
 * (`xcrun devicectl`).
 */

import { runCapture, runStreaming } from "../release/proc.mjs";

/** Error raised when installing or launching a preview build on a device fails. */
export class InstallError extends Error {
  constructor(message, { hint, code, tail } = {}) {
    super(message);
    this.name = "InstallError";
    this.hint = hint;
    this.code = code;
    this.tail = tail;
  }
}

/**
 * Classifies an `adb install` failure output into a structured code and recovery hint.
 *
 * @param {string} output
 * @returns {{ signatureConflict: boolean, code: string, hint: string }}
 */
export function classifyAndroidInstallError(output) {
  const text = String(output ?? "");
  if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE|INSTALL_PARSE_FAILED_INCONSISTENT_CERTIFICATES/i.test(text)) {
    return {
      signatureConflict: true,
      code: "SIGNATURE_CONFLICT",
      hint: "A app instalada no Android tem uma assinatura diferente (ex.: Play Store ou debug). Usa `--reinstall` para desinstalar e instalar a build preview.",
    };
  }
  if (/INSTALL_FAILED_VERSION_DOWNGRADE/i.test(text)) {
    return {
      signatureConflict: true,
      code: "VERSION_DOWNGRADE",
      hint: "A versão instalada no Android é superior. Usa `--reinstall` para reinstalar de forma limpa.",
    };
  }
  if (/INSTALL_FAILED_USER_RESTRICTED/i.test(text)) {
    return {
      signatureConflict: false,
      code: "USER_RESTRICTED",
      hint: "Ativa 'Instalar via USB' nas Opções de Programador do Android (comum em Xiaomi/MIUI e Samsung) e corre `npm run preview:install -- -p android`.",
    };
  }
  if (/INSTALL_FAILED_INSUFFICIENT_STORAGE/i.test(text)) {
    return {
      signatureConflict: false,
      code: "INSUFFICIENT_STORAGE",
      hint: "Liberta espaço de armazenamento no telemóvel Android e corre `npm run preview:install -- -p android`.",
    };
  }
  if (/INSTALL_FAILED_NO_MATCHING_ABIS/i.test(text)) {
    return {
      signatureConflict: false,
      code: "ABI_MISMATCH",
      hint: "ABI incompatível com o dispositivo. Recompila com `npm run preview:android -- --universal-abi --force-build`.",
    };
  }
  return {
    signatureConflict: false,
    code: "INSTALL_FAILED",
    hint: "Confirma que o cabo USB está firme e o Android desbloqueado, depois retoma sem recompilar com `npm run preview:install -- -p android`.",
  };
}

/**
 * Classifies an `xcrun devicectl device install app` error into an actionable hint.
 *
 * @param {string} output
 * @returns {string}
 */
export function hintForIosInstallError(output) {
  const text = String(output ?? "");
  if (/locked|passcode|unlock/i.test(text)) {
    return "Desbloqueia o iPhone e corre `npm run preview:install -- -p ios` (sem recompilar).";
  }
  if (/Developer Mode/i.test(text)) {
    return "Ativa o Modo de Programador em Definições → Privacidade e Segurança → Modo de Programador.";
  }
  if (/provisioning|profile|signature|entitlement|MismatchedApplicationIdentifier/i.test(text)) {
    return "Conflito de assinatura/perfil (ex.: build da App Store/TestFlight instalada). Remove a app existente no iPhone e corre `npm run preview:install -- -p ios`.";
  }
  if (/trust|pair/i.test(text)) {
    return "Toca em 'Confiar neste computador' no iPhone e corre `npm run preview:install -- -p ios`.";
  }
  return "Confirma o cabo USB e o iPhone desbloqueado, depois retoma sem recompilar com `npm run preview:install -- -p ios`.";
}

/**
 * Installs an APK on a connected Android device via `adb install -r -d`.
 *
 * When a signature conflict is detected, automatically uninstalls the conflicting
 * package and retries if `reinstall` is true (or `confirmReinstall()` returns true).
 *
 * @param {object} options
 * @param {string} options.serial
 * @param {string} options.apkPath
 * @param {string} options.packageName
 * @param {boolean} [options.reinstall=false]
 * @param {() => Promise<boolean>} [options.confirmReinstall]
 * @param {string} [options.cwd]
 * @param {(line: string) => void} [options.onStatus]
 * @returns {Promise<{ reinstalled: boolean }>}
 */
export async function installAndroidApk({
  serial,
  apkPath,
  packageName,
  reinstall = false,
  confirmReinstall,
  cwd,
  onStatus = () => {},
}) {
  if (reinstall) {
    onStatus(`A remover instalação anterior (${packageName})…`);
    await runCapture({
      command: "adb",
      args: ["-s", serial, "uninstall", packageName],
      cwd,
      timeoutMs: 30_000,
      allowFailure: true,
    });
  }

  const installArgs = ["-s", serial, "install", "-r", "-d", apkPath];
  const res = await runCapture({
    command: "adb",
    args: installArgs,
    cwd,
    timeoutMs: 180_000,
    allowFailure: true,
  });

  if (res.code === 0) {
    return { reinstalled: reinstall };
  }

  const combined = `${res.stdout}\n${res.stderr}`;
  const classified = classifyAndroidInstallError(combined);

  if (classified.signatureConflict && !reinstall && confirmReinstall) {
    const allowed = await confirmReinstall();
    if (allowed) {
      onStatus(`Conflito de assinatura - a desinstalar ${packageName} e reinstalar…`);
      await runCapture({
        command: "adb",
        args: ["-s", serial, "uninstall", packageName],
        cwd,
        timeoutMs: 30_000,
        allowFailure: true,
      });
      const retry = await runCapture({
        command: "adb",
        args: ["-s", serial, "install", apkPath],
        cwd,
        timeoutMs: 180_000,
        allowFailure: true,
      });
      if (retry.code === 0) {
        return { reinstalled: true };
      }
      const retryOut = `${retry.stdout}\n${retry.stderr}`;
      throw new InstallError("A reinstalação do APK no Android falhou.", {
        code: "REINSTALL_FAILED",
        hint: classifyAndroidInstallError(retryOut).hint,
        tail: retryOut.split("\n").filter(Boolean).slice(-10),
      });
    }
  }

  throw new InstallError("A instalação do APK no Android falhou.", {
    code: classified.code,
    hint: classified.hint,
    tail: combined.split("\n").filter(Boolean).slice(-10),
  });
}

/**
 * Launches the installed Android app on the connected device.
 *
 * @param {{ serial: string, packageName: string, cwd?: string }} options
 * @returns {Promise<boolean>}
 */
export async function launchAndroidApp({ serial, packageName, cwd }) {
  const res = await runCapture({
    command: "adb",
    args: [
      "-s",
      serial,
      "shell",
      "monkey",
      "-p",
      packageName,
      "-c",
      "android.intent.category.LAUNCHER",
      "1",
    ],
    cwd,
    timeoutMs: 20_000,
    allowFailure: true,
  });
  return res.code === 0;
}

/**
 * Installs an extracted `.app` bundle on a connected physical iOS device via `xcrun devicectl`.
 *
 * @param {object} options
 * @param {string} options.deviceId
 * @param {string} options.appPath
 * @param {string} [options.cwd]
 * @param {(line: string) => void} [options.onLine]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<void>}
 */
export async function installIosApp({ deviceId, appPath, cwd, onLine = () => {}, signal }) {
  const lines = [];
  try {
    await runStreaming({
      command: "xcrun",
      args: ["devicectl", "device", "install", "app", "--device", deviceId, appPath],
      cwd,
      timeoutMs: 300_000,
      signal,
      onLine: (line) => {
        lines.push(line);
        onLine(line);
      },
    });
  } catch (error) {
    const joined = [...lines, ...(error.tail ?? [])].join("\n");
    throw new InstallError("A instalação no iPhone via `devicectl` falhou.", {
      code: "IOS_INSTALL_FAILED",
      hint: hintForIosInstallError(joined),
      tail: lines.slice(-12),
    });
  }
}

/**
 * Launches the installed iOS app on the connected physical iPhone via `xcrun devicectl`.
 *
 * @param {{ deviceId: string, bundleId: string, cwd?: string }} options
 * @returns {Promise<boolean>}
 */
export async function launchIosApp({ deviceId, bundleId, cwd }) {
  const res = await runCapture({
    command: "xcrun",
    args: ["devicectl", "device", "process", "launch", "--device", deviceId, bundleId],
    cwd,
    timeoutMs: 30_000,
    allowFailure: true,
  });
  return res.code === 0;
}
