import { tailwindColors } from "@/constants/tailwind-colors";
import { getAudio } from "@/data-access/get-audio";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { router } from "expo-router";
import { Alert, StyleSheet, Text } from "react-native";
import { Example } from "@/types/word";
import { FeedCard } from "@/components/features/words/cards/feed-card";
import { useLanguage } from "@/context/language-context";
import { useApp } from "@/context/app-context";
import type { WordViewSource } from "@/services/analytics";
/** Props for the {@link ItemMean} row. */
interface Props {
  item: {
    /** Headword the row links to. */
    word: string;
    /** Meaning text shown under the word. */
    mean: string;
    /** Flags the word as sensitive, enabling the long-press alert. */
    isSensitive?: boolean;
    /** Examples that enable the examples icon when present. */
    examples?: Example[];
  };
  /** Renders the row with the English meanings background. */
  isEN?: boolean;
}
/**
 * Feed row for a single meaning, used for search results and synonym lists.
 *
 * Opens the word on press and, for sensitive words, shows an alert on long
 * press.
 *
 * @param item — Word, meaning text and the flags used by the row.
 * @param isEN — Renders the English meanings background variant.
 */
export function ItemMean({ item, isEN }: Props) {
  const { t } = useLanguage();
  const { searchValue } = useApp();
  const handleWordClick = () => {
    const source: WordViewSource = searchValue ? "search" : "list";
    router.navigate({ pathname: "/word/[id]", params: { id: item.word, source } });
  };
  const hasAudio = getAudio(item.word);
  const hasExamples = item.examples;
  return (
    <FeedCard
      onPress={handleWordClick}
      onLongPress={() =>
        item.isSensitive
          ? Alert.alert(t.sensitiveWordAlert)
          : undefined
      }
      bgColor={isEN ? tailwindColors.gray["100"] : tailwindColors.gray["50"]}
      hasSensitive={item.isSensitive}
      hasExamples={!!hasExamples}
      hasAudio={!!hasAudio}
    >
      <Text style={styles.wordText}>{capitalizeFirst(item.word)}</Text>
      <Text style={styles.meanText}>{capitalizeFirst(item.mean)}</Text>
    </FeedCard>
  );
}
const styles = StyleSheet.create({
  wordText: {
    fontSize: 17,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["900"],
  },
  meanText: {
    fontSize: 15,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["600"],
    lineHeight: 22,
  },
});
