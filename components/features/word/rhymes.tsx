import {
  View,
  Text,
  StyleSheet,
} from "react-native";
import { useRouter } from "expo-router";
import { Music } from "lucide-react-native";
import { getWordRhymes } from "@/data-access/get-word-rhymes";
import { tailwindColors } from "@/constants/tailwind-colors";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { DetailCard } from "@/components/features/words/cards/detail-card";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { useLanguage } from "@/context/language-context";
interface Props {
  word: string;
}
/**
 * Card listing words that rhyme with the current one; each opens its own
 * entry.
 *
 * Renders nothing when no rhymes are found.
 *
 * @param word - Headword used to look up rhymes.
 */
export function WordRhymes({ word }: Props) {
  const router = useRouter();
  const { t } = useLanguage();
  const { rhymes, totalRhymes } = getWordRhymes({ word });
  if (totalRhymes === 0) return null;
  const navigateToWord = (rhyme: string) => {
    router.push({ pathname: "/word/[id]", params: { id: rhyme, source: "rhyme" } });
  };
  return (
    <DetailCard
      title={t.rhymesWith(word)}
      icon={Music}
    >
      <View style={styles.contentContainer}>
        <View style={styles.rhymesGrid}>
          {rhymes.map((item) => (
            <SpringPressable
              key={item}
              style={styles.rhymeItem}
              onPress={() => navigateToWord(item)}
            >
              <Text style={styles.rhymeText}>{capitalizeFirst(item)}</Text>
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
  rhymesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  rhymeItem: {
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
  rhymeText: {
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["800"],
    textAlign: "center",
    fontSize: 15,
  },
});
