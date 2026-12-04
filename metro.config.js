// Learn more https://docs.expo.io/guides/customizing-metro
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const rootDirPattern = (dir) => new RegExp(`^${escapeRegExp(path.resolve(__dirname, dir))}[/\\\\]`);

const blockListArray = Array.isArray(config.resolver.blockList)
  ? config.resolver.blockList
  : config.resolver.blockList
    ? [config.resolver.blockList]
    : [];

config.resolver.blockList = [
  ...blockListArray,
  /.*\.test\.[tj]sx?$/,
  /.*\.spec\.[tj]sx?$/,
  /\/__tests__\//,
  rootDirPattern("scripts"),
  rootDirPattern("docs"),
  rootDirPattern(".release"),
  rootDirPattern("artifacts"),
];

/**
 * Enables `inlineRequires` so Metro defers module evaluation until first binding
 * use instead of evaluating the full `expo-router/entry` graph on startup.
 */
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: true,
    inlineRequires: true,
  },
});

module.exports = config;
