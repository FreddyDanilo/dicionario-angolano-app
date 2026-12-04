import { View, StyleSheet } from "react-native";
import { Book } from "lucide-react-native";
import { pluralize } from "@/helpers/pluralize";
import { WordMeans } from "./means";
import { DetailCard } from "@/components/features/words/cards/detail-card";
interface Props {
  meanings: string[];
}
/**
 * Card with the Portuguese meanings of a word, rendered as a numbered list.
 *
 * @param meanings - Meanings to list.
 */
export function WordMeanings({ meanings }: Props) {
  return (
    <DetailCard
      title={pluralize({ value: "Significado", size: meanings.length })}
      icon={Book}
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
