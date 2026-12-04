#!/usr/bin/env node
/**
 * Fails when the shipped bundle outgrows its budget.
 *
 * The numbers are ceilings, not targets, and they come from a real `expo export --clear`:
 * 11.59 MB of Hermes bytecode and 24.59 MB of assets. The headroom is deliberate - this is meant to
 * catch the change nobody measured (a new dependency, an asset the export drags in, a template that
 * came back with an eager import), not to make every legitimate addition a build failure.
 *
 * Run it after the export, in the same job:
 *
 *     npx expo export --platform android --clear --output-dir dist
 *     node scripts/check-bundle-budget.js
 *
 * Why it is worth a CI step rather than a comment: the app ships over the air, so a bundle that grows
 * is a download that grows for every user on every update, on the phones least able to spare the
 * space - and the growth is invisible in a diff of source files.
 */

const fs = require("fs");
const path = require("path");

/** Ceilings, in bytes, for one platform's export. */
const BUDGETS = {
  /**
   * The Hermes bytecode: ~5.58 MB measured after lucide-react-native tree-shaking
   * and inlineRequires. The 7.5 MB ceiling leaves headroom for new features while
   * catching accidental bloat before OTA publication.
   */
  bundleBytes: Math.round(7.5 * 1024 * 1024),
  /**
   * OTA-bundled assets: `assetPatternsToBeBundled` is restricted to `assets/ota-only/**`
   * so each `eas update` ships 0 MB of assets by default. The ceiling is set to 2 MB to
   * block accidental bloat - if you intentionally add a hotfix asset to `assets/ota-only/`,
   * raise this ceiling temporarily and restore it once the next native build ships.
   */
  assetBytes: Math.round(2 * 1024 * 1024),
};

/**
 * Whether an export fits the budgets.
 *
 * @param {{ bundleBytes: number, assetBytes: number }} measured - What the export produced.
 * @param {typeof BUDGETS} budgets - Ceilings to compare against.
 * @returns {{ ok: boolean, failures: string[] }} The verdict and one line per breach.
 */
function checkBundleBudget(measured, budgets = BUDGETS) {
  const failures = [];
  const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

  if (measured.bundleBytes > budgets.bundleBytes) {
    failures.push(
      `bytecode is ${mb(measured.bundleBytes)}, over the ${mb(budgets.bundleBytes)} budget`,
    );
  }
  if (measured.assetBytes > budgets.assetBytes) {
    failures.push(
      `assets are ${mb(measured.assetBytes)}, over the ${mb(budgets.assetBytes)} budget`,
    );
  }

  return { ok: failures.length === 0, failures };
}

/**
 * Measures an export directory.
 *
 * The bytecode is the `.hbc` under `_expo/static/js`, and the assets are the files its metadata names -
 * which is the set that actually ships, rather than whatever is lying in the output directory.
 *
 * @param {string} outputDir - Directory `expo export` wrote to.
 * @returns {{ bundleBytes: number, assetBytes: number }} The measurement.
 */
function measureExport(outputDir) {
  const metadataPath = path.join(outputDir, "metadata.json");
  const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));

  /** Budgets apply per platform; measuring the first exported platform is sufficient. */
  const platforms = Object.keys(metadata.fileMetadata ?? {});
  if (platforms.length === 0) throw new Error(`${metadataPath} carries no platform`);

  const platform = metadata.fileMetadata[platforms[0]];
  const bundlePath = path.join(outputDir, platform.bundle);
  const bundleBytes = fs.statSync(bundlePath).size;

  const assetBytes = platform.assets.reduce((total, asset) => {
    const assetPath = path.join(outputDir, asset.path);
    try {
      return total + fs.statSync(assetPath).size;
    } catch {
      /** Ignore assets listed in metadata that are absent on disk. */
      return total;
    }
  }, 0);

  return { bundleBytes, assetBytes };
}

module.exports = { BUDGETS, checkBundleBudget, measureExport };

if (require.main === module) {
  const outputDir = process.argv[2] ?? "dist";

  try {
    const measured = measureExport(outputDir);
    const { ok, failures } = checkBundleBudget(measured);

    if (!ok) {
      console.error(`Bundle budget exceeded (${outputDir}):`);
      for (const failure of failures) console.error(`  - ${failure}`);
      process.exit(1);
    }

    const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
    console.log(
      `Bundle within budget: bytecode ${mb(measured.bundleBytes)}, assets ${mb(measured.assetBytes)}`,
    );
  } catch (error) {
    console.error(`Could not measure the export in ${outputDir}: ${error.message}`);
    process.exit(1);
  }
}
