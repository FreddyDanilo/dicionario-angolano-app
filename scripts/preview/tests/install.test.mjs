import assert from "node:assert/strict";
import test from "node:test";
import { classifyAndroidInstallError, hintForIosInstallError } from "../install.mjs";

test("classifyAndroidInstallError detects signature conflict, downgrade, user restriction, and ABI mismatch", () => {
  const sig = classifyAndroidInstallError(
    "adb: failed to install app.apk: Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package signatures do not match]"
  );
  assert.equal(sig.signatureConflict, true);
  assert.equal(sig.code, "SIGNATURE_CONFLICT");
  assert.match(sig.hint, /--reinstall/);

  const downgrade = classifyAndroidInstallError("Failure [INSTALL_FAILED_VERSION_DOWNGRADE]");
  assert.equal(downgrade.signatureConflict, true);
  assert.equal(downgrade.code, "VERSION_DOWNGRADE");

  const restricted = classifyAndroidInstallError("Failure [INSTALL_FAILED_USER_RESTRICTED]");
  assert.equal(restricted.signatureConflict, false);
  assert.equal(restricted.code, "USER_RESTRICTED");
  assert.match(restricted.hint, /Instalar via USB/);

  const abi = classifyAndroidInstallError("Failure [INSTALL_FAILED_NO_MATCHING_ABIS]");
  assert.equal(abi.code, "ABI_MISMATCH");
  assert.match(abi.hint, /--universal-abi/);
});

test("hintForIosInstallError returns targeted recovery instructions", () => {
  assert.match(hintForIosInstallError("Device is locked with a passcode"), /Desbloqueia/);
  assert.match(hintForIosInstallError("Developer Mode is disabled"), /Modo de Programador/);
  assert.match(
    hintForIosInstallError("MismatchedApplicationIdentifier in provisioning profile"),
    /App Store\/TestFlight/
  );
});
