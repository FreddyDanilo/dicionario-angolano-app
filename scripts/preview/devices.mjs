/**
 * Physical Android (`adb`) and iOS (`xcrun devicectl`) device discovery,
 * diagnostics, Apple Team resolution, and EAS UDID registration checks.
 */

import { existsSync, readFileSync } from "node:fs";
import { EAS_ENV } from "../release/eas.mjs";
import { runCapture } from "../release/proc.mjs";

/** Error raised when a target device is missing, unauthorized, or misconfigured. */
export class DeviceError extends Error {
  constructor(message, { hint } = {}) {
    super(message);
    this.name = "DeviceError";
    this.hint = hint;
  }
}

/**
 * Parses `adb devices -l` output into structured Android device entries.
 *
 * @param {string} stdout
 * @returns {Array<{ serial: string, state: string, model: string | null, product: string | null, device: string | null, isEmulator: boolean, ready: boolean }>}
 */
export function parseAdbDevices(stdout) {
  const devices = [];
  for (const rawLine of String(stdout ?? "").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("List of devices") || line.startsWith("*")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const [serial, state, ...rest] = parts;
    const props = {};
    for (const token of rest) {
      const idx = token.indexOf(":");
      if (idx > 0) props[token.slice(0, idx)] = token.slice(idx + 1);
    }
    devices.push({
      serial,
      state,
      model: props.model ? props.model.replace(/_/g, " ") : null,
      product: props.product ?? null,
      device: props.device ?? null,
      isEmulator: serial.startsWith("emulator-"),
      ready: state === "device",
    });
  }
  return devices;
}

/**
 * Lists Android devices attached via `adb devices -l`.
 *
 * @param {{ cwd?: string }} [options]
 * @returns {Promise<ReturnType<typeof parseAdbDevices>>}
 */
export async function listAndroidDevices({ cwd } = {}) {
  const result = await runCapture({
    command: "adb",
    args: ["devices", "-l"],
    cwd,
    timeoutMs: 15_000,
    allowFailure: true,
  });
  if (result.code !== 0) {
    throw new DeviceError("Não consegui listar dispositivos Android via `adb`.", {
      hint: "Confirma que Android platform-tools (`adb`) está instalado e no PATH.",
    });
  }
  return parseAdbDevices(result.stdout);
}

/**
 * Selects a ready Android device, preferring physical devices over emulators when
 * no explicit serial is provided.
 *
 * @param {ReturnType<typeof parseAdbDevices>} devices
 * @param {{ serial?: string | null }} [options]
 * @returns {ReturnType<typeof parseAdbDevices>[number]}
 */
export function selectAndroidDevice(devices, { serial = null } = {}) {
  if (serial) {
    const match = devices.find((dev) => dev.serial === serial);
    if (!match) {
      throw new DeviceError(`Dispositivo Android "${serial}" não encontrado.`, {
        hint:
          devices.length > 0
            ? `Dispositivos detetados: ${devices.map((d) => `${d.serial} (${d.state})`).join(", ")}.`
            : "Liga o Android por USB e confirma `adb devices`.",
      });
    }
    if (!match.ready) {
      throw new DeviceError(
        `Dispositivo Android "${serial}" não está pronto (estado: ${match.state}).`,
        { hint: androidStateHint(match.state) }
      );
    }
    return match;
  }

  const ready = devices.filter((dev) => dev.ready);
  if (ready.length === 0) {
    const unauthorized = devices.find((dev) => dev.state === "unauthorized");
    if (unauthorized) {
      throw new DeviceError(
        `Android ${unauthorized.serial} ligado mas não autorizado (unauthorized).`,
        { hint: androidStateHint("unauthorized") }
      );
    }
    const offline = devices.find((dev) => dev.state === "offline");
    if (offline) {
      throw new DeviceError(`Android ${offline.serial} está offline.`, {
        hint: androidStateHint("offline"),
      });
    }
    throw new DeviceError("Nenhum dispositivo Android pronto ligado por USB.", {
      hint: "Liga o Android por USB, ativa a Depuração USB e volta a tentar (ou usa --wait-device).",
    });
  }

  const physical = ready.filter((dev) => !dev.isEmulator);
  const candidates = physical.length > 0 ? physical : ready;
  if (candidates.length > 1) {
    throw new DeviceError(
      `Vários dispositivos Android prontos (${candidates.map((d) => d.serial).join(", ")}).`,
      { hint: "Escolhe um explicitamente com --android-device <serial>." }
    );
  }
  return candidates[0];
}

