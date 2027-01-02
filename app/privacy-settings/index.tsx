import { useCallback, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  getAnalytics,
  setAnalyticsCollectionEnabled,
} from "@react-native-firebase/analytics";
import { Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FONT_FAMILY } from "@/fonts";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useLanguage } from "@/context/language-context";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { useMonetization } from "@/context/monetization-context";
import { AnalyticsService } from "@/services/analytics";
import {
  getAdsPersonalizationPreference,
  getAnalyticsPreference,
  resetPrivacyPreferences,
  setAdsPersonalizationPreference,
  setAnalyticsPreference,
} from "@/services/privacy-preferences";

/**
 * Route screen for `/privacy-settings`.
 *
 * Gives the user permanent control over the two processing purposes the app
 * has (usage analytics and ads personalisation), independent of the store or
 * region, and links back to Google's consent form for the legal consent record.
 */
export default function PrivacySettings() {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { consent, setConsent, openPrivacyOptions } = useMonetization();

  const [analyticsEnabled, setAnalyticsEnabledState] = useState(
    () => getAnalyticsPreference() ?? consent.analyticsAllowed
  );
  const [adsPersonalized, setAdsPersonalizedState] = useState(
    () => getAdsPersonalizationPreference() ?? consent.personalizedAdsAllowed
  );
  const [hasReset, setHasReset] = useState(false);

  const syncNativeAnalytics = useCallback((enabled: boolean) => {
    AnalyticsService.setEnabled(enabled);
    try {
      void setAnalyticsCollectionEnabled(getAnalytics(), enabled).catch(() => {});
    } catch {
      /** Native Firebase Analytics module may be unavailable in tests. */
    }
  }, []);

  const handleAnalyticsChange = useCallback(
    (value: boolean) => {
      const nextEnabled = value && consent.consentGranted;
      setAnalyticsEnabledState(value);
      setAnalyticsPreference(value);
      setHasReset(false);
      syncNativeAnalytics(nextEnabled);
      setConsent({
        ...consent,
        analyticsAllowed: nextEnabled,
      });
    },
    [consent, setConsent, syncNativeAnalytics]
  );

  const handleAdsChange = useCallback(
    (value: boolean) => {
      setAdsPersonalizedState(value);
      setAdsPersonalizationPreference(value);
      setHasReset(false);
      setConsent({
        ...consent,
        personalizedAdsAllowed: value && consent.consentGranted,
      });
    },
    [consent, setConsent]
  );

  const handleReset = useCallback(() => {
    resetPrivacyPreferences();
    setAnalyticsEnabledState(consent.consentGranted);
    setAdsPersonalizedState(consent.consentGranted);
    syncNativeAnalytics(consent.consentGranted);
    setConsent({
      ...consent,
      analyticsAllowed: consent.consentGranted,
      personalizedAdsAllowed: consent.consentGranted,
    });
    setHasReset(true);
  }, [consent, setConsent, syncNativeAnalytics]);

  return (
    <>
      <Stack.Screen options={{ title: "", headerBackTitle: "" }} />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={{
          paddingTop: insets.top + 72,
          paddingBottom: insets.bottom + 40,
          paddingHorizontal: 16,
          gap: 20,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleContainer}>
          <Text style={styles.title}>{t.privacySettingsTitle}</Text>
          <Text style={styles.intro}>{t.privacySettingsIntro}</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{t.privacyAnalytics}</Text>
              <Text style={styles.rowSubtitle}>{t.privacyAnalyticsDesc}</Text>
            </View>
            <Switch
              value={analyticsEnabled}
              onValueChange={handleAnalyticsChange}
              trackColor={{
                false: tailwindColors.gray["300"],
                true: tailwindColors.gray["900"],
              }}
              thumbColor="#FFFFFF"
              accessibilityLabel={t.privacyAnalytics}
            />
          </View>

          <View style={styles.separator} />

          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{t.privacyAds}</Text>
              <Text style={styles.rowSubtitle}>{t.privacyAdsDesc}</Text>
            </View>
            <Switch
              value={adsPersonalized}
              onValueChange={handleAdsChange}
              trackColor={{
                false: tailwindColors.gray["300"],
                true: tailwindColors.gray["900"],
              }}
              thumbColor="#FFFFFF"
              accessibilityLabel={t.privacyAds}
            />
          </View>
        </View>

        {!consent.consentGranted ? (
          <Text style={styles.note}>{t.privacyRequiresConsent}</Text>
        ) : null}

        <SpringPressable
          scaleTo={0.96}
          style={styles.button}
          onPress={() => {
            void openPrivacyOptions();
          }}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>{t.menuPrivacyOptions}</Text>
        </SpringPressable>

        <SpringPressable
          scaleTo={0.96}
          style={styles.reset}
          onPress={handleReset}
          accessibilityRole="button"
        >
          <Text style={styles.resetText}>
            {hasReset ? t.privacyResetDone : t.privacyReset}
          </Text>
        </SpringPressable>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  titleContainer: {
    gap: 8,
  },
  title: {
    fontSize: 30,
    fontFamily: FONT_FAMILY.bold,
    color: tailwindColors.gray["900"],
  },
  intro: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["600"],
  },
  card: {
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 16,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 16,
  },
  rowText: {
    flex: 1,
    gap: 4,
  },
  rowTitle: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.semibold,
    color: tailwindColors.gray["900"],
  },
  rowSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["600"],
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
    backgroundColor: tailwindColors.gray["200"],
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["600"],
  },
  button: {
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tailwindColors.gray["900"],
  },
  buttonText: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.bold,
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
  reset: {
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tailwindColors.gray["100"],
  },
  resetText: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.semibold,
    color: tailwindColors.gray["800"],
  },
});
