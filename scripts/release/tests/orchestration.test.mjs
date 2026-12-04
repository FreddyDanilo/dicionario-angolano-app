import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ccacheEnv, resolveAndroidTrack, shouldCleanOnFailure } from "../builds.mjs";

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const RELEASE_DIR = dirname(TESTS_DIR);
const SCRIPTS_DIR = dirname(RELEASE_DIR);
const ROOT = dirname(SCRIPTS_DIR);

const RELEASE_FILES = [
  join(SCRIPTS_DIR, "release.mjs"),
  ...readdirSync(RELEASE_DIR)
    .filter((name) => name.endsWith(".mjs"))
    .sort()
    .map((name) => join(RELEASE_DIR, name)),
];

test("todos os ficheiros de release passam verificação de sintaxe (node --check)", () => {
  for (const file of RELEASE_FILES) {
    execFileSync(process.execPath, ["--check", file], { cwd: ROOT, stdio: "pipe" });
  }
});

test("ESLint não reporta variáveis indefinidas (no-undef) nem erros nos scripts de release", () => {
  const eslintBin = join(ROOT, "node_modules", ".bin", "eslint");
  execFileSync(eslintBin, ["--max-warnings", "0", ...RELEASE_FILES], {
    cwd: ROOT,
    stdio: "pipe",
  });
});

test("shouldCleanOnFailure limpa apenas quando o erro ocorre antes de builds concluídas", () => {
  assert.equal(
    shouldCleanOnFailure({
      dryRun: false,
      skipBuild: false,
      cleanArtifacts: true,
      cleanOnFail: true,
      buildsCompleted: false,
    }),
    true
  );
  assert.equal(
    shouldCleanOnFailure({
      dryRun: false,
      skipBuild: false,
      cleanArtifacts: true,
      cleanOnFail: true,
      buildsCompleted: true,
    }),
    false
  );
  assert.equal(
    shouldCleanOnFailure({
      dryRun: true,
      skipBuild: false,
      cleanArtifacts: true,
      cleanOnFail: true,
      buildsCompleted: false,
    }),
    false
  );
  assert.equal(
    shouldCleanOnFailure({
      dryRun: false,
      skipBuild: true,
      cleanArtifacts: true,
      cleanOnFail: true,
      buildsCompleted: false,
    }),
    false
  );
  assert.equal(
    shouldCleanOnFailure({
      dryRun: false,
      skipBuild: false,
      cleanArtifacts: true,
      cleanOnFail: false,
      buildsCompleted: false,
    }),
    false
  );
});

test("resolveAndroidTrack lê o track do perfil de submissão e faz fallback para production", () => {
  assert.equal(resolveAndroidTrack({ android: { track: "internal" } }), "internal");
  assert.equal(resolveAndroidTrack({ android: {} }), "production");
  assert.equal(resolveAndroidTrack(null), "production");
  assert.equal(resolveAndroidTrack(undefined), "production");
});

test("ccacheEnv configura hashdir/basedir/sloppiness para iOS e launchers CMake para Android", () => {
  assert.deepEqual(ccacheEnv({ platform: "ios", ccachePath: null }), {});

  const iosEnv = ccacheEnv({
    platform: "ios",
    ccachePath: "/opt/homebrew/bin/ccache",
    env: {},
    tempDir: "/tmp",
  });
  assert.equal(iosEnv.USE_CCACHE, "1");
  assert.equal(iosEnv.CCACHE_NOHASHDIR, "1");
  assert.equal(iosEnv.CCACHE_COMPRESS, "1");
  assert.ok(iosEnv.CCACHE_BASEDIR);
  assert.match(iosEnv.CCACHE_SLOPPINESS, /clang_index_store/);
  assert.equal(iosEnv.CMAKE_C_COMPILER_LAUNCHER, undefined);

  const androidEnv = ccacheEnv({
    platform: "android",
    ccachePath: "/opt/homebrew/bin/ccache",
    env: {},
    tempDir: "/tmp",
  });
  assert.equal(androidEnv.CCACHE_NOHASHDIR, "1");
  assert.equal(androidEnv.CMAKE_C_COMPILER_LAUNCHER, "/opt/homebrew/bin/ccache");
  assert.equal(androidEnv.CMAKE_CXX_COMPILER_LAUNCHER, "/opt/homebrew/bin/ccache");
});

test("release.mjs --help executa sem erros de runtime", () => {
  const stdout = execFileSync(process.execPath, [join(SCRIPTS_DIR, "release.mjs"), "--help"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.match(stdout, /npm run release/);
});
