const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("expo/config-plugins");

const BASELINE_PROFILE_CONTENT = `# Baseline Profile for Dicionario Angolano cold-start hot paths (ART AOT on ARM Cortex-A55 / low-RAM).
# Maintained by plugins/android-startup-optimize.js so it persists across expo prebuild.

HSPLcom/freddudo/dicionariodeportuguesangola/MainApplication;->**(**)**
HSPLcom/freddudo/dicionariodeportuguesangola/MainActivity;->**(**)**

HSPLcom/facebook/react/ReactActivity;->**(**)**
HSPLcom/facebook/react/ReactActivityDelegate;->**(**)**
HSPLcom/facebook/react/ReactNativeApplicationEntryPoint;->**(**)**
HSPLcom/facebook/react/defaults/DefaultReactActivityDelegate;->**(**)**
HSPLcom/facebook/react/defaults/DefaultNewArchitectureEntryPoint;->**(**)**
HSPLcom/facebook/react/runtime/ReactHostImpl;->**(**)**
HSPLcom/facebook/react/fabric/FabricUIManager;->**(**)**
HSPLcom/facebook/react/uimanager/**;->**(**)**
HSPLcom/facebook/react/views/view/**;->**(**)**
HSPLcom/facebook/react/views/text/**;->**(**)**
HSPLcom/facebook/hermes/reactexecutor/**;->**(**)**
HSPLcom/facebook/soloader/SoLoader;->**(**)**

HSPLexpo/modules/ApplicationLifecycleDispatcher;->**(**)**
HSPLexpo/modules/ExpoReactHostFactory;->**(**)**
HSPLexpo/modules/ReactActivityDelegateWrapper;->**(**)**
HSPLexpo/modules/kotlin/**;->**(**)**
HSPLexpo/modules/splashscreen/**;->**(**)**
HSPLexpo/modules/font/**;->**(**)**
HSPLexpo/modules/image/**;->**(**)**
HSPLexpo/modules/localization/**;->**(**)**

HSPLcom/swmansion/rnscreens/**;->**(**)**
HSPLcom/swmansion/gesturehandler/**;->**(**)**
HSPLcom/swmansion/reanimated/**;->**(**)**
HSPLcom/th3rdwave/safeareacontext/**;->**(**)**
HSPLcom/tencent/mmkv/MMKV;->**(**)**
HSPLcom/margelo/nitro/**;->**(**)**

HSPLcom/bumptech/glide/Glide;->**(**)**
HSPLcom/bumptech/glide/RequestManager;->**(**)**

HSPLcom/google/firebase/FirebaseApp;->**(**)**
HSPLcom/google/firebase/provider/FirebaseInitProvider;->**(**)**
HSPLio/invertase/firebase/app/ReactNativeFirebaseAppInitProvider;->**(**)**

HSPLcom/google/android/gms/ads/**;->**(**)**
HSPLcom/facebook/ads/**;->**(**)**
`;

/**
 * Writes `android/app/src/main/baseline-prof.txt` so ART AOT-compiles cold-start hot paths.
 *
 * @param {import("@expo/config-plugins").ExpoConfig} config Expo config.
 * @returns {import("@expo/config-plugins").ExpoConfig} Updated config.
 */
const withAndroidStartupOptimize = (config) => {
  return withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const profilePath = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "baseline-prof.txt",
      );
      fs.mkdirSync(path.dirname(profilePath), { recursive: true });
      fs.writeFileSync(profilePath, BASELINE_PROFILE_CONTENT, "utf8");
      return modConfig;
    },
  ]);
};

module.exports = withAndroidStartupOptimize;
module.exports.BASELINE_PROFILE_CONTENT = BASELINE_PROFILE_CONTENT;
