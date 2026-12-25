import { FONT_FAMILY } from "@/fonts";
import { tailwindColors } from "@/constants/tailwind-colors";
import {
  completeAndroidFlexibleUpdate,
  useAppUpdate,
} from "@/services/app-update";
import { X } from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Floating bottom bar shown on Android once a Google Play Flexible Update
 * finishes downloading in the background.
 */
export function UpdateReadyBar() {
  const { inAppUpdateStatus } = useAppUpdate();
  const insets = useSafeAreaInsets();
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);

  if (Platform.OS !== "android" || dismissed) return null;
  if (inAppUpdateStatus !== "downloaded" && inAppUpdateStatus !== "installing") {
    return null;
  }

  const handleRestart = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      await completeAndroidFlexibleUpdate();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <View
      style={[styles.wrapper, { bottom: Math.max(insets.bottom, 16) + 12 }]}
      pointerEvents="box-none"
      testID="update-ready-bar"
    >
      <View style={styles.bar}>
        <Text style={styles.text} numberOfLines={1}>
          Nova versão pronta
        </Text>
        <View style={styles.actions}>
          <Pressable
            style={[styles.ctaButton, installing && styles.ctaDisabled]}
            onPress={() => {
              void handleRestart();
            }}
            disabled={installing}
            accessibilityRole="button"
            testID="update-ready-cta"
          >
            <Text style={styles.ctaText}>Atualizar</Text>
          </Pressable>
          <Pressable
            style={styles.closeButton}
            onPress={() => setDismissed(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
          >
            <X size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 40,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: tailwindColors.gray["900"],
    borderRadius: 14,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 10,
  },
  text: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONT_FAMILY.semibold,
    color: "#FFFFFF",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  ctaButton: {
    backgroundColor: "#F2C94C",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  ctaDisabled: {
    opacity: 0.6,
  },
  ctaText: {
    fontSize: 12,
    fontFamily: FONT_FAMILY.bold,
    color: "#000000",
  },
  closeButton: {
    padding: 4,
    opacity: 0.7,
  },
});
