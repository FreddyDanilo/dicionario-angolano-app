/** Logical names for the routes that are not word pages. */
const SCREEN_NAMES: Record<string, string> = {
  "/": "home",
  "/favorites": "favorites",
  "/history": "history",
  "/menu": "menu",
  "/notifications": "notifications",
  "/privacy-policy": "privacy_policy",
  "/terms-of-use": "terms_of_use",
};

/**
 * Maps a route path to the logical screen name used in analytics.
 *
 * Word pages are dynamic (`/word/kuanza`), so they are matched by prefix.
 * Kept free of native imports so it can be tested in isolation.
 *
 * @param pathname Route path reported by expo-router.
 * @returns A stable screen name, or `other` for unknown routes.
 */
export function screenNameFromPath(pathname: string): string {
  if (pathname.startsWith("/word/")) return "word";

  return SCREEN_NAMES[pathname] ?? "other";
}

/**
 * Returns the route class for a path, bounded to the known routes.
 *
 * Analytics must not receive the concrete word id in `screen_class`: it would
 * create one dimension value per dictionary entry. Word pages are reported as
 * the `/word/[id]` pattern instead.
 *
 * @param pathname Route path reported by expo-router.
 * @returns The route pattern (`/word/[id]`, `/favorites`, ...) or `/other`.
 */
export function screenClassFromPath(pathname: string): string {
  if (pathname.startsWith("/word/")) return "/word/[id]";
  if (pathname === "/") return "/";

  return pathname in SCREEN_NAMES ? pathname : "/other";
}
