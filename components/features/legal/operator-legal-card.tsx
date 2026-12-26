import { Linking, StyleSheet, Text, View } from "react-native";

import { SpringPressable } from "@/components/ui/spring-pressable";
import { OPERATOR_INFO } from "@/constants/company-info";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useLanguage } from "@/context/language-context";
import { FONT_FAMILY } from "@/fonts";

/**
 * Renders the legal operator identification card at the bottom of the Terms of
 * Use and Privacy Policy screens.
 *
 * Private fiscal/address fields are injected via `EXPO_PUBLIC_OPERATOR_*` at
 * build time and only shown when populated.
 *
 * @returns The operator legal identification card.
 */
export function OperatorLegalCard() {
  const { locale } = useLanguage();
  const isPt = locale === "pt";

  const labels = isPt
    ? {
        title: "Identificação do Operador",
        fallbackName: "Dicionário Angolano",
        cui: "CUI",
        regCom: "Reg. Com.",
        address: "Morada",
        email: "E-mail",
        anpc: "ANPC — Resolução Alternativa de Litígios (SAL)",
      }
    : {
        title: "Operator Identification",
        fallbackName: "Dicionário Angolano",
        cui: "Tax ID (CUI)",
        regCom: "Trade Reg.",
        address: "Address",
        email: "Email",
        anpc: "ANPC — Alternative Dispute Resolution (SAL)",
      };

  const openAnpc = () => {
    void Linking.openURL(OPERATOR_INFO.anpcSalUrl).catch(() => {});
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{labels.title}</Text>
      <Text style={styles.legalName}>
        {OPERATOR_INFO.legalName || labels.fallbackName}
      </Text>
      {OPERATOR_INFO.cui ? (
        <Text style={styles.line}>
          {labels.cui}: {OPERATOR_INFO.cui}
        </Text>
      ) : null}
      {OPERATOR_INFO.regCom ? (
        <Text style={styles.line}>
          {labels.regCom}: {OPERATOR_INFO.regCom}
        </Text>
      ) : null}
      {OPERATOR_INFO.address ? (
        <Text style={styles.line}>
          {labels.address}: {OPERATOR_INFO.address}
        </Text>
      ) : null}
      <Text style={styles.line}>
        {labels.email}: {OPERATOR_INFO.supportEmail}
      </Text>
      <View style={styles.separator} />
      <SpringPressable
        scaleTo={0.98}
        accessibilityRole="link"
        accessibilityLabel={labels.anpc}
        onPress={openAnpc}
      >
        <Text style={styles.link}>{labels.anpc}</Text>
      </SpringPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 12,
    padding: 16,
    borderRadius: 16,
    backgroundColor: tailwindColors.gray["50"],
    borderWidth: 1,
    borderColor: tailwindColors.gray["200"],
    gap: 4,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 12,
    lineHeight: 16,
    color: tailwindColors.gray["600"],
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  legalName: {
    fontFamily: FONT_FAMILY.semibold,
    fontSize: 13,
    lineHeight: 19,
    color: tailwindColors.gray["900"],
  },
  line: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 12,
    lineHeight: 18,
    color: tailwindColors.gray["700"],
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: tailwindColors.gray["200"],
    marginVertical: 8,
  },
  link: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 12,
    lineHeight: 18,
    color: tailwindColors.gray["900"],
    textDecorationLine: "underline",
  },
});
