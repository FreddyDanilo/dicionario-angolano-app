import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from "react";
import { KVStore } from "@/services/storage-kv";
const FAVORITES_STORAGE_KEY = "words";
/**
 * Favourite words persisted in AsyncStorage, exposed by
 * {@link FavoritesProvider}.
 */
interface FavoritesContextType {
  /** Stored favourite words, de-duplicated. */
  favorites: string[];
  /** Returns whether `word` is already a favourite. */
  isFavorite: (word: string) => boolean;
  /** Appends a word and persists the list; resolves `false` when the word is empty or already saved. */
  addToFavorites: (word: string) => Promise<boolean>;
  /** Removes a word and persists the list; resolves `false` when it is not saved. */
  removeFromFavorites: (word: string) => Promise<boolean>;
  /** Adds or removes `word` depending on its current state. */
  toggleFavorite: (word: string) => Promise<boolean>;
  /** Whether the initial read from AsyncStorage is still running. */
  isLoading: boolean;
  /** Re-reads the favourites from storage, e.g. after a pull-to-refresh. */
  refreshFavorites: () => Promise<void>;
}
const FavoritesContext = createContext<FavoritesContextType | undefined>(
  undefined
);
/**
 * Provides the persisted favourites list.
 *
 * Owns the favourite words and the loading flag, restores them from
 * AsyncStorage on mount and writes them back on every change. The consumer
 * hook {@link useFavorites} returns the list and the mutation helpers.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
export const FavoritesProvider = ({ children }: { children: ReactNode }) => {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  /** Reads the stored favourites, de-duplicated and persisted when needed. */
  const readStoredFavorites = useCallback(async (): Promise<string[]> => {
    const storedFavorites = await KVStore.getItem(FAVORITES_STORAGE_KEY);
    if (!storedFavorites) return [];

    const parsedFavorites = JSON.parse(storedFavorites) as string[];
    const uniqueFavorites = [...new Set(parsedFavorites.filter(Boolean))];

    if (uniqueFavorites.length !== parsedFavorites.length) {
      await KVStore.setItem(
        FAVORITES_STORAGE_KEY,
        JSON.stringify(uniqueFavorites)
      );
    }

    return uniqueFavorites;
  }, []);

  /** Reloads the favourites list, used by the pull-to-refresh gesture. */
  const loadFavorites = useCallback(async () => {
    setIsLoading(true);
    try {
      setFavorites(await readStoredFavorites());
    } catch {
      setFavorites([]);
    } finally {
      setIsLoading(false);
    }
  }, [readStoredFavorites]);
  const saveFavorites = useCallback(async (newFavorites: string[]) => {
    try {
      await KVStore.setItem(
        FAVORITES_STORAGE_KEY,
        JSON.stringify(newFavorites)
      );
    } catch {}
  }, []);
  const isFavorite = useCallback(
    (word: string) => {
      return favorites.includes(word);
    },
    [favorites]
  );
  const addToFavorites = useCallback(
    async (word: string): Promise<boolean> => {
      if (!word || favorites.includes(word)) {
        return false;
      }
      try {
        const newFavorites = [...favorites, word];
        await saveFavorites(newFavorites);
        setFavorites(newFavorites);
        return true;
      } catch {
        return false;
      }
    },
    [favorites, saveFavorites]
  );
  const removeFromFavorites = useCallback(
    async (word: string): Promise<boolean> => {
      if (!word || !favorites.includes(word)) {
        return false;
      }
      try {
        const newFavorites = favorites.filter((fav) => fav !== word);
        await saveFavorites(newFavorites);
        setFavorites(newFavorites);
        return true;
      } catch {
        return false;
      }
    },
    [favorites, saveFavorites]
  );
  const toggleFavorite = useCallback(
    async (word: string): Promise<boolean> => {
      if (isFavorite(word)) {
        return await removeFromFavorites(word);
      } else {
        return await addToFavorites(word);
      }
    },
    [isFavorite, addToFavorites, removeFromFavorites]
  );
  const refreshFavorites = useCallback(async () => {
    await loadFavorites();
  }, [loadFavorites]);
  useEffect(() => {
    let active = true;

    void readStoredFavorites()
      .then((stored) => {
        if (!active) return;
        setFavorites(stored);
      })
      .catch(() => {
        if (!active) return;
        setFavorites([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [readStoredFavorites]);
  const value: FavoritesContextType = {
    favorites,
    isFavorite,
    addToFavorites,
    removeFromFavorites,
    toggleFavorite,
    isLoading,
    refreshFavorites,
  };
  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
};
/**
 * Reads the favourites context.
 *
 * @returns The favourites list and mutation helpers from
 * {@link FavoritesProvider}.
 * @throws When used outside of {@link FavoritesProvider}.
 */
export const useFavorites = (): FavoritesContextType => {
  const context = useContext(FavoritesContext);
  if (!context) {
    throw new Error(
      "useFavorites deve ser usado dentro de um FavoritesProvider"
    );
  }
  return context;
};
