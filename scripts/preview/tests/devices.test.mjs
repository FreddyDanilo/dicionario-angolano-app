import assert from "node:assert/strict";
import test from "node:test";
import {
  DeviceError,
  parseAdbDevices,
  parseDevicectlDevices,
  parseEasAppleTeams,
  parseEasDeviceUdids,
  resolveAppleTeamId,
  selectAndroidDevice,
  selectIosDevice,
} from "../devices.mjs";

test("parseAdbDevices parses physical, emulator, unauthorized, and offline devices", () => {
  const sample = `
List of devices attached
R5CT901ABC            device usb:1-1 product:dm1qxxx model:SM_S911B device:dm1q transport_id:2
emulator-5554         device product:sdk_gphone64_arm64 model:sdk_gphone64_arm64 device:emu64a transport_id:1
XYZ123                unauthorized usb:1-2 transport_id:3
OFF999                offline usb:1-3 transport_id:4
`;
  const devices = parseAdbDevices(sample);
  assert.equal(devices.length, 4);
  assert.equal(devices[0].serial, "R5CT901ABC");
  assert.equal(devices[0].model, "SM S911B");
  assert.equal(devices[0].isEmulator, false);
  assert.equal(devices[0].ready, true);
  assert.equal(devices[1].isEmulator, true);
  assert.equal(devices[2].state, "unauthorized");
  assert.equal(devices[3].state, "offline");
});

test("selectAndroidDevice prefers physical device over emulator and surfaces unauthorized state", () => {
  const devices = parseAdbDevices(`
List of devices attached
emulator-5554 device model:Pixel_8
R5CT901ABC device model:Galaxy_S24
`);
  const chosen = selectAndroidDevice(devices);
  assert.equal(chosen.serial, "R5CT901ABC");

  const unauth = parseAdbDevices("List of devices attached\nABC123 unauthorized\n");
  assert.throws(() => selectAndroidDevice(unauth), (err) => {
    assert.ok(err instanceof DeviceError);
    assert.match(err.message, /unauthorized/i);
    assert.match(err.hint, /depuração USB/i);
    return true;
  });
});

test("parseDevicectlDevices handles Xcode 27 properties schema and legacy schema", () => {
  const jsonV5 = {
    result: {
      devices: [
        {
          identifier: "AC2670DF-64CB-5529-B789-8E9FF87418EE",
          properties: {
            hardware: {
              reality: "physical",
              udid: "00008160-001271D622800036",
              marketingName: "iPhone 18 Pro",
            },
            device: {
              name: "Freddy’s iPhone",
              osVersionNumber: "27.2.1",
              developerModeStatus: "enabled",
            },
            connection: {
              tunnelState: "connected",
              pairingState: "paired",
              transportType: "wired",
            },
          },
        },
        {
          identifier: "SIM-1",
          hardwareProperties: { reality: "simulated", udid: "SIM-UDID" },
          deviceProperties: { name: "Sim" },
          connectionProperties: { tunnelState: "available" },
        },
      ],
    },
  };

  const parsed = parseDevicectlDevices(jsonV5);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].ready, true);
  assert.equal(parsed[0].udid, "00008160-001271D622800036");
  assert.equal(parsed[1].ready, false);

  const selected = selectIosDevice(parsed);
  assert.equal(selected.identifier, "AC2670DF-64CB-5529-B789-8E9FF87418EE");
});

test("parseDevicectlDevices handles Xcode 27 jsonVersion 5 on-demand wired paired iPhone", () => {
  const realV5 = {
    result: {
      devices: [
        {
          identifier: "AC2670DF-64CB-5529-B789-8E9FF87418EE",
          properties: {
            connection: {
              pairingState: "paired",
              state: "disconnected",
              transportType: "wired",
            },
            hardware: {
              marketingName: "iPhone 18 Pro",
              reality: "physical",
              udid: "00008160-001271D622800036",
            },
            software: {
              osVersionNumber: { stringValue: "27.2.1" },
            },
            state: {
              bootState: "booted",
              developerModeStatus: { enabled: { mode: 1 } },
              name: "Freddy’s iPhone",
            },
          },
        },
        {
          identifier: "OFFLINE-IPHONE",
          properties: {
            connection: {
              pairingState: "paired",
              state: "unavailable",
            },
            hardware: {
              marketingName: "iPhone 16",
              reality: "physical",
              udid: "00008140-0000000000000001",
            },
            state: {
              name: "Offline iPhone",
            },
          },
        },
      ],
    },
  };

  const parsed = parseDevicectlDevices(realV5);
  assert.equal(parsed[0].ready, true);
  assert.equal(parsed[0].name, "Freddy’s iPhone");
  assert.equal(parsed[0].osVersion, "27.2.1");
  assert.equal(parsed[0].developerModeStatus, "enabled");
  assert.equal(parsed[0].tunnelState, "disconnected");
  assert.equal(parsed[1].ready, false);

  const selected = selectIosDevice(parsed);
  assert.equal(selected.udid, "00008160-001271D622800036");
});

test("selectIosDevice blocks when Developer Mode is disabled", () => {
  const parsed = parseDevicectlDevices({
    result: {
      devices: [
        {
          identifier: "UUID-1",
          properties: {
            hardware: { reality: "physical", udid: "UDID-1" },
            device: { name: "Test iPhone", developerModeStatus: "disabled" },
            connection: { tunnelState: "connected", pairingState: "paired" },
          },
        },
      ],
    },
  });
  assert.throws(() => selectIosDevice(parsed), (err) => {
    assert.ok(err instanceof DeviceError);
    assert.match(err.message, /Modo de Programador/i);
    return true;
  });
});

test("resolveAppleTeamId, parseEasAppleTeams, and parseEasDeviceUdids extract IDs cleanly", () => {
  assert.equal(
    resolveAppleTeamId({ appConfig: { expo: { ios: { appleTeamId: "AL973FZQKQ" } } } }),
    "AL973FZQKQ"
  );
  assert.deepEqual(
    parseEasAppleTeams("  Freddy Danilo Campos João (Individual) (AL973FZQKQ)\n"),
    ["AL973FZQKQ"]
  );
  assert.deepEqual(
    parseEasDeviceUdids("UDID             00008160-001271D622800036\nUDID             00008140-001A5932018B001C\n"),
    ["00008160-001271D622800036", "00008140-001A5932018B001C"]
  );
});
