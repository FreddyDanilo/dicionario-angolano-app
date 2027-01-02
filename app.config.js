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

/** Loads `.env.local` if present so local CLI commands (`eas`, `npm run release`) see owner overrides. */
function loadLocalEnv() {
  const envFile = path.join(__dirname, ".env.local");
  if (!fs.existsSync(envFile)) return;
  const lines = fs.readFileSync(envFile, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function resolveGoogleServicesFile(envKey, localPath, mockPath) {
  const fromEnv = process.env[envKey];
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();

  const absLocal = path.join(__dirname, localPath);
  if (fs.existsSync(absLocal)) return localPath;

  return mockPath;
}

module.exports = () => {
  loadLocalEnv();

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

  const existingAdsPlugin = (expo.plugins || []).find(
    (plugin) => Array.isArray(plugin) && plugin[0] === "react-native-google-mobile-ads",
  );
  const baseAndroidAdMobId = existingAdsPlugin?.[1]?.androidAppId?.trim();
  const baseIosAdMobId = existingAdsPlugin?.[1]?.iosAppId?.trim();

  const isDevProfile =
    process.env.EAS_BUILD_PROFILE === "development" ||
    process.env.APP_ENV === "development";

  const androidAdMobId =
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID?.trim() ||
    baseAndroidAdMobId ||
    (isDevProfile ? GOOGLE_TEST_ADMOB_ANDROID_APP_ID : "");
  const iosAdMobId =
    process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID?.trim() ||
    baseIosAdMobId ||
    (isDevProfile ? GOOGLE_TEST_ADMOB_IOS_APP_ID : "");

  if (!androidAdMobId || !iosAdMobId) {
    throw new Error(
      "Missing production AdMob App IDs: configure app.json or EXPO_PUBLIC_ADMOB_*_APP_ID.",
    );
  }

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

  const projectId = process.env.EXPO_PROJECT_ID?.trim();
  if (projectId) {
    expo.extra = {
      ...expo.extra,
      eas: { ...(expo.extra?.eas || {}), projectId },
    };
    expo.updates = {
      ...expo.updates,
      enabled: true,
      url: `https://u.expo.dev/${projectId}`,
    };
  }

  return { expo };
};