/**
 * Returns an actionable troubleshooting hint for a non-ready ADB device state.
 *
 * @param {string} state
 * @returns {string}
 */
export function androidStateHint(state) {
  if (state === "unauthorized") {
    return "Desbloqueia o Android e aceita o aviso 'Permitir depuração USB' no ecrã (podes usar --wait-device).";
  }
  if (state === "offline") {
    return "Corre `adb reconnect` ou desliga e volta a ligar o cabo USB.";
  }
  return "Confirma o cabo USB e a opção 'Depuração USB' em Opções de Programador.";
}

/**
 * Reads the primary CPU ABI (e.g. `arm64-v8a`) of a connected Android device.
 *
 * @param {string} serial
 * @param {{ cwd?: string }} [options]
 * @returns {Promise<string | null>}
 */
export async function getAndroidAbi(serial, { cwd } = {}) {
  const result = await runCapture({
    command: "adb",
    args: ["-s", serial, "shell", "getprop", "ro.product.cpu.abi"],
    cwd,
    timeoutMs: 10_000,
    allowFailure: true,
  });
  if (result.code !== 0) return null;
  const abi = result.stdout.trim();
  return abi || null;
}

/**
 * Normalizes `developerModeStatus` across legacy string payloads and Xcode 27+
 * object payloads (e.g. `{ enabled: { mode: 1 } }`).
 *
 * @param {unknown} raw
 * @returns {string | null}
 */
function parseDeveloperModeStatus(raw) {
  if (!raw) return null;
  if (typeof raw === "string") return raw.toLowerCase();
  if (typeof raw === "object") {
    const keys = Object.keys(raw);
    if (keys.length > 0) return keys[0].toLowerCase();
  }
  return null;
}

/**
 * Parses JSON output from `xcrun devicectl list devices --json-output -`.
 *
 * Compatible with both Xcode 27+ (`properties.hardware` / `properties.state` /
 * `properties.software` / `properties.connection`, jsonVersion 5) and legacy
 * (`hardwareProperties` / `deviceProperties` / `connectionProperties`) payloads.
 *
 * @param {string | object} rawJson
 * @returns {Array<{ identifier: string, udid: string | null, name: string, model: string | null, osVersion: string | null, reality: string, tunnelState: string, pairingState: string | null, developerModeStatus: string | null, transportType: string | null, ready: boolean }>}
 */
export function parseDevicectlDevices(rawJson) {
  const parsed = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  const list = parsed?.result?.devices ?? [];
  return list.map((dev) => {
    const hw = dev.properties?.hardware ?? dev.hardwareProperties ?? {};
    const st = dev.properties?.state ?? {};
    const sw = dev.properties?.software ?? {};
    const dp = dev.properties?.device ?? dev.deviceProperties ?? {};
    const cp = dev.properties?.connection ?? dev.connectionProperties ?? {};
    const reality = String(hw.reality ?? "unknown").toLowerCase();
    const rawTunnelState =
      cp.tunnelState ?? cp.state ?? dev.connectionProperties?.tunnelState ?? "unavailable";
    const tunnelState = String(rawTunnelState).toLowerCase();
    const pairingState = cp.pairingState ? String(cp.pairingState).toLowerCase() : null;
    const transportType = cp.transportType ? String(cp.transportType) : null;
    const transportLower = transportType ? transportType.toLowerCase() : null;
    const bootState = String(st.bootState ?? dp.bootState ?? "").toLowerCase();
    const developerModeStatus = parseDeveloperModeStatus(
      st.developerModeStatus ?? dp.developerModeStatus
    );
    const osVersionRaw = sw.osVersionNumber ?? dp.osVersionNumber ?? null;
    const osVersion =
      typeof osVersionRaw === "string"
        ? osVersionRaw
        : (osVersionRaw?.stringValue ?? null);
    const tunnelReady =
      tunnelState === "connected" ||
      tunnelState === "available" ||
      (tunnelState === "disconnected" &&
        pairingState === "paired" &&
        (transportLower === "wired" || transportLower === "localnetwork") &&
        bootState !== "shutdown");
    const ready = reality === "physical" && tunnelReady && pairingState !== "unpaired";

    return {
      identifier: dev.identifier,
      udid: hw.udid ?? null,
      name: st.name ?? dp.name ?? hw.marketingName ?? dev.identifier,
      model: hw.marketingName ?? hw.productType ?? null,
      osVersion,
      reality,
      tunnelState,
      pairingState,
      developerModeStatus,
      transportType,
      ready,
    };
  });
}

