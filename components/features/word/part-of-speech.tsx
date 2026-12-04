import { View, Text, StyleSheet } from "react-native";
import { BookOpen } from "lucide-react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { DetailCard } from "@/components/features/words/cards/detail-card";
import { useLanguage } from "@/context/language-context";
interface Props {
  poses: string[];
}
/**
 * Card showing a word's parts of speech as tags, followed by a short
 * description of each one in the active language.
 *
 * @param poses — Parts of speech, e.g. `["adjetivo"]`.
 */
export function WordPartOfSpeech({ poses }: Props) {
  const { t } = useLanguage();
  const getClassDescription = (partOfSpeech: string): string => {
    const key = partOfSpeech.toLowerCase() as keyof typeof t.posDescriptions;
    return t.posDescriptions[key] ?? t.posDescriptions.default;
  };
  return (
    <DetailCard
      title={poses.length > 1 ? t.partOfSpeechPlural : t.partOfSpeechSingular}
      icon={BookOpen}
    >
      <View style={styles.content}>
        <View style={styles.tagContainer}>
          {poses.map((pos, index) => (
            <View key={index} style={styles.tag}>
              <Text style={styles.tagText}>{pos}</Text>
            </View>
          ))}
        </View>
        {poses.map((pos, index) => (
          <Text key={index} style={styles.descriptionText}>
            <Text style={{ fontFamily: "SpaceGrotesk_600SemiBold", color: tailwindColors.gray["900"] }}>{pos.charAt(0).toUpperCase() + pos.slice(1)}: </Text>
            {getClassDescription(pos)}
          </Text>
        ))}
      </View>
    </DetailCard>
  );
}
const styles = StyleSheet.create({
  content: {
    gap: 8,
  },
  tagContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tag: {
    backgroundColor: tailwindColors.gray["200"],
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  tagText: {
    fontSize: 13,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["800"],
    textTransform: "capitalize",
  },
  descriptionText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["600"],
  },
});
