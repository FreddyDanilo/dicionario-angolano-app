import { Image } from "expo-image";
import { Paths } from "expo-file-system";

/**
 * Empties the app cache directory and the expo-image caches.
 *
 * The previous implementation read `(FileSystem as any).cacheDirectory`, a
 * property that the modern `expo-file-system` API no longer exports: it was
 * `undefined`, the cast silenced the compiler and the surrounding `try/catch`
 * swallowed the failure, so the cache was never actually cleared.
 *
 * @returns The number of cache entries that were removed.
 */
export function clearAppCache(): number {
  const cache = Paths.cache;
  if (!cache.exists) return 0;

  let removed = 0;

  for (const entry of cache.list()) {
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
