import "react-native-gesture-handler";

import { ErrorBoundary } from "@/components/error-boundary";
import { CustomHeader } from "@/components/layout/custom-header";
import { CustomSplashScreen } from "@/components/layout/splash-screen";
import { AttPrePromptGate } from "@/components/features/legal/att-preprompt-modal";
import { LegalConsentGate } from "@/components/features/legal/legal-consent-modal";
import { AdsProvider } from "@/context/ads-context";
import { AppProvider } from "@/context/app-context";
import {
  CurrentRouteKeyProvider,
  ScreenBlurProvider,
  ScreenBlurTarget,
} from "@/context/screen-blur-context";
import { DictionaryProvider } from "@/context/dictionary-context";
import { FavoritesProvider } from "@/context/favorites-context";
import { LanguageProvider } from "@/context/language-context";
import { MonetizationProvider, useMonetization } from "@/context/monetization-context";
import { CORE_FONTS, SECONDARY_FONTS } from "@/fonts";
import { useAppSetup } from "@/hooks/use-app-setup";
import { useScreenTracking } from "@/services/analytics";
import { installGlobalErrorHandler } from "@/services/global-error-handler";
import { isStorageMigratedSync, runStorageMigration } from "@/services/storage-kv";
import { afterInteractions } from "@/utils/event-loop";
import { loadAsync as loadFontsAsync, useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { Platform, TurboModuleRegistry } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

if (Platform.OS === "android") {
  TurboModuleRegistry.get("RNGestureHandlerModule");
}

installGlobalErrorHandler();
void SplashScreen.preventAutoHideAsync();

/**
 * Runs the startup sequence once the fonts are available.
 *
 * @param props Component props.
 * @param props.loaded Whether the fonts finished loading.
 * @param props.error Font loading error, if any.
 */
function AppSetup({ loaded, error }: { loaded: boolean; error: unknown }) {
  const { setIsAdSdkReady, setConsent, consent } = useMonetization();
  useAppSetup(loaded, error, setIsAdSdkReady, setConsent);
  useScreenTracking(consent.analyticsAllowed);
  return null;
}

/**
 * Root route layout for the app's navigation stack.
 *
 * Mounts the language, dictionary, monetization, app, favorites and ads
 * providers, installs the custom header, and keeps the tree hidden behind the
 * legal consent gate and the animated splash screen. The storage migration runs
 * before anything is rendered.
 *
 * @returns The provider tree that hosts every route.
 */
export default function Layout() {
  const [loaded, error] = useFonts(CORE_FONTS);
  const [isMigrated, setIsMigrated] = useState<boolean>(() => isStorageMigratedSync());
  const [isSplashAnimationFinished, setIsSplashAnimationFinished] = useState(false);

  useEffect(() => {
    if (!loaded && !error) return;
    let cancelled = false;
    void afterInteractions().then(() => {
      if (cancelled) return;
      void loadFontsAsync(SECONDARY_FONTS).catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [loaded, error]);

  useEffect(() => {
    if (isMigrated) return;
    void runStorageMigration().then(() => setIsMigrated(true));
  }, [isMigrated]);

  const handleSplashFinish = useCallback(() => {
    setIsSplashAnimationFinished(true);
  }, []);

  if ((!loaded && !error) || !isMigrated) {
    return null;
  }

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LanguageProvider>
          <DictionaryProvider>
            <MonetizationProvider>
              <AppProvider>
                <FavoritesProvider>
                  <AdsProvider>
                    <AppSetup loaded={loaded} error={error} />
                    <StatusBar style="dark" />

                    <ScreenBlurProvider>
                      <Stack
                        screenLayout={({ route, children }) => (
                          <CurrentRouteKeyProvider routeKey={route.key}>
                            <ScreenBlurTarget routeKey={route.key} style={{ backgroundColor: "#fff" }}>
                              {children}
                            </ScreenBlurTarget>
                          </CurrentRouteKeyProvider>
                        )}
                        screenOptions={{
                          header: (props) => <CustomHeader {...props} />,
                          headerStyle: { backgroundColor: "#fff" },
                          headerTintColor: "#000",
                          animation: "fade_from_bottom",
                          contentStyle: { backgroundColor: "#fff" },
                          headerShadowVisible: false,
                          /** Flutua sobre o conteúdo: o blur precisa de o amostrar por baixo. */
                          headerTransparent: true,
                        }}
                      />
                    </ScreenBlurProvider>

                    <LegalConsentGate />
                    <AttPrePromptGate ready={isSplashAnimationFinished} />

                    {!isSplashAnimationFinished && (
                      <CustomSplashScreen onFinish={handleSplashFinish} />
                    )}
                  </AdsProvider>
                </FavoritesProvider>
              </AppProvider>
            </MonetizationProvider>
          </DictionaryProvider>
        </LanguageProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
