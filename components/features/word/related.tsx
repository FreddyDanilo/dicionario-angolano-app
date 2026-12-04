import { View, Text, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { Link } from "lucide-react-native";
import { getWordRelated } from "@/data-access/get-word-related";
import { tailwindColors } from "@/constants/tailwind-colors";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { DetailCard } from "@/components/features/words/cards/detail-card";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { useLanguage } from "@/context/language-context";
interface Props {
  word: string;
}
/**
 * "See also" card with tappable related words that open their own entries.
 *
 * Renders nothing when the word has no related entries.
 *
 * @param word - Headword used to look up related entries.
 */
export function WordRelated({ word }: Props) {
  const router = useRouter();
  const { t } = useLanguage();
  const { related, totalRelated } = getWordRelated({ word });
  if (totalRelated === 0) return null;
  const navigateToWord = (relatedWord: string) => {
    router.push({ pathname: "/word/[id]", params: { id: relatedWord, source: "related" } });
  };
  return (
    <DetailCard
      title={t.seeAlso}
      icon={Link}
    >
      <View style={styles.contentContainer}>
        <View style={styles.relatedGrid}>
          {related.map((item) => (
            <SpringPressable
              key={item}
              style={styles.relatedItem}
              onPress={() => navigateToWord(item)}
            >
              <Text style={styles.relatedText}>{capitalizeFirst(item)}</Text>
            </SpringPressable>
          ))}
        </View>
      </View>
    </DetailCard>
  );
}
const styles = StyleSheet.create({
  contentContainer: {
    paddingTop: 8,
  },
  relatedGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  relatedItem: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    minWidth: "45%",
    maxWidth: "48%",
    flexGrow: 1,
  },
  relatedText: {
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["800"],
    textAlign: "center",
    fontSize: 15,
  },
});
