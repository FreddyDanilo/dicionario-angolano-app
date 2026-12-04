import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from "@expo-google-fonts/space-grotesk";

/**
 * Core font faces loaded before hiding the splash screen to minimize cold-start I/O.
 */
export const CORE_FONTS = {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_700Bold,
};

/**
 * Secondary font weights loaded asynchronously after the first interactive frame.
 */
export const SECONDARY_FONTS = {
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
};

/**
 * Space Grotesk font faces registered by the app.
 */
export const FONTS = {
  ...CORE_FONTS,
  ...SECONDARY_FONTS,
};

/**
 * Family names registered by {@link FONTS}.
 *
 * `useFonts` registers each face under its key, so styles must use these
 * strings instead of the asset ids.
 */
export const FONT_FAMILY = {
  regular: "SpaceGrotesk_400Regular",
  medium: "SpaceGrotesk_500Medium",
  semibold: "SpaceGrotesk_600SemiBold",
  bold: "SpaceGrotesk_700Bold",
} as const;
