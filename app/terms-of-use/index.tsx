import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LegalDocument } from "@/components/ui/legal-document";
import { LEGAL_DOCUMENTS } from "@/constants/legal";
import { CURRENT_LEGAL_VERSIONS } from "@/constants/legal-versions";
import { useLanguage } from "@/context/language-context";
import { FONT_FAMILY } from "@/fonts";
import { tailwindColors } from "@/constants/tailwind-colors";

/**
 * Route screen for `/terms-of-use`.
 *
 * Full-screen Terms of Use page. Renders exactly the same document the consent
 * gate shows, in the active locale, so a user who accepted it can read it again
 * at any time.
 *
 * @returns The scrollable terms of use page.
 */
export default function TermsOfUse() {
  const insets = useSafeAreaInsets();
  const { t, locale } = useLanguage();
  const document = LEGAL_DOCUMENTS[locale].terms;

  return (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={{
        paddingTop: insets.top + 72,
        paddingBottom: insets.bottom + 40,
        paddingHorizontal: 24,
      }}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>{document.title}</Text>
      <Text style={styles.updated}>
        {t.legalLastUpdated(CURRENT_LEGAL_VERSIONS.termsDate.split("-").reverse().join("/"))}
      </Text>
      <View style={styles.content}>
        <LegalDocument blocks={document.blocks} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  title: {
    fontSize: 30,
    fontFamily: FONT_FAMILY.bold,
    color: tailwindColors.gray["900"],
    marginBottom: 6,
  },
  updated: {
    fontSize: 13,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["500"],
    marginBottom: 20,
  },
  content: {
    gap: 12,
  },
});
