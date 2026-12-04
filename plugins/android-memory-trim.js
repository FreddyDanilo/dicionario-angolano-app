const { withMainApplication } = require("expo/config-plugins");

const MEMORY_TRIM_MARKER = "// android-memory-trim: Glide memory pressure hooks";

const MEMORY_TRIM_BLOCK = `
  ${MEMORY_TRIM_MARKER}
  override fun onTrimMemory(level: Int) {
    super.onTrimMemory(level)
    try {
      val glide = com.bumptech.glide.Glide.get(this)
      if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) {
        glide.clearMemory()
      } else {
        glide.trimMemory(level)
      }
    } catch (_: Throwable) {
      // Glide may not be initialized yet during early cold boot
    }
  }

  override fun onLowMemory() {
    super.onLowMemory()
    try {
      com.bumptech.glide.Glide.get(this).clearMemory()
    } catch (_: Throwable) {
      // Ignore if Glide is unavailable
    }
  }
`;

/**
 * Injects `onTrimMemory` and `onLowMemory` into `MainApplication.kt` idempotently.
 *
 * @param {string} contents Existing Kotlin source.
 * @returns {string} Updated Kotlin source.
 */
function applyAndroidMemoryTrim(contents) {
  if (contents.includes(MEMORY_TRIM_MARKER)) return contents;
  const lastBraceIndex = contents.lastIndexOf("}");
  if (lastBraceIndex === -1) return contents;
  return `${contents.slice(0, lastBraceIndex)}${MEMORY_TRIM_BLOCK}}\n`;
}

/**
 * Config plugin wiring Android OS memory-trim callbacks to Glide (`expo-image`).
 *
 * @param {import("@expo/config-plugins").ExpoConfig} config Expo config.
 * @returns {import("@expo/config-plugins").ExpoConfig} Updated config.
 */
const withAndroidMemoryTrim = (config) => {
  return withMainApplication(config, (modConfig) => {
    if (modConfig.modResults.language !== "kt") return modConfig;
    modConfig.modResults.contents = applyAndroidMemoryTrim(modConfig.modResults.contents);
    return modConfig;
  });
};

module.exports = withAndroidMemoryTrim;
module.exports.applyAndroidMemoryTrim = applyAndroidMemoryTrim;
