import assert from "node:assert/strict";
import { test } from "node:test";

import { parseArgs, platformsFor, UsageError } from "../args.mjs";

test("valores por omissão", () => {
  const options = parseArgs([]);
  assert.equal(options.platform, "all");
  assert.equal(options.profile, "production");
  assert.equal(options.upload, false);
  assert.equal(options.cleanArtifacts, true);
  assert.equal(options.cleanOnFail, true);
  assert.equal(options.cleanOnly, false);
  assert.equal(options.ota, false);
  assert.equal(options.submit, true);
  assert.equal(options.playCheck, true);
  assert.equal(options.dryRun, false);
});

test("--platform=ios e --android-only", () => {
  assert.equal(parseArgs(["--platform=ios"]).platform, "ios");
  assert.equal(parseArgs(["-p", "android"]).platform, "android");
  assert.equal(parseArgs(["--android-only"]).platform, "android");
  assert.deepEqual(platformsFor("all"), ["android", "ios"]);
  assert.deepEqual(platformsFor("ios"), ["ios"]);
});

test("--dry-run desliga submissão", () => {
  const options = parseArgs(["--dry-run"]);
  assert.equal(options.submit, false);
  assert.equal(options.upload, false);
  assert.equal(options.cleanArtifacts, true);
  assert.equal(options.cleanOnFail, true);
  assert.equal(options.ota, false);
});

test("--ota ativa OTA e --upload/--no-upload controlam upload opcional", () => {
  assert.equal(parseArgs(["--ota"]).ota, true);
  assert.equal(parseArgs(["--upload"]).upload, true);
  assert.equal(parseArgs(["--no-upload"]).upload, false);
});

test("--keep-artifacts, --keep-on-fail e --clean-only", () => {
  assert.equal(parseArgs(["--keep-artifacts"]).cleanArtifacts, false);
  assert.equal(parseArgs(["--no-clean-artifacts"]).cleanArtifacts, false);
  assert.equal(parseArgs(["--clean-artifacts"]).cleanArtifacts, true);
  assert.equal(parseArgs(["--keep-on-fail"]).cleanOnFail, false);
  assert.equal(parseArgs(["--no-clean-on-fail"]).cleanOnFail, false);
  assert.equal(parseArgs(["--clean-on-fail"]).cleanOnFail, true);
  assert.equal(parseArgs(["--clean-only"]).cleanOnly, true);
});

test("negações booleanas", () => {
  const options = parseArgs(["--no-ota", "--no-upload", "--no-submit", "--no-play-check"]);
  assert.equal(options.ota, false);
  assert.equal(options.upload, false);
  assert.equal(options.submit, false);
  assert.equal(options.playCheck, false);
});

test("valores numéricos e de versão", () => {
  const options = parseArgs([
    "--version-name",
    "5.2.0",
    "--version-code",
    "42",
    "--build-number=43",
  ]);
  assert.equal(options.versionName, "5.2.0");
  assert.equal(options.versionCode, 42);
  assert.equal(options.buildNumber, 43);
  assert.throws(() => parseArgs(["--version-name", "5.2"]), UsageError);
  assert.throws(() => parseArgs(["--version-code", "0"]), UsageError);
  assert.throws(() => parseArgs(["--build-number", "abc"]), UsageError);
});

test("parâmetros desconhecidos e sem valor", () => {
  assert.throws(() => parseArgs(["--nope"]), UsageError);
  assert.throws(() => parseArgs(["--profile"]), UsageError);
});

test("--require-play-check volta a ligar a verificação", () => {
  const options = parseArgs(["--no-play-check", "--require-play-check"]);
  assert.equal(options.playCheck, true);
  assert.equal(options.requirePlayCheck, true);
});

test("--skip-checks e otaEnvironment por omissão", () => {
  const defaults = parseArgs([]);
  assert.equal(defaults.skipChecks, false);
  assert.equal(defaults.otaEnvironment, null);

  const skipped = parseArgs(["--skip-checks", "--ota-environment", "preview"]);
  assert.equal(skipped.skipChecks, true);
  assert.equal(skipped.otaEnvironment, "preview");

  // O paralelo passou a ser o default (commit perf); --sequential/--no-parallel desligam-no.
  assert.equal(defaults.parallel, true);
  assert.equal(parseArgs(["--parallel"]).parallel, true);
  assert.equal(parseArgs(["--sequential"]).parallel, false);
  assert.equal(parseArgs(["--no-parallel"]).parallel, false);
});

test("--commit e --push ativos por omissão e desligáveis", () => {
  const defaults = parseArgs([]);
  assert.equal(defaults.commit, true);
  assert.equal(defaults.push, true);

  const disabled = parseArgs(["--no-commit", "--no-push"]);
  assert.equal(disabled.commit, false);
  assert.equal(disabled.push, false);
});

test("--bump padrão patch e --no-bump", () => {
  const defaults = parseArgs([]);
  assert.equal(defaults.bump, "patch");

  const minor = parseArgs(["--bump", "minor"]);
  assert.equal(minor.bump, "minor");

  const noBump = parseArgs(["--no-bump"]);
  assert.equal(noBump.bump, "none");

  assert.throws(() => parseArgs(["--bump", "invalid"]), UsageError);
});
