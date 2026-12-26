import { Brand } from "@/components/ui/brand";
import { AdaptiveBannerAd } from "@/components/ui/adaptive-banner-ad";
import { UpdateButton } from "@/components/ui/update-button";
import { UpdateReadyBar } from "@/components/ui/update-ready-bar";
import { Menu } from "lucide-react-native";
import { router, Stack } from "expo-router";
import { Text, View, StyleSheet } from "react-native";
import { Words } from "../components/features/words";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { SearchBar } from "@/components/features/search/search-bar";
import { useApp } from "@/context/app-context";
import { useLanguage } from "@/context/language-context";
import type { AppScreenOptions } from "@/types/navigation";
function LanguageToggle() {
  const { locale, toggleLocale, t } = useLanguage();
  return (
    <SpringPressable
      onPress={toggleLocale}
      style={styles.langButton}
      accessibilityLabel={t.changeLanguage}
    >
      <Text style={styles.langText}>
        {locale === "pt" ? "🇦🇴" : "🇬🇧"}
      </Text>
    </SpringPressable>
  );
}
function MenuButton() {
  const { t } = useLanguage();
  return (
    <SpringPressable
      onPress={() => router.push("/menu")}
      style={styles.menuButton}
      accessibilityLabel={t.openMenu}
    >
      <Menu size={24} color="black" />
    </SpringPressable>
  );
}
/**
 * Route screen for `/`, the dictionary home.
 *
 * Lists the dictionary entries through `<Words />` and puts the search bar in
 * the header's bottom slot. The header also exposes the language toggle, which
 * persists the chosen locale, and a button that navigates to `/menu`.
 *
 * @returns The home screen with the word list.
 */
export default function App() {
  const { hasAppUpdate } = useApp();

  const screenOptions: AppScreenOptions = {
    headerRight: () => (
      <View style={styles.headerRight}>
        <LanguageToggle />
        <MenuButton />
      </View>
    ),
    contentStyle: { backgroundColor: "#fff" },
    headerLeft: () => (hasAppUpdate ? <UpdateButton /> : <Brand />),
    title: "",
    headerShadowVisible: false,
    headerBottom: () => <SearchBar />,
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen options={screenOptions} />
      <Words />
      <AdaptiveBannerAd screen="home" />
      <UpdateReadyBar />
    </View>
  );
}
const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#fff",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  langButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  langText: {
    fontSize: 20,
  },
  menuButton: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 4,
  },
});