/**
 * Lists physical iOS devices known to CoreDevice via `xcrun devicectl`.
 *
 * @param {{ cwd?: string }} [options]
 * @returns {Promise<ReturnType<typeof parseDevicectlDevices>>}
 */
export async function listIosDevices({ cwd } = {}) {
  if (process.platform !== "darwin") return [];
  const result = await runCapture({
    command: "xcrun",
    args: ["devicectl", "list", "devices", "--json-output", "-"],
    cwd,
    timeoutMs: 20_000,
    allowFailure: true,
  });
  if (result.code !== 0) {
    throw new DeviceError("Não consegui listar dispositivos iOS via `xcrun devicectl`.", {
      hint: "Confirma que o Xcode está instalado e ativo (`xcode-select -p`).",
    });
  }
  const start = result.stdout.indexOf("{");
  const end = result.stdout.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new DeviceError("Resposta inesperada de `xcrun devicectl list devices`.");
  }
  return parseDevicectlDevices(result.stdout.slice(start, end + 1)).filter(
    (dev) => dev.reality === "physical"
  );
}

/**
 * Selects a connected, ready physical iOS device and validates Developer Mode.
 *
 * @param {ReturnType<typeof parseDevicectlDevices>} devices
 * @param {{ selector?: string | null }} [options]
 * @returns {ReturnType<typeof parseDevicectlDevices>[number]}
 */
export function selectIosDevice(devices, { selector = null } = {}) {
  const physical = devices.filter((dev) => dev.reality === "physical");

  if (selector) {
    const needle = selector.toLowerCase();
    const match = physical.find(
      (dev) =>
        dev.identifier?.toLowerCase() === needle ||
        dev.udid?.toLowerCase() === needle ||
        dev.name?.toLowerCase() === needle
    );
    if (!match) {
      throw new DeviceError(`Dispositivo iOS "${selector}" não encontrado.`, {
        hint:
          physical.length > 0
            ? `Dispositivos iOS conhecidos: ${physical.map((d) => `${d.name} (${d.udid ?? d.identifier}, ${d.tunnelState})`).join(", ")}.`
            : "Liga o iPhone por USB e desbloqueia-o.",
      });
    }
    assertIosDeviceReady(match);
    return match;
  }

  const ready = physical.filter((dev) => dev.ready);
  if (ready.length === 0) {
    if (physical.length > 0) {
      const first = physical[0];
      throw new DeviceError(
        `iPhone "${first.name}" encontrado mas não está acessível (estado: ${first.tunnelState}).`,
        {
          hint:
            "Liga o iPhone por cabo USB, desbloqueia o ecrã e toca em 'Confiar neste computador' (podes usar --wait-device).",
        }
      );
    }
    throw new DeviceError("Nenhum iPhone físico ligado ao computador.", {
      hint: "Liga o iPhone por USB, desbloqueia-o e confirma em `xcrun devicectl list devices`.",
    });
  }
  if (ready.length > 1) {
    throw new DeviceError(
      `Vários dispositivos iOS conectados (${ready.map((d) => `${d.name} [${d.udid ?? d.identifier}]`).join(", ")}).`,
      { hint: "Escolhe um explicitamente com --ios-device <udid|nome>." }
    );
  }
  assertIosDeviceReady(ready[0]);
  return ready[0];
}

function assertIosDeviceReady(device) {
  if (!device.ready) {
    throw new DeviceError(
      `iPhone "${device.name}" não está conectado/pronto (tunnelState: ${device.tunnelState}).`,
      {
        hint: "Liga o cabo USB, desbloqueia o iPhone e aceita 'Confiar neste computador'.",
      }
    );
  }
  if (device.developerModeStatus && device.developerModeStatus !== "enabled") {
    throw new DeviceError(
      `Modo de Programador desativado no iPhone "${device.name}" (${device.developerModeStatus}).`,
      {
        hint: "Ativa em Definições → Privacidade e Segurança → Modo de Programador e reinicia o iPhone.",
      }
    );
  }
}

/**
 * Resolves the Apple Team ID from `app.json`, `eas.json`, or `project.pbxproj`.
 *
 * @param {{ appConfig?: object, easConfig?: object, pbxprojPath?: string | null }} options
 * @returns {string | null}
 */
