import assert from "node:assert/strict";
import test from "node:test";
import { parsePreviewArgs, previewHelpText, PreviewUsageError } from "../args.mjs";

test("parsePreviewArgs defaults to auto platform and preview profile", () => {
  const opts = parsePreviewArgs([]);
  assert.equal(opts.platform, "auto");
  assert.equal(opts.profile, "preview");
  assert.equal(opts.install, true);
  assert.equal(opts.launch, true);
  assert.equal(opts.abiOnly, true);
  assert.equal(opts.fastAndroid, false);
  assert.equal(opts.skipBuild, false);
  assert.equal(opts.forceBuild, false);
  assert.equal(opts.cleanArtifact, false);
});

test("parsePreviewArgs parses platform shortcuts and boolean/value flags", () => {
  const androidOpts = parsePreviewArgs([
    "--android-only",
    "--android-device",
    "R5CT123",
    "--universal-abi",
    "--fast-android",
    "--reinstall",
    "--no-launch",
    "-y",
  ]);
  assert.equal(androidOpts.platform, "android");
  assert.equal(androidOpts.androidDevice, "R5CT123");
  assert.equal(androidOpts.abiOnly, false);
  assert.equal(androidOpts.fastAndroid, true);
  assert.equal(androidOpts.reinstall, true);
  assert.equal(androidOpts.launch, false);
  assert.equal(androidOpts.yes, true);

  const iosOpts = parsePreviewArgs(["--ios-only", "--ios-device=00008160-001271D622800036", "--sequential"]);
  assert.equal(iosOpts.platform, "ios");
  assert.equal(iosOpts.iosDevice, "00008160-001271D622800036");
  assert.equal(iosOpts.parallel, false);
});

test("parsePreviewArgs rejects invalid and conflicting combinations", () => {
  assert.throws(() => parsePreviewArgs(["-p", "windows"]), PreviewUsageError);
  assert.throws(() => parsePreviewArgs(["--skip-build", "--force-build"]), PreviewUsageError);
  assert.throws(() => parsePreviewArgs(["--skip-build", "--dry-run"]), PreviewUsageError);
  assert.throws(() => parsePreviewArgs(["--skip-build", "--no-install"]), PreviewUsageError);
  assert.throws(() => parsePreviewArgs(["--unknown-flag"]), PreviewUsageError);
  assert.throws(() => parsePreviewArgs(["--android-device"]), PreviewUsageError);
  assert.throws(() => parsePreviewArgs(["--dry-run=true"]), PreviewUsageError);
});

test("previewHelpText renders app name and usage", () => {
  const text = previewHelpText({ appName: "DudoPost" });
  assert.match(text, /DudoPost/);
  assert.match(text, /preview:local/);
  assert.match(text, /--fast-android/);
});
