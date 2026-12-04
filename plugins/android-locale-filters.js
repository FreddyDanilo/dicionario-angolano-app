const { withAppBuildGradle } = require("@expo/config-plugins");

const LOCALES = ["pt", "en"];
const LOCALE_FILTERS_LINE = `localeFilters += [${LOCALES.map((locale) => `'${locale}'`).join(", ")}]`;

/**
 * Restricts packaged Android library locales to Portuguese and English (`pt`, `en`).
 *
 * @param {import("@expo/config-plugins").ExpoConfig} config Expo config.
 * @returns {import("@expo/config-plugins").ExpoConfig} Updated config.
 */
const withAndroidLocaleFilters = (config) => {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== "groovy") {
      throw new Error("android-locale-filters: android/app/build.gradle is not Groovy.");
    }
    const contents = modConfig.modResults.contents;
    if (contents.includes(LOCALE_FILTERS_LINE)) return modConfig;
    const block = /^([ \t]*)androidResources[ \t]*\{[ \t]*$/m.exec(contents);
    if (!block) return modConfig;
    const insertAt = block.index + block[0].length;
    const indent = `${block[1]}    `;
    modConfig.modResults.contents =
      contents.slice(0, insertAt) + `\n${indent}${LOCALE_FILTERS_LINE}` + contents.slice(insertAt);
    return modConfig;
  });
};

module.exports = withAndroidLocaleFilters;
module.exports.LOCALES = LOCALES;
module.exports.LOCALE_FILTERS_LINE = LOCALE_FILTERS_LINE;