export function resolveAppleTeamId({ appConfig, easConfig, pbxprojPath } = {}) {
  const fromApp = appConfig?.expo?.ios?.appleTeamId;
  if (typeof fromApp === "string" && fromApp.trim()) return fromApp.trim();

  const fromEas = easConfig?.submit?.production?.ios?.appleTeamId;
  if (typeof fromEas === "string" && fromEas.trim()) return fromEas.trim();

  if (pbxprojPath && existsSync(pbxprojPath)) {
    const content = readFileSync(pbxprojPath, "utf8");
    const match = /DEVELOPMENT_TEAM\s*=\s*"?([A-Z0-9]{10})"?\s*;/.exec(content);
    if (match?.[1]) return match[1];
  }

  return null;
}

/**
 * Parses Apple Team IDs from EAS CLI output when `--apple-team-id` was omitted.
 *
 * @param {string} output
 * @returns {string[]}
 */
export function parseEasAppleTeams(output) {
  const teams = [];
  const regex = /\(([A-Z0-9]{10})\)\s*$/gm;
  let match;
  while ((match = regex.exec(String(output ?? ""))) !== null) {
    if (!teams.includes(match[1])) teams.push(match[1]);
  }
  return teams;
}

/**
 * Parses UDIDs returned by `eas device:list --non-interactive`.
 *
 * @param {string} output
 * @returns {string[]}
 */
export function parseEasDeviceUdids(output) {
  const udids = [];
  const regex = /^UDID\s+(\S+)$/gm;
  let match;
  while ((match = regex.exec(String(output ?? ""))) !== null) {
    udids.push(match[1].trim());
  }
  return udids;
}

/**
 * Checks whether a physical iPhone's UDID is already registered on EAS for Ad Hoc builds.
 *
 * @param {{ cwd: string, udid: string, appleTeamId?: string | null }} options
 * @returns {Promise<{ registered: boolean, checked: boolean, teamId: string | null, udids: string[], reason?: string }>}
 */
export async function checkIosDeviceRegistered({ cwd, udid, appleTeamId = null }) {
  if (!udid) {
    return { registered: false, checked: false, teamId: appleTeamId, udids: [], reason: "UDID indisponível" };
  }

  let teamId = appleTeamId;
  const runList = (team) =>
    runCapture({
      command: "eas",
      args: [
        "device:list",
        ...(team ? ["--apple-team-id", team] : []),
        "--non-interactive",
      ],
      cwd,
      env: EAS_ENV,
      timeoutMs: 30_000,
      allowFailure: true,
    });

  let res = await runList(teamId);
  if (res.code !== 0 && !teamId) {
    const combined = `${res.stdout}\n${res.stderr}`;
    const teams = parseEasAppleTeams(combined);
    if (teams.length === 1) {
      teamId = teams[0];
      res = await runList(teamId);
    }
  }

  if (res.code !== 0) {
    return {
      registered: false,
      checked: false,
      teamId,
      udids: [],
      reason: (res.stderr || res.stdout || "eas device:list falhou").trim().split("\n")[0],
    };
  }

  const udids = parseEasDeviceUdids(res.stdout);
  const registered = udids.some((entry) => entry.toLowerCase() === udid.toLowerCase());
  return { registered, checked: true, teamId, udids };
}

/**
 * Waits for a device to become ready (polling up to `timeoutMs`), optionally
 * running `adb reconnect` once when an Android device is offline.
 *
 * @param {object} options
 * @param {"android" | "ios"} options.platform
 * @param {string | null} [options.selector=null]
 * @param {string} [options.cwd]
 * @param {number} [options.timeoutMs=60000]
 * @param {number} [options.intervalMs=2000]
 * @param {(message: string) => void} [options.onStatus]
 * @returns {Promise<object>}
 */
export async function waitForDevice({
  platform,
  selector = null,
  cwd,
  timeoutMs = 60_000,
  intervalMs = 2_000,
  onStatus = () => {},
}) {
  const deadline = Date.now() + timeoutMs;
  let attemptedReconnect = false;
  let lastError = null;

  while (Date.now() <= deadline) {
    try {
      if (platform === "android") {
        const devices = await listAndroidDevices({ cwd });
        if (!attemptedReconnect && devices.some((d) => d.state === "offline")) {
          attemptedReconnect = true;
          onStatus("Android offline — a tentar `adb reconnect`…");
          await runCapture({ command: "adb", args: ["reconnect"], cwd, timeoutMs: 10_000, allowFailure: true });
        }
        return selectAndroidDevice(devices, { serial: selector });
      }
      const devices = await listIosDevices({ cwd });
      return selectIosDevice(devices, { selector });
    } catch (error) {
      lastError = error;
      if (Date.now() + intervalMs > deadline) break;
      onStatus(`${error.message} A aguardar ligação USB…`);
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  throw lastError;
}
