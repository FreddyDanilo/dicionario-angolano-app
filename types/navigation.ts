import type { NativeStackNavigationOptions } from "expo-router";
import type { ReactNode } from "react";

/**
 * Screen options used by the app's custom header.
 *
 * Expo Router types `headerBottom` as unknown, so the screens and the header
 * component agree on this intersection instead of casting at every call site.
 */
export type AppScreenOptions = NativeStackNavigationOptions & {
  /** Extra row rendered below the custom header (for example the search bar). */
  headerBottom?: () => ReactNode;
};
