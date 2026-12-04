import { View, StyleSheet } from "react-native";
import { Globe } from "lucide-react-native";
import { pluralize } from "@/helpers/pluralize";
import { WordMeans } from "./means";
import { DetailCard } from "@/components/features/words/cards/detail-card";
interface Props {
  meanings: string[];
}
/**
 * Card listing the English meanings of a word.
 *
 * Renders nothing when there are no English meanings.
 *
 * @param meanings - English meanings to list.
 */
export function WordEnglishMeanings({ meanings }: Props) {
  if (meanings.length === 0) return null;
  return (
    <DetailCard
      title={`${pluralize({
        value: "Meaning",
        size: meanings.length,
      })} in English`}
      icon={Globe}
    >
      <View style={styles.contentContainer}>
        <WordMeans meanings={meanings} />
      </View>
    </DetailCard>
  );
}
const styles = StyleSheet.create({
  contentContainer: {
    paddingTop: 8,
  },
});
