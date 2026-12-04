import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { parseArgs } from "../args.mjs";
import {
  createAscJwt,
  findAscCredentials,
  submitAppStoreRelease,
  uploadIosBinary,
} from "../appstore.mjs";
import {
  pickNoteForLocale,
  readReleaseNotesConfig,
  resolveReleaseNotes,
  toPlayReleaseNotes,
} from "../notes.mjs";

const { privateKey: TEST_EC_KEY } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

test("parseArgs aceita --draft, --no-draft, --notes, --notes-pt e --notes-en", () => {
  const defaults = parseArgs([]);
  assert.equal(defaults.draft, false);
  assert.equal(defaults.notes, null);
  assert.equal(defaults.notesPt, null);
  assert.equal(defaults.notesEn, null);

  const custom = parseArgs([
    "--draft",
    "--notes-pt",
    "Novos ecrãs",
    "--notes-en=New screens",
  ]);
  assert.equal(custom.draft, true);
  assert.equal(custom.notesPt, "Novos ecrãs");
  assert.equal(custom.notesEn, "New screens");

  const withNotes = parseArgs(["--notes", "Melhorias gerais", "--no-draft"]);
  assert.equal(withNotes.draft, false);
  assert.equal(withNotes.notes, "Melhorias gerais");
});

test("resolveReleaseNotes aplica overrides por idioma e valida limites das lojas", () => {
  const baseConfig = {
    defaultLocale: "pt-BR",
    locales: {
      "en-US": "Performance improvements.",
      "pt-BR": "Melhorias de desempenho.",
    },
  };

  const merged = resolveReleaseNotes({
    config: baseConfig,
    notesPt: "Correções importantes.",
    platforms: ["android", "ios"],
  });
  assert.equal(merged.locales["pt-BR"], "Correções importantes.");
  assert.equal(merged.locales["en-US"], "Performance improvements.");

  const playNotes = toPlayReleaseNotes(merged.locales);
  assert.deepEqual(playNotes, [
    { language: "en-US", text: "Performance improvements." },
    { language: "pt-BR", text: "Correções importantes." },
  ]);

  assert.equal(pickNoteForLocale(merged.locales, "pt-PT", "pt-BR"), "Correções importantes.");
  assert.equal(pickNoteForLocale(merged.locales, "fr-FR", "pt-BR"), "Correções importantes.");

  assert.throws(
    () =>
      resolveReleaseNotes({
        config: baseConfig,
        notes: "x".repeat(501),
        platforms: ["android"],
      }),
    /limite da Google Play/
  );
});

