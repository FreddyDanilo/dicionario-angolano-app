import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  enterLocalVersionMode,
  exitLocalVersionMode,
  recoverEasJson,
} from "../eas.mjs";

const EAS_JSON = `{
  "cli": {
    "version": ">= 12.5.1",
    "appVersionSource": "remote"
  },
  "build": {
    "production": {
      "autoIncrement": true,
      "channel": "production"
    }
  }
}
`;

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "release-eas-"));
  const easPath = join(root, "eas.json");
  writeFileSync(easPath, EAS_JSON);
  return { root, easPath, stateDir: join(root, ".release") };
}

test("muda para fonte local apenas durante o build e restaura exatamente", () => {
  const { easPath, stateDir } = fixture();
  try {
    const applied = enterLocalVersionMode({
      easPath,
      profile: "production",
      stateDir,
    });
    assert.equal(applied.applied, true);
    const patched = JSON.parse(readFileSync(easPath, "utf8"));
    assert.equal(patched.cli.appVersionSource, "local");
    assert.equal(patched.build.production.autoIncrement, false);

    assert.equal(exitLocalVersionMode({ easPath, stateDir }), true);
    assert.equal(readFileSync(easPath, "utf8"), EAS_JSON);
    assert.equal(existsSync(join(stateDir, "tmp", "eas-json-patch.json")), false);
  } finally {
    rmSync(join(stateDir, ".."), { recursive: true, force: true });
  }
});

test("recupera um eas.json deixado patcheado por um crash", () => {
  const { root, easPath, stateDir } = fixture();
  try {
    enterLocalVersionMode({ easPath, profile: "production", stateDir });
    // Simula um processo morto sem finally: sem restauro explícito.
    assert.equal(recoverEasJson({ easPath, stateDir }), true);
    assert.equal(readFileSync(easPath, "utf8"), EAS_JSON);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("não restaura por cima de edições manuais (remove só o marcador)", () => {
  const { root, easPath, stateDir } = fixture();
  try {
    enterLocalVersionMode({ easPath, profile: "production", stateDir });
    const edited = readFileSync(easPath, "utf8").replace('"production"', '"main"');
    writeFileSync(easPath, edited);
    recoverEasJson({ easPath, stateDir });
    assert.equal(readFileSync(easPath, "utf8"), edited);
    assert.equal(existsSync(join(stateDir, "tmp", "eas-json-patch.json")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("perfil inexistente falha antes de tocar no eas.json", () => {
  const { easPath, stateDir } = fixture();
  try {
    assert.throws(
      () => enterLocalVersionMode({ easPath, profile: "nope", stateDir }),
      /não existe/
    );
    assert.equal(readFileSync(easPath, "utf8"), EAS_JSON);
  } finally {
    rmSync(join(stateDir, ".."), { recursive: true, force: true });
  }
});
