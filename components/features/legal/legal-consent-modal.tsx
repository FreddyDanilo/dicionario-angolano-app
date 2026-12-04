import { useCallback, useEffect, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BlurView } from "expo-blur";
import { Check, ChevronLeft, ChevronRight, FileText, ShieldCheck } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LEGAL_DOCUMENTS } from "@/constants/legal";
import type { LegalLocale } from "@/constants/legal/types";
import { CURRENT_LEGAL_VERSIONS } from "@/constants/legal-versions";
import { useLanguage } from "@/context/language-context";
import { FONT_FAMILY } from "@/fonts";
import { tailwindColors } from "@/constants/tailwind-colors";
import { SpringPressable } from "@/components/ui/spring-pressable";
import {
  checkLegalConsentStatus,
  saveLegalConsent,
  settleLegalConsentGate,
  type LegalConsentStatus,
} from "@/services/legal-consent";
import { LegalDocument } from "@/components/ui/legal-document";
import { AnalyticsService } from "@/services/analytics";

type Step = "consent" | "terms" | "privacy";

/**
 * Formats an ISO date as dd/mm/yyyy for the "last updated" hints.
 *
 * @param iso Date in `yyyy-mm-dd` format.
 * @returns The same date in `dd/mm/yyyy`.
 */
function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

/**
 * Connected gate: checks the stored acceptance against the current document
 * dates and app version, and blocks the app when a new acceptance is required.
 *
 * Mount it once at the root, after the navigation stack.
 */
export function LegalConsentGate() {
  const [status, setStatus] = useState<LegalConsentStatus>(() =>
    checkLegalConsentStatus()
  );
  const { locale } = useLanguage();

  useEffect(() => {
    if (!status.isRequired) settleLegalConsentGate();
  }, [status.isRequired]);

  const handleAccept = useCallback(() => {
    saveLegalConsent();
    setStatus(checkLegalConsentStatus());
    AnalyticsService.logEvent("legal_consent_accepted", {
      is_update: status.isUpdate,
      terms_date: CURRENT_LEGAL_VERSIONS.termsDate,
      privacy_date: CURRENT_LEGAL_VERSIONS.privacyDate,
    });
  }, [status.isUpdate]);

  return (
    <LegalConsentModal
      key={status.isRequired ? "open" : "closed"}
      visible={status.isRequired}
      isUpdate={status.isUpdate}
      locale={locale}
      onAccept={handleAccept}
    />
  );
}

/** Props for the blocking legal consent modal. */
interface LegalConsentModalProps {
  /** Whether the gate is blocking the app. */
  visible: boolean;
  /** Whether a previous acceptance exists but is outdated. */
  isUpdate: boolean;
  /** Locale used to pick the legal translation. */
  locale: LegalLocale;
  /** Called after the user accepts. */
  onAccept: () => void;
}

/**
 * Blocking Terms of Use / Privacy Policy acceptance.
 *
 * Steps: summary with a checkbox, then each document rendered in place so the
 * user never leaves the gate. It cannot be dismissed: Android's back button
 * only returns from a document, and warns on the summary.
 *
 * @param props Component props.
 */
