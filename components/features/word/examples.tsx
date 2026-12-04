import { Example } from "@/types/word";
import { tailwindColors } from "@/constants/tailwind-colors";
import { MessageSquare } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";
import { DetailCard } from "@/components/features/words/cards/detail-card";
import { useLanguage } from "@/context/language-context";
interface Props {
  examples: Example[] | undefined;
}
/**
 * Card with usage examples, each pairing the Angolan sentence with its
 * Portuguese and optional English translation.
 *
 * Renders nothing when there are no examples.
 *
 * @param examples - Examples to display, or `undefined` when absent.
 */
export function WordExamples({ examples }: Props) {
  const { t } = useLanguage();
  if (!examples || examples.length === 0) return null;
  return (
    <DetailCard
      title={t.exampleTitle(examples.length)}
      icon={MessageSquare}
    >
      <View style={styles.examplesContainer}>
        {examples.map((example, index) => (
          <View key={index} style={styles.exampleCard}>
            <View style={styles.exampleContent}>
              <View style={styles.mainExample}>
                <Text style={styles.withKeyText}>{example.angolan}</Text>
                <Text style={styles.withoutKeyText}>{example.portuguese}</Text>
              </View>
              {example.english && (
                <View style={styles.translationContainer}>
                <Text style={styles.translationLabel}>{t.translationLabel}</Text>
                  <Text style={styles.translationText}>
                    {example.english}
                  </Text>
                </View>
              )}
            </View>
          </View>
        ))}
      </View>
    </DetailCard>
  );
}
const styles = StyleSheet.create({
  examplesContainer: {
    gap: 24,
  },
  exampleCard: {
    paddingVertical: 4,
  },
  exampleContent: {
    gap: 12,
  },
  mainExample: {
    borderLeftWidth: 3,
    borderLeftColor: tailwindColors.gray["300"],
    paddingLeft: 12,
    gap: 4,
  },
  withKeyText: {
    fontSize: 15,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["900"],
    lineHeight: 22,
  },
  withoutKeyText: {
    fontSize: 15,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["600"],
    lineHeight: 22,
  },
  translationContainer: {
    marginTop: 12,
    borderLeftWidth: 3,
    borderLeftColor: tailwindColors.orange["400"],
    paddingLeft: 12,
    gap: 4,
  },
  translationLabel: {
    fontSize: 12,
    fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["500"],
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  translationText: {
    fontSize: 15,
    fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["800"],
    lineHeight: 22,
  },
});
