import { HeaderPressable } from "@/components/ui/header-pressable";
import { FONT_FAMILY } from "@/fonts";
import { tailwindColors } from "@/constants/tailwind-colors";
import { URL } from "@/constants/urls";
import { useApp } from "@/context/app-context";
import { useLanguage } from "@/context/language-context";
import {
  completeAndroidFlexibleUpdate,
  startAndroidFlexibleUpdate,
  useAppUpdate,
} from "@/services/app-update";
import Constants from "expo-constants";
import { Download } from "lucide-react-native";
import { useCallback, useRef } from "react";
import { Linking, Platform, StyleSheet, Text } from "react-native";

/** Fallback Android package, matching `app.json`. */
const FALLBACK_ANDROID_PACKAGE = "com.freddudo.dicionariodeportuguesangola";

/**
 * Compact "Update" chip shown in the home header while the store advertises a
 * newer version.
 *
 * Replaces the brand lockup so the prompt is visible without adding a banner.
 * Opens the platform store, with a `market://` fallback on Android.
 *
 * @returns The update chip, or `null` when the installed build is current.
 */
export function UpdateButton() {
  const { hasAppUpdate } = useApp();
  const { inAppUpdateStatus, inAppUpdateProgress, canUseInAppUpdate } = useAppUpdate();
  const { t } = useLanguage();
  const openingRef = useRef(false);

  const handlePress = useCallback(async (): Promise<void> => {
    if (openingRef.current) return;
    openingRef.current = true;

    try {
      if (Platform.OS === "android" && canUseInAppUpdate) {
        if (inAppUpdateStatus === "downloaded") {
          await completeAndroidFlexibleUpdate();
          return;
        }
        if (inAppUpdateStatus === "downloading" || inAppUpdateStatus === "installing") {
          return;
        }
        const outcome = await startAndroidFlexibleUpdate();
        if (outcome === "started") {
          return;
        }
      }

      const primaryUrl = Platform.OS === "ios" ? URL.apple_store : URL.play_store;
      try {
        await Linking.openURL(primaryUrl);
      } catch {
        if (Platform.OS === "android") {
          const packageName =
            Constants.expoConfig?.android?.package ?? FALLBACK_ANDROID_PACKAGE;

          try {
            await Linking.openURL(`market://details?id=${packageName}`);
          } catch {
            /** The device has no store handler; fail silently. */
          }
        }
      }
    } finally {
      openingRef.current = false;
    }
  }, [canUseInAppUpdate, inAppUpdateStatus]);

  if (!hasAppUpdate) return null;

  const label =
    Platform.OS === "android" && inAppUpdateStatus === "downloading" && inAppUpdateProgress !== null
      ? `${inAppUpdateProgress}%`
      : t.updateNow;

  return (
    <HeaderPressable
      onPress={() => {
        void handlePress();
      }}
      style={styles.button}
      accessibilityRole="button"
      accessibilityLabel={t.updateAvailable}
    >
      <Download size={16} color={tailwindColors.gray["900"]} />
      <Text style={styles.label}>{label}</Text>
    </HeaderPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: tailwindColors.gray["100"],
  },
  label: {
    fontSize: 13,
    fontFamily: FONT_FAMILY.semibold,
    color: tailwindColors.gray["900"],
  },
});
