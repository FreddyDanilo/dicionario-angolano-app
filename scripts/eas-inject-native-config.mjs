#!/usr/bin/env node
/**
 * EAS Build hook (`eas-build-post-install`).
 *
 * Runs inside the isolated EAS build working directory (both `eas build --local`
 * during `npm run release` and cloud EAS builds) with all EAS Secrets / Env Vars
 * already loaded in `process.env`.
 *
 * - Injects the real `EXPO_PUBLIC_ADMOB_IOS_APP_ID` into `ios/Dicionarioangolano/Info.plist`.
 * - Copies EAS File Secrets (`GOOGLE_SERVICES_JSON` / `GOOGLE_SERVICE_INFO_PLIST`)
 *   into the native Android/iOS project paths when provided.
 * - Android's AdMob App ID is injected directly via Gradle `manifestPlaceholders`
 *   in `android/app/build.gradle`.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function copyIfFileSecret(envKey, destRel) {
  const src = process.env[envKey]?.trim();
  if (!src || !existsSync(src)) return;
  const dest = join(ROOT, destRel);
  if (src === dest) return;
  copyFileSync(src, dest);
  console.log(`[eas-inject] Copied ${envKey} -> ${destRel}`);
}

copyIfFileSecret("GOOGLE_SERVICES_JSON", "google-services.json");
copyIfFileSecret("GOOGLE_SERVICES_JSON", "android/app/google-services.json");
copyIfFileSecret("GOOGLE_SERVICE_INFO_PLIST", "GoogleService-Info.plist");
copyIfFileSecret("GOOGLE_SERVICE_INFO_PLIST", "ios/Dicionarioangolano/GoogleService-Info.plist");

const iosAdMobId = process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID?.trim();
if (iosAdMobId) {
  const infoPlistPath = join(ROOT, "ios/Dicionarioangolano/Info.plist");
  if (existsSync(infoPlistPath)) {
    const content = readFileSync(infoPlistPath, "utf8");
    const updated = content.replace(
      /(<key>GADApplicationIdentifier<\/key>\s*<string>)[^<]+(<\/string>)/,
      `$1${iosAdMobId}$2`,
    );
    if (updated !== content) {
      writeFileSync(infoPlistPath, updated, "utf8");
      console.log("[eas-inject] Injected production GADApplicationIdentifier into Info.plist");
    }
  }
}

const expoProjectId = process.env.EXPO_PROJECT_ID?.trim();
if (expoProjectId) {
  const expoPlistPath = join(ROOT, "ios/Dicionarioangolano/Supporting/Expo.plist");
  if (existsSync(expoPlistPath)) {
    const content = readFileSync(expoPlistPath, "utf8");
    const updated = content
      .replace(
        /(<key>EXUpdatesEnabled<\/key>\s*)<(?:true|false)\/>/,
        "$1<true/>",
      )
      .replace(
        /(<key>EXUpdatesURL<\/key>\s*<string>)[^<]*(<\/string>)/,
        `$1https://u.expo.dev/${expoProjectId}$2`,
      );
    if (updated !== content) {
      writeFileSync(expoPlistPath, updated, "utf8");
      console.log("[eas-inject] Injected production EXUpdatesURL into Expo.plist");
    }
  }
}
