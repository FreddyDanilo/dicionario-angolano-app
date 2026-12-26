import { Linking, StyleSheet, Text, View } from "react-native";

import { OperatorLegalCard } from "@/components/features/legal/operator-legal-card";
import { FONT_FAMILY } from "@/fonts";
import { tailwindColors } from "@/constants/tailwind-colors";
import { SpringPressable } from "@/components/ui/spring-pressable";
import type { LegalBlock } from "@/constants/legal/types";

interface LegalDocumentProps {
  /** Blocks rendered in order. */
  blocks: LegalBlock[];
  /** Whether to display the operator identification card below the document. */
  showOperatorCard?: boolean;
}

/**
 * Renders a legal document from its blocks.
 *
 * Shared by the blocking consent gate and the full-screen pages so both always
 * show the same text with the same typography. Link blocks open in the platform
 * browser.
 *
 * @param props Component props.
 * @param props.blocks Blocks rendered in order.
 * @param props.showOperatorCard Whether to render the operator legal card.
 * @returns The rendered document blocks.
 */
export function LegalDocument({
  blocks,
  showOperatorCard = true,
}: LegalDocumentProps) {
  return (
    <View style={styles.container}>
      {blocks.map((block, index) => {
        switch (block.type) {
          case "heading":
            return (
              <Text key={index} style={styles.heading}>
                {block.text}
              </Text>
            );
          case "subheading":
            return (
              <Text key={index} style={styles.subheading}>
                {block.text}
              </Text>
            );
          case "paragraph":
            return (
              <Text key={index} style={styles.paragraph}>
                {block.text}
              </Text>
            );
          case "notice":
            return (
              <View key={index} style={styles.notice}>
                <Text style={styles.noticeText}>{block.text}</Text>
              </View>
            );
          case "list":
            return (
              <View key={index} style={styles.list}>
                {block.items.map((item, itemIndex) => (
                  <View key={itemIndex} style={styles.listItem}>
                    <Text style={styles.bullet}>•</Text>
                    <Text style={styles.listText}>{item}</Text>
                  </View>
                ))}
              </View>
            );
          case "link":
            return (
              <SpringPressable
                key={index}
                scaleTo={0.96}
                accessibilityRole="link"
                accessibilityLabel={block.text}
                onPress={() => {
                  void Linking.openURL(block.url).catch(() => {});
                }}
              >
                <Text style={styles.link}>{block.text}</Text>
              </SpringPressable>
            );
          default:
            return null;
        }
      })}
      {showOperatorCard ? <OperatorLegalCard /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  heading: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 17,
    color: tailwindColors.gray["900"],
    marginTop: 8,
  },
  subheading: {
    fontFamily: FONT_FAMILY.semibold,
    fontSize: 15,
    color: tailwindColors.gray["800"],
  },
  paragraph: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 14,
    lineHeight: 22,
    color: tailwindColors.gray["700"],
  },
  list: {
    gap: 6,
  },
  listItem: {
    flexDirection: "row",
    gap: 8,
    paddingRight: 8,
  },
  bullet: {
    fontFamily: FONT_FAMILY.semibold,
    fontSize: 14,
    lineHeight: 22,
    color: tailwindColors.gray["500"],
  },
  listText: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: 14,
    lineHeight: 22,
    color: tailwindColors.gray["700"],
  },
  notice: {
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 14,
    padding: 12,
  },
  noticeText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 13,
    lineHeight: 20,
    color: tailwindColors.gray["800"],
  },
  link: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 14,
    lineHeight: 22,
    color: tailwindColors.gray["900"],
    textDecorationLine: "underline",
  },
});
