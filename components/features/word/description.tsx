import { StyleSheet, Text } from "react-native";
import { ScrollText } from "lucide-react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { DetailCard } from "@/components/features/words/cards/detail-card";
import { useLanguage } from "@/context/language-context";
interface Props {
  description: string;
}
/**
 * Card with the long-form description of a word.
 *
 * @param description — Text describing the word's usage.
 */
export function WordDescription({ description }: Props) {
  const { t } = useLanguage();
  return (
    <DetailCard
      title={t.descriptionTitle}
      icon={ScrollText}
      iconColor={tailwindColors.gray["600"]}
    >
      <Text style={styles.description}>{description}</Text>
    </DetailCard>
  );
}
const styles = StyleSheet.create({
  description: {
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["700"],
    fontSize: 15,
    lineHeight: 22,
  },
});
