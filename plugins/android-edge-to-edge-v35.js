const { withAndroidStyles } = require("expo/config-plugins");

const DEPRECATED_ITEMS = new Set(["android:statusBarColor", "android:navigationBarColor"]);

/**
 * Removes deprecated API 35 edge-to-edge XML attributes from `AppTheme`.
 *
 * @param {import("@expo/config-plugins").ExpoConfig} config Expo config.
 * @returns {import("@expo/config-plugins").ExpoConfig} Updated config.
 */
const withAndroidEdgeToEdgeV35 = (config) => {
  return withAndroidStyles(config, (modConfig) => {
    const styles = modConfig.modResults?.resources?.style;
    if (Array.isArray(styles)) {
      for (const style of styles) {
        if (style?.$?.name !== "AppTheme" || !Array.isArray(style.item)) continue;
        style.item = style.item.filter((item) => !DEPRECATED_ITEMS.has(item?.$?.name));
      }
    }
    return modConfig;
  });
};

module.exports = withAndroidEdgeToEdgeV35;
