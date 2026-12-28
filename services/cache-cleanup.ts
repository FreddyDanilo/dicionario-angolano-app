import { Image } from "expo-image";
import { Paths } from "expo-file-system";

const FONT_EXTENSIONS = [".ttf", ".otf", ".ttc", ".woff", ".woff2"];
const PRESERVED_PREFIXES = ["ExponentAsset-", "com.apple."];
const PRESERVED_DIRS = new Set(["ExponentExperienceData"]);

/**
 * Cache entries that must never be deleted on startup.
 *
 * `expo-asset` / `expo-font` store content-addressed `ExponentAsset-*` files in
 * `Paths.cache` and register them with CoreText on iOS. Deleting them leaves a
 * live CoreText handle pointing to a missing file, causing all glyphs to render
 * as `?` tofu boxes.
 *
 * @param name Entry filename in the cache directory.
 * @returns `true` when the entry must be preserved.
 */
export function isPreservedCacheEntry(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    PRESERVED_PREFIXES.some((prefix) => name.startsWith(prefix)) ||
    PRESERVED_DIRS.has(name) ||
    FONT_EXTENSIONS.some((ext) => lower.endsWith(ext))
  );
}

/**
 * Empties disposable entries from the app cache directory and the expo-image caches,
 * while preserving Expo-managed assets and registered font files.
 *
 * @returns The number of cache entries that were removed.
 */
export function clearAppCache(): number {
  const cache = Paths.cache;
  if (!cache.exists) return 0;

  let removed = 0;

  for (const entry of cache.list()) {
    if (entry.name && isPreservedCacheEntry(entry.name)) {
      continue;
    }

    try {
      entry.delete();
      removed += 1;
    } catch (error) {
      if (__DEV__) {
        console.warn("[Service/CacheCleanup] failed to delete entry:", error);
      }
    }
  }

  void Image.clearDiskCache();
  void Image.clearMemoryCache();

  return removed;
}
