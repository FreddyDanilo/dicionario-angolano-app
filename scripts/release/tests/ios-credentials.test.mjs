import assert from "node:assert/strict";
import { test } from "node:test";

import {
  evaluateIosBuildCredentials,
  hintForEasFailure,
  IOS_CREDENTIALS_HINT,
} from "../eas.mjs";

const BUNDLE = "com.freddudo.dicionariodeportuguesangola";

/** Builds a payload shaped like `app { byId }` from the EAS GraphQL API. */
function appPayload({
  bundleIdentifier = BUNDLE,
  distributionType = "APP_STORE",
  certificate = { id: "cert-1", serialNumber: "59FA2EE4", validityNotAfter: "2028-11-03T11:51:11.000Z" },
  profileStatus = "active",
  profileExpiration = "2028-10-30T19:22:14.000Z",
  extensions = [],
} = {}) {
  return {
    id: "app-1",
    iosAppCredentials: [
      {
        id: "creds-1",
        appleAppIdentifier: { id: "identifier-1", bundleIdentifier },
        iosAppBuildCredentialsList: [
          {
            id: "build-1",
            iosDistributionType: distributionType,
            distributionCertificate: certificate,
            provisioningProfile: { id: "profile-1", status: profileStatus, expiration: profileExpiration },
          },
        ],
      },
      ...extensions,
    ],
  };
}

test("credenciais iOS: certificado ligado é aceite", () => {
  const result = evaluateIosBuildCredentials(appPayload(), { bundleIdentifier: BUNDLE });
  assert.equal(result.ok, true);
  assert.equal(result.certificate.serialNumber, "59FA2EE4");
  assert.equal(result.profileStatus, "active");
});

test("credenciais iOS: perfil ativo sem certificado é o caso que bloqueia o build", () => {
  const result = evaluateIosBuildCredentials(appPayload({ certificate: null }), {
    bundleIdentifier: BUNDLE,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "certificado-em-falta");
  assert.equal(result.profileStatus, "active");
});

test("credenciais iOS: extensão filha sem certificado é detetada (ex.: LiveActivity / Share)", () => {
  const payload = appPayload({
    bundleIdentifier: "com.freddydanilo.dudopost",
    extensions: [
      {
        id: "creds-ext",
        appleAppIdentifier: {
          id: "id-ext",
          bundleIdentifier: "com.freddydanilo.dudopost.live-activity",
        },
        iosAppBuildCredentialsList: [
          {
            id: "build-ext",
            iosDistributionType: "APP_STORE",
            distributionCertificate: null,
            provisioningProfile: {
              id: "prof-ext",
              status: "active",
              expiration: "2028-10-30T19:22:14.000Z",
            },
          },
        ],
      },
    ],
  });
  const result = evaluateIosBuildCredentials(payload, {
    bundleIdentifier: "com.freddydanilo.dudopost",
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "certificado-em-falta");
  assert.equal(result.failedTarget, "com.freddydanilo.dudopost.live-activity");
});

test("credenciais iOS: perfil expirado é sinalizado (o EAS regenera)", () => {
  const result = evaluateIosBuildCredentials(
    appPayload({ profileExpiration: "2026-10-30T19:22:14.000Z" }),
    { bundleIdentifier: BUNDLE }
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, "perfil-expirado");
  assert.equal(result.profileExpiresAt, "2026-10-30T19:22:14.000Z");
});

test("credenciais iOS: certificado expirado é rejeitado", () => {
  const result = evaluateIosBuildCredentials(
    appPayload({
      certificate: { id: "cert-old", serialNumber: "OLD", validityNotAfter: "2020-01-01T00:00:00.000Z" },
    }),
    { bundleIdentifier: BUNDLE }
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, "certificado-expirado");
});

test("credenciais iOS: bundle id diferente não é confundido com o da app", () => {
  const result = evaluateIosBuildCredentials(appPayload({ bundleIdentifier: "com.outra.app" }), {
    bundleIdentifier: BUNDLE,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "sem-credenciais");
});

test("credenciais iOS: distribuição pedida sem perfil correspondente", () => {
  const result = evaluateIosBuildCredentials(appPayload(), {
    bundleIdentifier: BUNDLE,
    distributionType: "AD_HOC",
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "sem-perfil");
});

test("credenciais iOS: payload vazio não rebenta", () => {
  assert.equal(evaluateIosBuildCredentials(null, { bundleIdentifier: BUNDLE }).reason, "sem-credenciais");
  assert.equal(evaluateIosBuildCredentials({}, { bundleIdentifier: BUNDLE }).reason, "sem-credenciais");
});

test("hint: certificado em falta devolve a reparação interativa (não o genérico)", () => {
  const hint = hintForEasFailure(
    "ios",
    [
      "Using remote iOS credentials (Expo server)",
      "Distribution Certificate is not validated for non-interactive builds.",
      "Failed to set up credentials.",
      "Credentials are not set up. Run this command again in interactive mode.",
    ].join("\n")
  );
  assert.equal(hint, IOS_CREDENTIALS_HINT);
  assert.match(hint, /eas credentials -p ios/);
  assert.match(hint, /Use an existing one/);
});

test("hint: credenciais genéricas continuam a apontar para eas credentials", () => {
  const hint = hintForEasFailure("android", "Keystore not configured");
  assert.match(hint, /eas credentials --platform android/);
});

test("hint: versão já usada continua a ter prioridade", () => {
  const hint = hintForEasFailure("android", "Version code 112 has already been used");
  assert.match(hint, /--version-code/);
});

test("hint: falha de archive Xcode continua mapeada", () => {
  const hint = hintForEasFailure("ios", "ARCHIVE FAILED\nExit status: 65");
  assert.match(hint, /DerivedData/);
});

test("hint: erro desconhecido devolve undefined", () => {
  assert.equal(hintForEasFailure("ios", "everything is fine"), undefined);
});
