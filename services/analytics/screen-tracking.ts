import { usePathname } from "expo-router";
import { useEffect } from "react";

import { AnalyticsService } from "./analytics-service";
import { screenClassFromPath, screenNameFromPath } from "./screens";

/**
 * Reports one `screen_view` per route change.
 *
 * `enabled` comes from the consent resolution: when the user accepts the gate,
 * the effect runs again so the screen they are on is not lost (the path itself
 * did not change at that moment).
 *
 * @param enabled - Whether consent currently allows analytics.
 */
export function useScreenTracking(enabled = true): void {
  const pathname = usePathname();

  useEffect(() => {
    AnalyticsService.logScreen(
      screenNameFromPath(pathname),
      screenClassFromPath(pathname)
    );
  }, [pathname, enabled]);
}
