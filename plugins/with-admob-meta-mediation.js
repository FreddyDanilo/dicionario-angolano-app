const { withAppBuildGradle, withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const META_ANDROID_ADAPTER_VERSION = "6.22.1.0";
const META_ANDROID_DEPENDENCY = `implementation("com.google.ads.mediation:facebook:${META_ANDROID_ADAPTER_VERSION}")`;
const META_IOS_POD_LINE = "  pod 'GoogleMobileAdsMediationFacebook', '~> 6.22'";

/**
 * Expo config plugin that wires Google AdMob Mediation for Meta Audience Network (Bidding)
 * on both Android (`com.google.ads.mediation:facebook`) and iOS (`GoogleMobileAdsMediationFacebook`).
 *
 * Consumer ProGuard/R8 rules are shipped inside the AAR itself and merged automatically by AGP,
 * so no extra `-keep` rules are added to `proguard-rules.pro`.
 */
const withAdMobMetaMediation = (config) => {
  config = withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== "groovy") {
      throw new Error(
        "with-admob-meta-mediation: android/app/build.gradle is not Groovy; update the plugin for the new template.",
      );
    }

    const contents = modConfig.modResults.contents;
    if (contents.includes("com.google.ads.mediation:facebook")) {
      return modConfig;
    }

    const anchor = 'implementation("com.facebook.react:react-android")';
    if (!contents.includes(anchor)) {
      throw new Error(
        "with-admob-meta-mediation: could not find react-android dependency anchor in android/app/build.gradle.",
      );
    }

    modConfig.modResults.contents = contents.replace(
      anchor,
      `${anchor}\n    ${META_ANDROID_DEPENDENCY}`,
    );

    return modConfig;
  });

  config = withDangerousMod(config, [
    "ios",
    (modConfig) => {
      const podfilePath = path.join(modConfig.modRequest.projectRoot, "ios", "Podfile");
      if (!fs.existsSync(podfilePath)) {
        return modConfig;
      }

      const podfileContent = fs.readFileSync(podfilePath, "utf-8");
      if (podfileContent.includes("GoogleMobileAdsMediationFacebook")) {
        return modConfig;
      }

      const anchor = "  use_expo_modules!";
      if (!podfileContent.includes(anchor)) {
        throw new Error(
          "with-admob-meta-mediation: could not find use_expo_modules! anchor in ios/Podfile.",
        );
      }

      const updated = podfileContent.replace(anchor, `${anchor}\n${META_IOS_POD_LINE}`);
      fs.writeFileSync(podfilePath, updated, "utf-8");
      return modConfig;
    },
  ]);

  return config;
};

withAdMobMetaMediation.META_ANDROID_ADAPTER_VERSION = META_ANDROID_ADAPTER_VERSION;
withAdMobMetaMediation.META_ANDROID_DEPENDENCY = META_ANDROID_DEPENDENCY;
withAdMobMetaMediation.META_IOS_POD_LINE = META_IOS_POD_LINE;

module.exports = withAdMobMetaMediation;