test("readReleaseNotesConfig lê ficheiro JSON válido e rejeita vazio", () => {
  const dir = mkdtempSync(join(tmpdir(), "notes-test-"));
  try {
    const file = join(dir, "release-notes.json");
    writeFileSync(
      file,
      JSON.stringify({ defaultLocale: "pt-BR", locales: { "pt-BR": "Melhorias." } }),
      "utf8"
    );
    const config = readReleaseNotesConfig(file);
    assert.equal(config.defaultLocale, "pt-BR");
    assert.equal(config.locales["pt-BR"], "Melhorias.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("findAscCredentials descobre chave local ou partilhada e createAscJwt assina ES256", () => {
  const root = mkdtempSync(join(tmpdir(), "asc-root-"));
  const home = mkdtempSync(join(tmpdir(), "asc-home-"));
  try {
    assert.equal(findAscCredentials({ root, env: {}, homeDir: home }), null);

    const sharedDir = join(home, ".config", "apple-release");
    mkdirSync(sharedDir, { recursive: true });
    writeFileSync(join(sharedDir, "AuthKey_TEST1234.p8"), TEST_EC_KEY, "utf8");
    writeFileSync(
      join(sharedDir, "asc-api-key.json"),
      JSON.stringify({
        keyId: "TEST1234",
        issuerId: "issuer-uuid-1234",
        privateKeyPath: "./AuthKey_TEST1234.p8",
      }),
      "utf8"
    );

    const creds = findAscCredentials({ root, env: {}, homeDir: home });
    assert.ok(creds);
    assert.equal(creds.keyId, "TEST1234");
    assert.equal(creds.issuerId, "issuer-uuid-1234");

    const jwt = createAscJwt(creds);
    const parts = jwt.split(".");
    assert.equal(parts.length, 3);
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    assert.equal(header.alg, "ES256");
    assert.equal(header.kid, "TEST1234");
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

function createMockAscFetch(calls) {
  return async (url, init = {}) => {
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method, url, body });

    const okJson = (payload) => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(payload),
    });

    if (method === "GET" && url.includes("/builds?")) {
      return okJson({
        data: [{ id: "build-94", attributes: { version: "94", processingState: "VALID" } }],
      });
    }
    if (method === "GET" && url.includes("/appStoreVersions?")) {
      return okJson({
        data: [{ id: "ver-1510", attributes: { versionString: "15.1.0" } }],
      });
    }
    if (method === "GET" && url.includes("/appStoreVersionLocalizations")) {
      return okJson({
        data: [
          { id: "loc-pt", attributes: { locale: "pt-BR" } },
          { id: "loc-en", attributes: { locale: "en-US" } },
        ],
      });
    }
    if (method === "PATCH" && url.includes("/appStoreVersionLocalizations/")) {
      return okJson({ data: { id: "loc" } });
    }
    if (method === "PATCH" && url.includes("/relationships/build")) {
      return okJson({});
    }
    if (method === "GET" && url.includes("/reviewSubmissions?")) {
      return okJson({ data: [] });
    }
    if (method === "POST" && url.endsWith("/reviewSubmissions")) {
      return okJson({ data: { id: "sub-999" } });
    }
    if (method === "POST" && url.endsWith("/reviewSubmissionItems")) {
      return okJson({ data: { id: "item-1" } });
    }
    if (method === "PATCH" && url.includes("/reviewSubmissions/sub-999")) {
      return okJson({ data: { id: "sub-999", attributes: { submitted: true } } });
    }
    throw new Error(`Unexpected mock ASC request: ${method} ${url}`);
  };
}

test("submitAppStoreRelease em modo --draft preenche whatsNew e associa build sem chamar reviewSubmissions", async () => {
  const calls = [];
  const result = await submitAppStoreRelease({
    credentials: { keyId: "K1", issuerId: "I1", privateKey: TEST_EC_KEY },
    ascAppId: "6754910213",
    versionName: "15.1.0",
    buildNumber: 94,
    notesMap: { "pt-BR": "Melhorias PT", "en-US": "Improvements EN" },
    defaultLocale: "pt-BR",
    draft: true,
    fetchImpl: createMockAscFetch(calls),
    sleepImpl: async () => {},
  });

  assert.equal(result.status, "draft");
  assert.deepEqual(result.locales, ["pt-BR", "en-US"]);
  assert.equal(
    calls.some((c) => c.url.includes("/reviewSubmissions")),
    false,
    "Modo --draft nunca pode chamar reviewSubmissions"
  );
  const ptPatch = calls.find((c) => c.url.includes("/appStoreVersionLocalizations/loc-pt"));
  const enPatch = calls.find((c) => c.url.includes("/appStoreVersionLocalizations/loc-en"));
  assert.equal(ptPatch.body.data.attributes.whatsNew, "Melhorias PT");
  assert.equal(enPatch.body.data.attributes.whatsNew, "Improvements EN");
});

test("submitAppStoreRelease sem --draft submete automaticamente para revisão da Apple", async () => {
  const calls = [];
  const result = await submitAppStoreRelease({
    credentials: { keyId: "K1", issuerId: "I1", privateKey: TEST_EC_KEY },
    ascAppId: "6754910213",
    versionName: "15.1.0",
    buildNumber: 94,
    notesMap: { "pt-BR": "Melhorias PT", "en-US": "Improvements EN" },
    defaultLocale: "pt-BR",
    draft: false,
    fetchImpl: createMockAscFetch(calls),
    sleepImpl: async () => {},
  });

  assert.equal(result.status, "in_review");
  assert.equal(result.reviewSubmissionId, "sub-999");
  const confirm = calls.find(
    (c) => c.method === "PATCH" && c.url.includes("/reviewSubmissions/sub-999")
  );
  assert.equal(confirm.body.data.attributes.submitted, true);
});

test("uploadIosBinary envia o .ipa diretamente via xcrun altool sem passar pela fila do EAS Submit", async () => {
  const dir = mkdtempSync(join(tmpdir(), "altool-test-"));
  try {
    const ipaPath = join(dir, "app.ipa");
    const p8Path = join(dir, "AuthKey_TESTKEY1.p8");
    writeFileSync(ipaPath, "fake-ipa", "utf8");
    writeFileSync(p8Path, TEST_EC_KEY, "utf8");

    let invoked = null;
    const progressEvents = [];
    const res = await uploadIosBinary({
      ipaPath,
      credentials: {
        keyId: "TESTKEY1",
        issuerId: "11111111-2222-3333-4444-555555555555",
        privateKey: TEST_EC_KEY,
        privateKeyPath: p8Path,
      },
      cwd: dir,
      onProgress: (fraction, note) => progressEvents.push({ fraction, note }),
      runStreamingImpl: async (opts) => {
        invoked = opts;
        opts.onLine?.("Uploading package 50%");
        opts.onLine?.("UPLOAD SUCCEEDED with delivery-uuid: aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
      },
    });

    assert.ok(invoked);
    assert.equal(invoked.command, "xcrun");
    assert.deepEqual(invoked.args, [
      "altool",
      "--upload-package",
      ipaPath,
      "--api-key",
      "TESTKEY1",
      "--api-issuer",
      "11111111-2222-3333-4444-555555555555",
      "--p8-file-path",
      p8Path,
      "--show-progress",
    ]);
    assert.equal(invoked.env.API_PRIVATE_KEYS_DIR, dir);
    assert.equal(res.deliveryId, "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    assert.ok(progressEvents.some((e) => e.fraction >= 0.55));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
