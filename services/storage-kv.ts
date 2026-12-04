import { createMMKV } from "react-native-mmkv";

/**
 * Shared MMKV key-value store for synchronous, persistent app data.
 *
 * Side effect: creates (and opens) the default MMKV instance on first import.
 */
export const storage = createMMKV();

const HAS_MIGRATED_KEY = "has_migrated_to_mmkv";

/**
 * Key-value store adapter backed directly by MMKV, providing both synchronous
 * reads and an async API for seamless migration away from legacy AsyncStorage.
 */
export const KVStore = {
  getItemSync: (key: string): string | null => {
    const str = storage.getString(key);
    if (str !== undefined) return str;
    const num = storage.getNumber(key);
    if (num !== undefined) return String(num);
    const bool = storage.getBoolean(key);
    if (bool !== undefined) return String(bool);
    return null;
  },
  getItem: (key: string): Promise<string | null> => {
    return Promise.resolve(KVStore.getItemSync(key));
  },
  setItem: (key: string, value: string): Promise<void> => {
    storage.set(key, value);
    return Promise.resolve();
  },
  removeItem: (key: string): Promise<void> => {
    storage.remove(key);
    return Promise.resolve();
  },
};

/**
 * Synchronous check for whether legacy AsyncStorage data has already been
 * migrated to MMKV, allowing cold starts to skip blocking on an async effect.
 *
 * @returns `true` when migration has already completed.
 */
export const isStorageMigratedSync = (): boolean => {
  try {
    return storage.getBoolean(HAS_MIGRATED_KEY) === true;
  } catch {
    return false;
  }
};

/**
 * Migrate data from legacy AsyncStorage to MMKV on first app launch.
 * Dynamically imports AsyncStorage only when migration has not yet completed
 * so migrated users never initialize the legacy native module.
 */
export const runStorageMigration = async () => {
  if (storage.getBoolean(HAS_MIGRATED_KEY)) {
    return;
  }

  try {
    const { default: AsyncStorage } = await import(
      "@react-native-async-storage/async-storage"
    );
    const keys = await AsyncStorage.getAllKeys();

    for (const key of keys) {
      try {
        const value = await AsyncStorage.getItem(key);
        if (value !== null) {
          storage.set(key, value);
        }
      } catch (e) {
        if (__DEV__) {
          console.warn(`Failed to migrate key: ${key}`, e);
        }
      }
    }

    storage.set(HAS_MIGRATED_KEY, true);
  } catch (error) {
    if (__DEV__) {
      console.error("[Storage] Migration failed", error);
    }
  }
};
