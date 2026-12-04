import { View, Text, StyleSheet } from "react-native";
import { AlertTriangle } from "lucide-react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { DetailCard } from "@/components/features/words/cards/detail-card";
import { useLanguage } from "@/context/language-context";
interface Props {
  isSensitive?: boolean;
}
/**
 * Warning card explaining that a word is flagged as sensitive.
 *
 * Renders nothing unless `isSensitive` is true.
 *
 * @param isSensitive — Whether the word is flagged as sensitive.
 */
export function WordSensitive({ isSensitive }: Props) {
  const { t } = useLanguage();
  if (!isSensitive) return null;
  return (
    <DetailCard
      title={t.sensitiveTitle}
      titleColor={tailwindColors.amber["900"]}
      icon={AlertTriangle}
      iconColor={tailwindColors.amber["600"]}
      style={{ backgroundColor: tailwindColors.amber["50"] }}
    >
      <View style={styles.content}>
        <View style={styles.textContainer}>
          <Text style={styles.description}>
            {t.sensitiveDesc}
          </Text>
        </View>
      </View>
    </DetailCard>
  );
}
const styles = StyleSheet.create({
  content: {
    gap: 8,
  },
  textContainer: {
    flex: 1,
    gap: 8,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.amber["800"],
  },
});
