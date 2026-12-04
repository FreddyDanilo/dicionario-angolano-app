const { withXcodeProject, withDangerousMod } = require("@expo/config-plugins");
const { mergeContents } = require("@expo/config-plugins/build/utils/generateCode");
const fs = require("node:fs");
const path = require("node:path");

const PODFILE_SNIPPET = [
  "    installer.pods_project.targets.each do |pod_target|",
  "      pod_target.build_configurations.each do |build_config|",
  "        if build_config.name == 'Release'",
  "          build_config.build_settings['DEAD_CODE_STRIPPING'] = 'YES'",
  "          build_config.build_settings['SWIFT_OPTIMIZATION_LEVEL'] = '-Osize'",
  "        end",
  "      end",
  "    end",
].join("\n");

function applyReleaseBuildSettings(xcodeProject) {
  const configs = xcodeProject.pbxXCBuildConfigurationSection();
  for (const key of Object.keys(configs)) {
    const entry = configs[key];
    if (!entry || typeof entry !== "object" || !entry.buildSettings) continue;
    const name = String(entry.name ?? "").replace(/"/g, "");
    if (name !== "Release") continue;

    const settings = entry.buildSettings;
    settings.DEAD_CODE_STRIPPING = "YES";
    settings.SWIFT_OPTIMIZATION_LEVEL = '"-Osize"';
    settings.SWIFT_COMPILATION_MODE = "wholemodule";
    settings.GCC_OPTIMIZATION_LEVEL = "s";

    if (settings.PRODUCT_NAME) {
      settings.DEPLOYMENT_POSTPROCESSING = "YES";
      settings.STRIP_INSTALLED_PRODUCT = "YES";
      settings.STRIP_STYLE = '"non-global"';
    }
  }
  return xcodeProject;
}

function applyPodfileSizeSettings(podfileContent) {
  if (podfileContent.includes("@generated begin ios-release-size-optimize")) {
    return podfileContent;
  }
  return mergeContents({
    tag: "ios-release-size-optimize",
    src: podfileContent,
    newSrc: PODFILE_SNIPPET,
    anchor: /^\s*post_install do \|installer\|/m,
    offset: 1,
    comment: "#",
  }).contents;
}

/**
 * Expo config plugin applying iOS Release binary size optimizations (`-Osize` + dead-code strip).
 *
 * @param {import("@expo/config-plugins").ExpoConfig} config Expo config.
 * @returns {import("@expo/config-plugins").ExpoConfig} Updated config.
 */
const withIosReleaseSizeOptimize = (config) => {
  config = withXcodeProject(config, (cfg) => {
    applyReleaseBuildSettings(cfg.modResults);
    return cfg;
  });

  config = withDangerousMod(config, [
    "ios",
    async (cfg) => {
      const podfilePath = path.join(cfg.modRequest.platformProjectRoot, "Podfile");
      if (fs.existsSync(podfilePath)) {
        const current = await fs.promises.readFile(podfilePath, "utf8");
        const updated = applyPodfileSizeSettings(current);
        if (updated !== current) {
          await fs.promises.writeFile(podfilePath, updated, "utf8");
        }
      }
      return cfg;
    },
  ]);

  return config;
};

module.exports = withIosReleaseSizeOptimize;
