import { Alert, Text, StyleSheet } from "react-native";
import { Word } from "@/types/word";
import { router } from "expo-router";
import { getAudio } from "@/data-access/get-audio";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { tailwindColors } from "@/constants/tailwind-colors";
import { FeedCard } from "@/components/features/words/cards/feed-card";
import { useLanguage } from "@/context/language-context";
import { useApp } from "@/context/app-context";
import type { WordViewSource } from "@/services/analytics";
interface Props {
  item: Word;
}
/**
 * Feed row for a word in the dictionary list.
 *
 * Opens the word on press and shows the sensitive-word alert on long press.
 *
 * @param item — Word to render.
 */
export function Item({ item }: Props) {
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
      hasSensitive={item.isSensitive}
      hasExamples={!!hasExamples}
      hasAudio={!!hasAudio}
    >
      <Text style={styles.wordText}>{capitalizeFirst(item.word)}</Text>
    </FeedCard>
  );
}
const styles = StyleSheet.create({
  wordText: {
    fontSize: 17,
    fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["900"],
    flex: 1,
  },
});