function LegalConsentModal({ visible, isUpdate, locale, onAccept }: LegalConsentModalProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const documents = LEGAL_DOCUMENTS[locale];

  // The gate remounts this component through its `key` on every acceptance, so
  // the step and the checkbox start clean without an effect that resets state.
  const [step, setStep] = useState<Step>("consent");
  const [hasAgreed, setHasAgreed] = useState(false);
  const [showWarning, setShowWarning] = useState(false);

  const goBack = useCallback(() => {
    setStep("consent");
  }, []);

  const handleRequestClose = useCallback(() => {
    if (step !== "consent") {
      goBack();
      return;
    }
    setShowWarning(true);
  }, [step, goBack]);

  const handleAgree = useCallback(() => {
    if (!hasAgreed) {
      setShowWarning(true);
      return;
    }
    onAccept();
  }, [hasAgreed, onAccept]);

  const toggleAgreement = useCallback(() => {
    setHasAgreed((previous) => !previous);
    setShowWarning(false);
  }, []);

  if (!visible) return null;

  const title =
    step === "terms"
      ? documents.terms.title
      : step === "privacy"
        ? documents.privacy.title
        : isUpdate
          ? t.legalConsentUpdateTitle
          : t.legalConsentTitle;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleRequestClose}
    >
      <View style={styles.overlay}>
        {Platform.OS === "ios" ? (
          <BlurView intensity={45} tint="light" style={StyleSheet.absoluteFill} />
        ) : null}
        <View style={[StyleSheet.absoluteFill, styles.scrim]} />

        <View
          style={[
            styles.card,
            {
              marginTop: insets.top,
              marginBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {step === "consent" ? (
              <>
                <Text style={styles.description}>
                  {isUpdate ? t.legalConsentUpdateIntro : t.legalConsentIntro}
                </Text>

                <View style={styles.list}>
                  <SpringPressable
                    scaleTo={0.98}
                    style={styles.row}
                    onPress={() => setStep("terms")}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.legalTermsTitle}. ${t.legalLastUpdated(
                      formatDate(CURRENT_LEGAL_VERSIONS.termsDate)
                    )}`}
                  >
                    <FileText size={18} color={tailwindColors.gray["600"]} />
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle}>{t.legalTermsTitle}</Text>
                      <Text style={styles.rowSubtitle}>
                        {t.legalLastUpdated(formatDate(CURRENT_LEGAL_VERSIONS.termsDate))}
                      </Text>
                    </View>
                    <ChevronRight size={18} color={tailwindColors.gray["400"]} />
                  </SpringPressable>

                  <View style={styles.separator} />

                  <SpringPressable
                    scaleTo={0.98}
                    style={styles.row}
                    onPress={() => setStep("privacy")}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.legalPrivacyTitle}. ${t.legalLastUpdated(
                      formatDate(CURRENT_LEGAL_VERSIONS.privacyDate)
                    )}`}
                  >
                    <ShieldCheck size={18} color={tailwindColors.gray["600"]} />
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle}>{t.legalPrivacyTitle}</Text>
                      <Text style={styles.rowSubtitle}>
                        {t.legalLastUpdated(formatDate(CURRENT_LEGAL_VERSIONS.privacyDate))}
                      </Text>
                    </View>
                    <ChevronRight size={18} color={tailwindColors.gray["400"]} />
                  </SpringPressable>
                </View>

                <SpringPressable
                  scaleTo={0.98}
                  style={styles.checkRow}
                  onPress={toggleAgreement}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: hasAgreed }}
                  accessibilityLabel={t.legalConsentCheckbox}
                >
                  <View style={[styles.checkbox, hasAgreed && styles.checkboxChecked]}>
                    {hasAgreed ? <Check size={14} color="#FFFFFF" strokeWidth={3} /> : null}
                  </View>
                  <Text style={styles.checkLabel}>{t.legalConsentCheckbox}</Text>
                </SpringPressable>

                {showWarning ? <Text style={styles.warning}>{t.legalConsentWarning}</Text> : null}
              </>
            ) : (
              <View>
                <Text style={styles.docDate}>
                  {t.legalLastUpdated(
                    formatDate(
                      step === "terms"
                        ? CURRENT_LEGAL_VERSIONS.termsDate
                        : CURRENT_LEGAL_VERSIONS.privacyDate
                    )
                  )}
                </Text>
                <LegalDocument
                  blocks={(step === "terms" ? documents.terms : documents.privacy).blocks}
                />
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            {step === "consent" ? (
              <SpringPressable
                scaleTo={0.96}
                style={[styles.cta, !hasAgreed && styles.ctaDisabled]}
                onPress={handleAgree}
                accessibilityRole="button"
                accessibilityLabel={t.legalConsentAccept}
              >
                <Text style={styles.ctaText}>{t.legalConsentAccept}</Text>
              </SpringPressable>
            ) : (
              <SpringPressable
                scaleTo={0.96}
                style={styles.backButton}
                onPress={goBack}
                accessibilityRole="button"
                accessibilityLabel={t.legalBack}
              >
                <ChevronLeft size={16} color={tailwindColors.gray["800"]} />
                <Text style={styles.backText}>{t.legalBack}</Text>
              </SpringPressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  scrim: {
    backgroundColor: "rgba(17, 24, 39, 0.45)",
  },
  card: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "88%",
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 20,
    overflow: "hidden",
  },
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: FONT_FAMILY.bold,
    color: tailwindColors.gray["900"],
    letterSpacing: -0.4,
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  description: {
    fontSize: 14,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["600"],
    lineHeight: 21,
  },
  list: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: tailwindColors.gray["50"],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.semibold,
    color: tailwindColors.gray["900"],
  },
  rowSubtitle: {
    fontSize: 12,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["500"],
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 44,
    backgroundColor: tailwindColors.gray["200"],
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    padding: 14,
    backgroundColor: tailwindColors.gray["50"],
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: tailwindColors.gray["300"],
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    backgroundColor: tailwindColors.gray["900"],
    borderColor: tailwindColors.gray["900"],
  },
  checkLabel: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["600"],
    lineHeight: 19,
  },
  warning: {
    fontSize: 13,
    fontFamily: FONT_FAMILY.medium,
    textAlign: "center",
    color: tailwindColors.red["600"],
  },
  docDate: {
    fontSize: 12,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["500"],
    marginBottom: 4,
  },
  footer: {
    paddingTop: 12,
  },
  cta: {
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tailwindColors.gray["900"],
  },
  ctaDisabled: {
    opacity: 0.45,
  },
  ctaText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontFamily: FONT_FAMILY.bold,
    letterSpacing: 0.2,
  },
  backButton: {
    height: 48,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: tailwindColors.gray["100"],
  },
  backText: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.semibold,
    color: tailwindColors.gray["800"],
  },
});
