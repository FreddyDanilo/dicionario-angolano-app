const { withAppBuildGradle } = require("expo/config-plugins");

const PROGUARD_TXT = 'getDefaultProguardFile("proguard-android.txt")';
const PROGUARD_OPTIMIZE_TXT = 'getDefaultProguardFile("proguard-android-optimize.txt")';

/**
 * Switches release `proguardFiles` from `proguard-android.txt` to `proguard-android-optimize.txt`.
 *
 * @param {import("@expo/config-plugins").ExpoConfig} config Expo config.
 * @returns {import("@expo/config-plugins").ExpoConfig} Updated config.
 */
const withAndroidProguardOptimize = (config) => {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== "groovy") {
      throw new Error("android-proguard-optimize: android/app/build.gradle is not Groovy.");
    }
    const contents = modConfig.modResults.contents;
    if (contents.includes(PROGUARD_OPTIMIZE_TXT)) return modConfig;
    if (contents.includes(PROGUARD_TXT)) {
      modConfig.modResults.contents = contents.replace(PROGUARD_TXT, PROGUARD_OPTIMIZE_TXT);
    }
    return modConfig;
  });
};

module.exports = withAndroidProguardOptimize;
