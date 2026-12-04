import { useNotifications } from "@/hooks/use-notifications";
import { tailwindColors } from "@/constants/tailwind-colors";
import { Info } from "lucide-react-native";
import { Stack } from "expo-router";
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setupNotifications } from "@/services/notification-service";
import { useLanguage } from "@/context/language-context";
type NotifKey = "morningEnabled" | "afternoonEnabled" | "weekendEnabled" | "streakEnabled";
/**
 * Route screen for `/notifications`.
 *
 * Lets the user enable or disable each notification type. Toggling a switch
 * persists the preference and re-runs the notification scheduler; the current
 * values come from the notifications hook.
 *
 * @returns The notification preferences screen.
 */
export default function Notifications() {
  const { preferences, updatePreferences } = useNotifications();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const NOTIFICATION_ITEMS = [
    { key: "morningEnabled" as NotifKey, label: t.notifMorningLabel, description: t.notifMorningDesc },
    { key: "afternoonEnabled" as NotifKey, label: t.notifAfternoonLabel, description: t.notifAfternoonDesc },
    { key: "weekendEnabled" as NotifKey, label: t.notifWeekendLabel, description: t.notifWeekendDesc },
    { key: "streakEnabled" as NotifKey, label: t.notifStreakLabel, description: t.notifStreakDesc },
  ];
  const handleToggle = async (key: NotifKey, value: boolean) => {
    await updatePreferences({ [key]: value });
    try {
      await setupNotifications();
    } catch {}
  };
  return (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={{ paddingTop: insets.top + 54, paddingBottom: insets.bottom + 20 }}
      showsVerticalScrollIndicator={false}
    >
      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: "#fff" },
          headerTintColor: "#000",
          headerBackTitle: "",
          title: "",
          headerShadowVisible: false,
          headerRight: undefined,
        }}
      />
      <View style={styles.largeTitleContainer}>
        <Text style={styles.largeTitle}>{t.notificationsTitle}</Text>
      </View>
      <View style={styles.container}>
        <View style={styles.infoBox}>
          <Info size={16} color={tailwindColors.gray["600"]} />
          <Text style={styles.infoText}>{t.notificationsInfo}</Text>
        </View>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.notificationTypesTitle}</Text>
          {NOTIFICATION_ITEMS.map((item) => (
            <View key={item.key} style={styles.notifItem}>
              <View style={styles.notifContent}>
                <View style={styles.notifText}>
                  <Text style={styles.notifLabel}>{item.label}</Text>
                  <Text style={styles.notifDesc}>{item.description}</Text>
                </View>
              </View>
              <Switch
                value={preferences[item.key]}
                onValueChange={(v) => handleToggle(item.key, v)}
                trackColor={{ true: tailwindColors.gray["800"], false: tailwindColors.gray["200"] }}
                thumbColor={"#fff"}
              />
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  scrollView: { backgroundColor: "#fff" },
  largeTitleContainer: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  largeTitle: { fontSize: 32, fontFamily: "SpaceGrotesk_700Bold", color: "#000" },
  container: { paddingHorizontal: 16, gap: 24, width: "100%", alignSelf: "center" },
  infoBox: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: tailwindColors.gray["50"], borderRadius: 16, padding: 16,
  },
  infoText: {
    flex: 1, fontSize: 14, fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["800"], lineHeight: 20,
  },
  section: { gap: 12 },
  sectionTitle: { fontSize: 18, fontFamily: "SpaceGrotesk_700Bold", color: tailwindColors.gray["900"], marginBottom: 8 },
  notifItem: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: tailwindColors.gray["50"], borderRadius: 16, padding: 16,
  },
  notifContent: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  notifText: { flex: 1, gap: 4 },
  notifLabel: { fontSize: 15, fontFamily: "SpaceGrotesk_500Medium", color: tailwindColors.gray["800"] },
  notifDesc: { fontSize: 13, fontFamily: "SpaceGrotesk_400Regular", color: tailwindColors.gray["500"], lineHeight: 18 },
});
