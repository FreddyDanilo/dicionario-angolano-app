import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from "react";
import { KVStore } from "@/services/storage-kv";
const FAVORITES_STORAGE_KEY = "words";
/**
 * Favourite words persisted in MMKV, exposed by {@link FavoritesProvider}.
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
  /** Whether the initial read from storage is still running. */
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
 * Owns the favourite words and the loading flag, restores them from storage on
 * mount and writes them back on every change. The consumer hook
 * {@link useFavorites} returns the list and the mutation helpers.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
export const FavoritesProvider = ({ children }: { children: ReactNode }) => {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const favoritesRef = useRef<string[]>(favorites);
  useEffect(() => {
    favoritesRef.current = favorites;
  }, [favorites]);

  const favoritesLowerSet = useMemo(
    () => new Set(favorites.map((item) => item.toLocaleLowerCase())),
    [favorites]
  );

  /** Reads the stored favourites, de-duplicated case-insensitively and persisted when needed. */
  const readStoredFavorites = useCallback(async (): Promise<string[]> => {
    const storedFavorites = await KVStore.getItem(FAVORITES_STORAGE_KEY);
    if (!storedFavorites) return [];

    const parsedFavorites = JSON.parse(storedFavorites) as string[];
    const seen = new Set<string>();
    const uniqueFavorites: string[] = [];
    for (const item of parsedFavorites) {
      if (!item) continue;
      const key = item.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueFavorites.push(item);
    }

    if (uniqueFavorites.length !== parsedFavorites.length) {
      await KVStore.setItem(
        FAVORITES_STORAGE_KEY,
        JSON.stringify(uniqueFavorites)
      );
    }

    return uniqueFavorites;
  }, []);

  /** Reloads the favourites list silently without flashing the full-screen loader. */
  const refreshFavorites = useCallback(async () => {
    try {
      const next = await readStoredFavorites();
      favoritesRef.current = next;
      setFavorites(next);
    } catch {
      favoritesRef.current = [];
      setFavorites([]);
    }
  }, [readStoredFavorites]);

  const saveFavorites = useCallback(async (newFavorites: string[]) => {
    await KVStore.setItem(
      FAVORITES_STORAGE_KEY,
      JSON.stringify(newFavorites)
    );
  }, []);

  const isFavorite = useCallback(
    (word: string) => Boolean(word) && favoritesLowerSet.has(word.toLocaleLowerCase()),
    [favoritesLowerSet]
  );

  const addToFavorites = useCallback(
    async (word: string): Promise<boolean> => {
      if (!word) return false;
      const lower = word.toLocaleLowerCase();
      if (favoritesRef.current.some((fav) => fav.toLocaleLowerCase() === lower)) {
        return false;
      }
      try {
        const newFavorites = [...favoritesRef.current, word];
        await saveFavorites(newFavorites);
        favoritesRef.current = newFavorites;
        setFavorites(newFavorites);
        return true;
      } catch {
        return false;
      }
    },
    [saveFavorites]
  );

  const removeFromFavorites = useCallback(
    async (word: string): Promise<boolean> => {
      if (!word) return false;
      const lower = word.toLocaleLowerCase();
      if (!favoritesRef.current.some((fav) => fav.toLocaleLowerCase() === lower)) {
        return false;
      }
      try {
        const newFavorites = favoritesRef.current.filter(
          (fav) => fav.toLocaleLowerCase() !== lower
        );
        await saveFavorites(newFavorites);
        favoritesRef.current = newFavorites;
        setFavorites(newFavorites);
        return true;
      } catch {
        return false;
      }
    },
    [saveFavorites]
  );

  const toggleFavorite = useCallback(
    async (word: string): Promise<boolean> => {
      const lower = word ? word.toLocaleLowerCase() : "";
      if (lower && favoritesRef.current.some((fav) => fav.toLocaleLowerCase() === lower)) {
        return await removeFromFavorites(word);
      }
      return await addToFavorites(word);
    },
    [addToFavorites, removeFromFavorites]
  );

  useEffect(() => {
    let active = true;

    void readStoredFavorites()
      .then((stored) => {
        if (!active) return;
        favoritesRef.current = stored;
        setFavorites(stored);
      })
      .catch(() => {
        if (!active) return;
        favoritesRef.current = [];
        setFavorites([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [readStoredFavorites]);

  const value = useMemo<FavoritesContextType>(
    () => ({
      favorites,
      isFavorite,
      addToFavorites,
      removeFromFavorites,
      toggleFavorite,
      isLoading,
      refreshFavorites,
    }),
    [
      favorites,
      isFavorite,
      addToFavorites,
      removeFromFavorites,
      toggleFavorite,
      isLoading,
      refreshFavorites,
    ]
  );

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
