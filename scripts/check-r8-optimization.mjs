#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Minimum percentage required for each Android vitals metric.
 *
 * Google Play's own floor for apps with more than 10 MB of DEX is 25 %; this
 * project gates at 50 % so a regression is caught before the upload.
 */
const THRESHOLD = 50;

const aab = process.argv[2];

if (!aab) {
  console.error("usage: node scripts/check-r8-optimization.mjs <app.aab>");
  process.exit(2);
}

const workdir = mkdtempSync(join(tmpdir(), "r8-"));

execFileSync("unzip", [
  "-o",
  "-q",
  aab,
  "BUNDLE-METADATA/com.android.tools/r8.json",
  "-d",
  workdir,
]);

const report = JSON.parse(
  readFileSync(join(workdir, "BUNDLE-METADATA/com.android.tools/r8.json"), "utf8")
);

/**
 * R8 reports the *unoptimized* share, so the metric is its complement.
 *
 * AGP writes the counters under `stats`; older versions wrote them at the top
 * level, so both shapes are accepted.
 */
const stats = report.stats ?? report;
const metric = (key) => 100 - Number(stats[key] ?? 100);

const results = {
  obfuscation: metric("noObfuscationPercentage"),
  optimization: metric("noOptimizationPercentage"),
  shrinking: metric("noShrinkingPercentage"),
};

let failed = false;

for (const [name, value] of Object.entries(results)) {
  const passed = value >= THRESHOLD;
  failed ||= !passed;
  console.log(
    `${passed ? "PASS" : "FAIL"} ${name}: ${value.toFixed(2)}% (min ${THRESHOLD}%)`
  );
}

process.exit(failed ? 1 : 0);
