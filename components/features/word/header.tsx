import { PlaySound } from "@/components/features/word/play-sound";
import { ShareWordButton } from "@/components/features/word/share-word-button";
import { Word } from "@/types/word";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { StyleSheet, Text, View } from "react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
/**
 * Word title row: the capitalized headword with its syllable split and a
 * pronunciation button, plus the share action on the right.
 *
 * @param word - Word whose headword, syllables and audio are shown.
 */
export function WordHeader({ word }: { word: Word }) {
  return (
    <View style={styles.container}>
      <View style={styles.leftContainer}>
        <View>
          <Text style={[styles.wordText, {fontSize: word.word.length > 18 ? 24 : 36}]}>
          {capitalizeFirst(word.word)}
        </Text>
        <Text style={[styles.wordText, {fontSize: 14, color: tailwindColors.gray["500"]}]}>{word.syllables}</Text>
        </View>
        <View style={{ transform: [{ translateY: -6 }] }}>
          <PlaySound word={word.word} />
        </View>
      </View>
      <ShareWordButton word={word} />
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  leftContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  wordText: {
    fontFamily: "SpaceGrotesk_700Bold",
    color: tailwindColors.gray["900"],
  },
});
