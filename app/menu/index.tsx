import { expo } from "@/app.json";
import { WORDS } from "@/assets/database/database";
import { tailwindColors } from "@/constants/tailwind-colors";
import { URL } from "@/constants/urls";
import { router, Stack } from "expo-router";
import { useState } from "react";
import {
  LayoutAnimation,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BookOpen,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  Info,
  Lock,
  PlayCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react-native";
import { MenuRow } from "@/components/ui/menu-row";
import { MenuAccordion } from "@/components/ui/menu-accordion";
import { useLanguage } from "@/context/language-context";
import { useRewardedAdFree } from "@/hooks/use-rewarded-ad-free";
const openLink = (link: string): void => {
  void Linking.openURL(link).catch(() => {});
};
/**
 * Route screen for `/menu`.
 *
 * Settings hub with expandable app-information and search-tip sections, plus
 * rows for rating the app, the website, the privacy policy, the terms of use,
 * the privacy options form and the current version. External links are opened
 * with the platform link handler; other rows navigate with Expo Router.
 *
 * @returns The settings screen.
 */
export default function Menu() {
  const insets = useSafeAreaInsets();
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const { t } = useLanguage();
  const {
    isRewardedAvailable,
    isAdFreeActive,
    adFreeRemainingMs,
    isLoading: isRewardedLoading,
    watchAdForAdFree,
  } = useRewardedAdFree();
  const remainingMinutes = Math.max(1, Math.ceil(adFreeRemainingMs / 60_000));
  const toggleSection = (section: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedSection(expandedSection === section ? null : section);
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: "#fff" },
          headerBlurEffect: undefined,
          headerShadowVisible: false,
          headerTintColor: "#000",
          headerBackTitle: "",
          title: "",
          headerRight: undefined,
        }}
      />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={{ paddingTop: insets.top + 54, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.largeTitleContainer}>
          <Text style={styles.largeTitle}>{t.settingsTitle}</Text>
        </View>
        <View style={styles.container}>
          <View style={styles.card}>
            <MenuRow
              icon={GraduationCap}
              title={t.menuExercises}
              rightIcon={ChevronRight}
              onPress={() => router.navigate("/exercises")}
            />
            {isAdFreeActive ? (
              <>
                <View style={styles.separator} />
                <MenuRow
                  icon={Sparkles}
                  title={t.menuAdFreeActive}
                  rightText={t.menuAdFreeRemaining(remainingMinutes)}
                />
              </>
            ) : isRewardedAvailable ? (
              <>
                <View style={styles.separator} />
                <MenuRow
                  icon={PlayCircle}
                  title={isRewardedLoading ? t.menuAdFreeLoading : t.menuAdFreeTitle}
                  rightIcon={ChevronRight}
                  onPress={() => {
                    watchAdForAdFree();
                  }}
                />
              </>
            ) : null}
          </View>
          <View style={styles.card}>
            <MenuAccordion
              icon={BookOpen}
              title={t.menuAbout}
              isExpanded={expandedSection === "sobre"}
              onToggle={() => toggleSection("sobre")}
            >
              <Text style={styles.text}>{t.menuAboutText}</Text>
              <Text style={styles.text}>
                {t.menuWordsCount(WORDS.length)}
              </Text>
            </MenuAccordion>
            <View style={styles.separator} />
            <MenuAccordion
              icon={Search}
              title={t.menuHowToSearch}
              isExpanded={expandedSection === "como-consultar"}
              onToggle={() => toggleSection("como-consultar")}
            >
              <Text style={styles.text}>{t.menuHowToSearchText1}</Text>
              <Text style={styles.text}>
                {t.menuHowToSearchText2}
                <Text style={styles.boldText}>kwanza</Text> ou{" "}
                <Text style={styles.boldText}>cuanza</Text>).
              </Text>
            </MenuAccordion>
          </View>
          <View style={styles.card}>
            <MenuRow icon={Star} title={t.menuRateApp} rightIcon={ChevronRight}
              onPress={() =>
                openLink(
                  Platform.OS === "ios"
                    ? "https://apps.apple.com/us/app/dicion%C3%A1rio-angolano/id6754894580"
                    : "market://details?id=com.freddudo.dicionariodeportuguesangola&showAllReviews=true"
                )
              }
            />
            <View style={styles.separator} />
            <MenuRow icon={Globe} title={t.menuWebsite} rightIcon={ExternalLink} rightIconSize={20} onPress={() => openLink(URL.website)} />
            <View style={styles.separator} />
            <MenuRow icon={ShieldCheck} title={t.menuPrivacyPolicy} rightIcon={ChevronRight} onPress={() => router.navigate("/privacy-policy")} />
            <View style={styles.separator} />
            <MenuRow icon={FileText} title={t.menuTerms} rightIcon={ChevronRight} onPress={() => router.navigate("/terms-of-use")} />
            <View style={styles.separator} />
            <MenuRow
              icon={Lock}
              title={t.privacySettingsTitle}
              rightIcon={ChevronRight}
              onPress={() => router.navigate("/privacy-settings")}
            />
            <View style={styles.separator} />
            <MenuRow icon={Info} title={t.menuVersion} rightText={expo.version} />
          </View>
        </View>
      </ScrollView>
    </>
  );
}
const styles = StyleSheet.create({
  scrollView: {
    backgroundColor: "#fff",
  },
  largeTitleContainer: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 24,
  },
  largeTitle: {
    fontSize: 32,
    fontFamily: "SpaceGrotesk_700Bold",
    color: "#000",
  },
  container: {
    paddingHorizontal: 16,
    gap: 20,
    width: "100%",
  },
  card: {
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 20,
    overflow: "hidden",
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: tailwindColors.gray["200"],
    marginLeft: 60,
  },
  text: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["600"],
  },
  boldText: {
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["800"],
  },
});
