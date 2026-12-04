import { getWord } from "@/data-access/get-word";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FavoriteWord } from "@/components/features/word/favorite-toggle";
import { WordHeader } from "@/components/features/word/header";
import { useWordReview } from "@/components/features/word/hooks/use-word-review";
import { WordTabBar } from "@/components/features/word/tab-bar";
import { WordTabContent } from "@/components/features/word/tab-content";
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
 * @returns The word detail screen, or `null` when the id is missing or the word
 *   is unknown.
 */
export default function Word() {
  const { id, source } = useLocalSearchParams<{ id: string; source?: string }>();
  const [activeTab, setActiveTab] = useState("definicao");
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const TABS = [
    { id: "definicao", label: t.tabDefinition },
    { id: "exemplos", label: t.tabExamples },
    { id: "relacionados", label: t.tabRelated },
  ];
  const wordId = Array.isArray(id) ? id[0] : id;
  const { word } = getWord({ word: wordId });
  useWordReview(word, (source as WordViewSource | undefined) ?? "direct");
  const changeTab = (newTabId: string) => {
    setActiveTab(newTabId);
  };
  if (!word || !wordId) {
    return null;
  }
  const screenOptions: AppScreenOptions = {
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
        <WordTabBar tabs={TABS} activeTab={activeTab} onTabChange={changeTab} />
      </View>
    ),
  };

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
        </View>
        <View style={{ height: 20 + insets.bottom }} />
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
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
});
