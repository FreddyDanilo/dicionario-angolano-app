import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Platform, StyleSheet, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import { ShieldCheck } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SpringPressable } from "@/components/ui/spring-pressable";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useLanguage } from "@/context/language-context";
import { FONT_FAMILY } from "@/fonts";
import { registerAttPrePromptPresenter } from "@/helpers/att";
import { AnalyticsService } from "@/services/analytics";

/** Delay (ms) after hiding the React Native Modal so iOS completes dismissal before presenting ATT. */
export const ATT_MODAL_DISMISS_DELAY_MS = 350;

/** Delay (ms) after splash finishes so the first frame settles before showing the pre-prompt. */
export const ATT_POST_SPLASH_SETTLE_MS = 800;

/** Props for {@link AttPrePromptGate}. */
export interface AttPrePromptGateProps {
  /** Whether the splash animation has finished. Defaults to `true`. */
  ready?: boolean;
}

/**
 * Connected gate that presents an Apple-compliant ATT pre-prompt modal on iOS
 * right before the system App Tracking Transparency alert.
 *
 * Mount once at the root layout alongside {@link LegalConsentGate}. On non-iOS
 * platforms it renders nothing and never registers a presenter.
 *
 * @param props Component props.
 * @returns The ATT pre-prompt modal when active on iOS, or `null`.
 */
export function AttPrePromptGate({ ready = true }: AttPrePromptGateProps = {}) {
  const [visible, setVisible] = useState(false);
  const [pendingShow, setPendingShow] = useState(false);
  const resolverRef = useRef<(() => void) | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  useEffect(() => {
    if (Platform.OS !== "ios") return undefined;

    const unregister = registerAttPrePromptPresenter(
      () =>
        new Promise<void>((resolve) => {
          resolverRef.current = resolve;
          setPendingShow(true);
        })
    );

    return () => {
      unregister();
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      if (resolverRef.current) {
        const resolve = resolverRef.current;
        resolverRef.current = null;
        resolve();
      }
    };
  }, []);

  /** Wait for splash completion + 800ms settle before presenting the modal on iOS. */
  useEffect(() => {
    if (Platform.OS !== "ios" || !pendingShow || !ready) return undefined;

    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      setPendingShow(false);
      setVisible(true);
      AnalyticsService.logEvent("att_preprompt_shown", {});
    }, ATT_POST_SPLASH_SETTLE_MS);

    return () => {
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, [pendingShow, ready]);

  const handleContinue = useCallback(() => {
    setVisible(false);
    AnalyticsService.logEvent("att_preprompt_continued", {});

    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
    }
    dismissTimerRef.current = setTimeout(() => {
      dismissTimerRef.current = null;
      const resolve = resolverRef.current;
      resolverRef.current = null;
      resolve?.();
    }, ATT_MODAL_DISMISS_DELAY_MS);
  }, []);

  if (Platform.OS !== "ios" || !visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleContinue}
    >
      <View style={styles.overlay}>
        <BlurView intensity={45} tint="light" style={StyleSheet.absoluteFill} />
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
          <View style={styles.iconBadge}>
            <ShieldCheck size={24} color={tailwindColors.gray["900"]} />
          </View>

          <Text style={styles.title}>{t.attPrePromptTitle}</Text>
          <Text style={styles.body}>{t.attPrePromptBody}</Text>
          <Text style={styles.note}>{t.attPrePromptNote}</Text>

          <SpringPressable
            scaleTo={0.98}
            style={styles.button}
            onPress={handleContinue}
            accessibilityRole="button"
            accessibilityLabel={t.attPrePromptContinue}
            testID="att-preprompt-continue"
          >
            <Text style={styles.buttonText}>{t.attPrePromptContinue}</Text>
          </SpringPressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  scrim: {
    backgroundColor: "rgba(17, 17, 17, 0.35)",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 24,
    padding: 24,
    gap: 14,
    shadowColor: "#000000",
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: tailwindColors.gray["100"],
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: FONT_FAMILY.bold,
    color: tailwindColors.gray["900"],
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["700"],
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["500"],
  },
  button: {
    marginTop: 6,
    backgroundColor: "#111111",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.semibold,
    color: "#ffffff",
  },
});
