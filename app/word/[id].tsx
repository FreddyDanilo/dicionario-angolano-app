import { getWord } from "@/data-access/get-word";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FavoriteWord } from "@/components/features/word/favorite-toggle";
import { WordHeader } from "@/components/features/word/header";
import { useWordReview } from "@/components/features/word/hooks/use-word-review";
import { WordTabBar } from "@/components/features/word/tab-bar";
import { WordTabContent } from "@/components/features/word/tab-content";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { AdaptiveBannerAd } from "@/components/ui/adaptive-banner-ad";
import { NativeWordAdCard } from "@/components/ui/native-word-ad-card";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useLanguage } from "@/context/language-context";
import type { AppScreenOptions } from "@/types/navigation";
import type { WordViewSource } from "@/services/analytics";

/**
 * Route screen for `/word/[id]`.
 *
 * Resolves the word from the route id and shows its definition, examples and
 * related words in tabs, with the favorite toggle in the header. Viewing a word
 * feeds the review prompt and interstitial counters.
 *
 * @returns The word detail screen, or a recoverable fallback when the id is
 *   missing or unknown.
 */
export default function Word() {
  const { id, source } = useLocalSearchParams<{ id: string; source?: string }>();
  const [activeTab, setActiveTab] = useState("definicao");
  const insets = useSafeAreaInsets();
  const { locale, t } = useLanguage();
  const tabs = useMemo(
    () => [
      { id: "definicao", label: t.tabDefinition },
      { id: "exemplos", label: t.tabExamples },
      { id: "relacionados", label: t.tabRelated },
    ],
    [t.tabDefinition, t.tabExamples, t.tabRelated]
  );
  const wordId = Array.isArray(id) ? id[0] : id;
  const { word } = getWord({ word: wordId });
  useWordReview(word, (source as WordViewSource | undefined) ?? "direct");
  const changeTab = useCallback((newTabId: string) => {
    setActiveTab(newTabId);
  }, []);

  const screenOptions = useMemo<AppScreenOptions>(() => {
    if (!word) {
      return {
        headerStyle: { backgroundColor: "#fff" },
        headerTintColor: "#000",
        headerBackTitle: "",
        headerShadowVisible: false,
        title: "",
      };
    }
    return {
      headerStyle: { backgroundColor: "#fff" },
      headerTintColor: "#000",
      headerRight: () => <FavoriteWord word={word.word} />,
      headerBackTitle: "",
      headerShadowVisible: false,
      title: "",
      headerBottom: () => (
        <View style={styles.headerContainer}>
          <View style={styles.wordHeaderWrapper}>
            <WordHeader word={word} />
          </View>
          <WordTabBar tabs={tabs} activeTab={activeTab} onTabChange={changeTab} />
        </View>
      ),
    };
  }, [word, tabs, activeTab, changeTab]);

  if (!word || !wordId) {
    return (
      <View style={styles.fallbackContainer}>
        <Stack.Screen options={screenOptions} />
        <Text style={styles.fallbackTitle}>
          {locale === "en" ? "Word not found" : "Palavra indisponível"}
        </Text>
        <Text style={styles.fallbackDescription}>
          {locale === "en"
            ? "We could not find this entry in the dictionary."
            : "Não foi possível encontrar esta palavra no dicionário."}
        </Text>
        <SpringPressable
          scaleTo={0.96}
          style={styles.fallbackButton}
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/");
            }
          }}
        >
          <Text style={styles.fallbackButtonText}>
            {locale === "en" ? "Go back" : "Voltar"}
          </Text>
        </SpringPressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={screenOptions} />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 200 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentArea}>
          <WordTabContent activeTab={activeTab} word={word} />
          <View style={styles.footerAd}>
            <NativeWordAdCard
              screen="word_detail"
              word={word.word}
              category={word.partOfSpeech?.[0]}
            />
          </View>
        </View>
        <View style={{ height: 20 + insets.bottom }} />
      </ScrollView>
      <AdaptiveBannerAd
        screen="word_detail"
        word={word.word}
        category={word.partOfSpeech?.[0]}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },
  fallbackContainer: {
    flex: 1,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 12,
  },
  fallbackTitle: {
    fontSize: 20,
    fontFamily: "SpaceGrotesk_700Bold",
    color: "#000",
    textAlign: "center",
  },
  fallbackDescription: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["500"],
    textAlign: "center",
    maxWidth: 280,
  },
  fallbackButton: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: "#000",
  },
  fallbackButtonText: {
    fontSize: 15,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: "#fff",
  },
  headerContainer: {
    paddingTop: 8,
    paddingBottom: 0,
  },
  wordHeaderWrapper: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 20,
  },
  contentArea: {
    paddingHorizontal: 20,
  },
  footerAd: {
    marginTop: 28,
  },
});
