import { View, Text, StyleSheet } from "react-native";
import { capitalizeFirst } from "@/helpers/capitalize-first";
interface Props {
  meanings: string[];
}
/**
 * Numbered list of meanings, each capitalized.
 *
 * Renders nothing when the list is empty.
 *
 * @param meanings — Meanings to render as list items.
 */
export function WordMeans({ meanings }: Props) {
  if (meanings.length === 0) return null;
  return (
    <View style={styles.container}>
      {meanings.map((mean, index) => (
        <View key={index + mean} style={styles.meanContainer}>
          <Text style={styles.meanNumber}>{index + 1}. </Text>
          <View style={styles.meanContent}>
            <Text style={styles.normalText}>{capitalizeFirst(mean.trim())}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { gap: 8 },
  meanContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  meanNumber: {
    fontFamily: "SpaceGrotesk_700Bold",
  },
  meanContent: {
    flexDirection: "row",
    flexWrap: "wrap",
    flex: 1,
  },
  itemContainer: {
    flexDirection: "row",
  },
  linkContainer: {},
  linkText: {
    color: "#0066cc",
    textDecorationLine: "underline",
    fontFamily: "SpaceGrotesk_700Bold",
  },
  normalText: {
    fontFamily: "SpaceGrotesk_700Bold",
  },
  separator: {
    fontFamily: "SpaceGrotesk_700Bold",
  },
});
