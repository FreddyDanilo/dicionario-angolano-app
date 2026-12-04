import { StyleSheet, Text, View } from "react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { DetailCard } from "@/components/features/words/cards/detail-card";
import { useLanguage } from "@/context/language-context";
interface Props {
  authors: string[];
}
/**
 * Contributors card listing everyone who helped with a word entry, with the
 * first letter of each name shown in an avatar.
 *
 * @param authors - Names of the contributors.
 */
export function WordAuthors({ authors }: Props) {
  const { t } = useLanguage();
  return (
    <DetailCard
      title={authors.length > 1 ? t.contributors : t.contributor}
      iconColor={tailwindColors.gray["500"]}
    >
      <View style={styles.authorsContainer}>
        {authors.map((author, index) => (
          <View key={index + author} style={styles.authorItem}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {author.trim().charAt(0).toUpperCase()}
              </Text>
            </View>
            <Text style={styles.authorName}>{author.trim()}</Text>
          </View>
        ))}
      </View>
      <View style={styles.footer}>
        <Text style={styles.footerText}>
          {t.contributorsThanks}
        </Text>
      </View>
    </DetailCard>
  );
}
const styles = StyleSheet.create({
  authorsContainer: {
    gap: 12,
  },
  authorItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tailwindColors.gray["100"],
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["600"],
    fontSize: 14,
  },
  authorName: {
    fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["900"],
    fontSize: 15,
  },
  footer: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: tailwindColors.gray["100"],
  },
  footerText: {
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["500"],
    fontSize: 13,
  },
});
