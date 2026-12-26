import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import * as Localization from "expo-localization";
import { getTranslation, Locale, Translations } from "@/i18n";
import { AnalyticsService } from "@/services/analytics";
import { storage } from "@/services/storage-kv";
const STORAGE_KEY = "@angolino/locale";
/**
 * Active locale and translation helpers exposed by
 * {@link LanguageProvider}.
 */
interface LanguageContextValue {
  /** Active locale, restored from storage or detected from the device. */
  locale: Locale;
  /** Translation table for the active locale. */
  t: Translations;
  /** Switches the locale and persists the choice. */
  setLocale: (locale: Locale) => void;
  /** Flips between `pt` and `en`. */
  toggleLocale: () => void;
}
const LanguageContext = createContext<LanguageContextValue | null>(null);
function detectDeviceLocale(): Locale {
  try {
    const locales = Localization.getLocales();
    const deviceLocale = locales?.[0]?.languageCode ?? "";
    return deviceLocale.toLowerCase().startsWith("pt") ? "pt" : "en";
  } catch {
    return "pt";
  }
}
/**
 * Provides the active locale and its translation table.
 *
 * Owns the locale state: it starts from the device language (Portuguese when
 * the device locale starts with "pt", English otherwise, and Portuguese if
 * detection fails), then restores any saved choice from AsyncStorage. The
 * consumer hook {@link useLanguage} returns the locale, its translations and
 * the two setters.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
function resolveInitialLocaleSync(): Locale {
  try {
    const saved = storage.getString(STORAGE_KEY);
    if (saved === "pt" || saved === "en") {
      return saved;
    }
  } catch {
    /** Fall back to device locale if MMKV is unavailable. */
  }
  return detectDeviceLocale();
}

/**
 * Provides the active locale and its translation table, hydrated synchronously
 * from MMKV to avoid a cold-start double render.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => resolveInitialLocaleSync());
  const setLocale = useCallback((newLocale: Locale) => {
    setLocaleState(newLocale);
    try {
      storage.set(STORAGE_KEY, newLocale);
    } catch {
      /** Ignore MMKV write failure so locale change still takes effect in memory. */
    }

    AnalyticsService.logEvent("language_changed", { locale: newLocale });
    AnalyticsService.setUserProperties({ locale: newLocale, app_language: newLocale });
  }, []);
  const toggleLocale = useCallback(() => {
    setLocale(locale === "pt" ? "en" : "pt");
  }, [locale, setLocale]);
  const t = useMemo(() => getTranslation(locale), [locale]);
  const value = useMemo<LanguageContextValue>(
    () => ({ locale, t, setLocale, toggleLocale }),
    [locale, t, setLocale, toggleLocale]
  );
  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}
/**
 * Reads the language context.
 *
 * @returns The active locale, its translations and the locale setters from
 * {@link LanguageProvider}.
 * @throws When used outside of {@link LanguageProvider}.
 */
export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}
