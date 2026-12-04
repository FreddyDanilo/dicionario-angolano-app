const { withAppBuildGradle } = require("@expo/config-plugins");

const RESOURCE_EXCLUDES = [
  "**/*.proto",
  "DebugProbesKt.bin",
  "META-INF/DEPENDENCIES",
  "META-INF/*.version",
  "META-INF/LICENSE*",
  "META-INF/NOTICE*",
  "META-INF/**/LICENSE.txt",
  "META-INF/AL2.0",
  "META-INF/LGPL2.1",
];

const PACKAGING_MARKER = "// android-size-optimizations: packaging resources";

function buildPackagingResourcesBlock(indent) {
  const inner = `${indent}    `;
  const item = `${inner}    `;
  const entries = RESOURCE_EXCLUDES.map((pattern) => `${item}'${pattern}',`).join("\n");
  return [
    `${indent}${PACKAGING_MARKER}`,
    `${indent}resources {`,
    `${inner}excludes += [`,
    entries,
    `${inner}]`,
    `${indent}}`,
  ].join("\n");
}

/**
 * Injects packaging resource excludes into `android/app/build.gradle`.
 *
 * @param {string} contents Existing Gradle source.
 * @returns {string} Updated Gradle source.
 */
function applyAndroidSizeOptimizations(contents) {
  if (contents.includes(PACKAGING_MARKER)) return contents;
  const packagingMatch = /^([ \t]*)packagingOptions[ \t]*\{[ \t]*$/m.exec(contents);
  if (!packagingMatch) return contents;
  const insertAt = packagingMatch.index + packagingMatch[0].length;
  const indent = `${packagingMatch[1]}    `;
  return (
    contents.slice(0, insertAt) +
    `\n${buildPackagingResourcesBlock(indent)}` +
    contents.slice(insertAt)
  );
}

/**
 * Expo config plugin stripping unused Java metadata and `.proto` files from Android release bundles.
 *
 * @param {import("@expo/config-plugins").ExpoConfig} config Expo config.
 * @returns {import("@expo/config-plugins").ExpoConfig} Updated config.
 */
const withAndroidSizeOptimizations = (config) => {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== "groovy") {
      throw new Error("android-size-optimizations: android/app/build.gradle is not Groovy.");
    }
    modConfig.modResults.contents = applyAndroidSizeOptimizations(modConfig.modResults.contents);
    return modConfig;
  });
};

module.exports = withAndroidSizeOptimizations;
module.exports.applyAndroidSizeOptimizations = applyAndroidSizeOptimizations;
