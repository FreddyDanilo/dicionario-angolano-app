const fs = require("fs");
const path = require("path");
const baseConfig = require("./app.json");

/**
 * Dynamic Expo config layered on top of `app.json`.
 *
 * - Keeps `app.json` intact so all release/OTA/privacy-manifest scripts keep
 *   working seamlessly.
 * - In local/public clones without private credentials, automatically falls
 *   back to the synthetic Firebase templates (`config/templates/*.mock.*`) and
 *   Google's official AdMob test App IDs.
 * - In production (EAS Build or local builds with real env/files), injects the
 *   owner's real credentials from EAS Secrets / `.env.local`.
 */

const GOOGLE_TEST_ADMOB_ANDROID_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const GOOGLE_TEST_ADMOB_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";

function resolveGoogleServicesFile(envKey, localPath, mockPath) {
  const fromEnv = process.env[envKey];
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();

  const absLocal = path.join(__dirname, localPath);
  if (fs.existsSync(absLocal)) return localPath;

  return mockPath;
}

module.exports = () => {
  const expo = JSON.parse(JSON.stringify(baseConfig.expo));

  expo.android.googleServicesFile = resolveGoogleServicesFile(
    "GOOGLE_SERVICES_JSON",
    "./google-services.json",
    "./config/templates/google-services.mock.json",
  );

  expo.ios.googleServicesFile = resolveGoogleServicesFile(
    "GOOGLE_SERVICE_INFO_PLIST",
    "./GoogleService-Info.plist",
    "./config/templates/GoogleService-Info.mock.plist",
  );

  const androidAdMobId =
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID?.trim() || GOOGLE_TEST_ADMOB_ANDROID_APP_ID;
  const iosAdMobId =
    process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID?.trim() || GOOGLE_TEST_ADMOB_IOS_APP_ID;

  expo.plugins = (expo.plugins || []).map((plugin) => {
    if (Array.isArray(plugin) && plugin[0] === "react-native-google-mobile-ads") {
      return [
        plugin[0],
        {
          ...plugin[1],
          androidAppId: androidAdMobId,
          iosAppId: iosAdMobId,
        },
      ];
    }
    return plugin;
  });

  if (process.env.EXPO_PROJECT_ID?.trim()) {
    const projectId = process.env.EXPO_PROJECT_ID.trim();
    expo.extra = {
      ...expo.extra,
      eas: { ...(expo.extra?.eas || {}), projectId },
    };
    expo.updates = {
      ...expo.updates,
      url: `https://u.expo.dev/${projectId}`,
    };
  }

  return { expo };
};
