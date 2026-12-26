import { useWordHistory } from "@/hooks/use-word-history";
import { Stack, router } from "expo-router";
import {
  Text,
  View,
  StyleSheet,
} from "react-native";
import { Info, ChevronRight, History as HistoryIcon } from "lucide-react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FlashList } from "@shopify/flash-list";
import { useLanguage } from "@/context/language-context";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { AdaptiveBannerAd } from "@/components/ui/adaptive-banner-ad";
/**
 * Route screen for `/history`.
 *
 * Lists the words the user has consulted, with a count header and an empty
 * state. Tapping an entry opens its `/word/[id]` route.
 *
 * @returns The history list screen.
 */
export default function History() {
  const { history } = useWordHistory();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  return (
    <>
      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: "#fff" },
          headerTintColor: "#000",
          headerBackTitle: "",
          title: "",
          headerBlurEffect: undefined,
          headerShadowVisible: false,
          headerRight: undefined,
        }}
      />
      <View style={{ flex: 1, backgroundColor: "#fff" }}>
        <FlashList
          data={history}
          contentContainerStyle={[{ paddingTop: insets.top + 54, paddingBottom: insets.bottom + 20 }]}
          showsVerticalScrollIndicator={false}
          keyExtractor={(item, index) => `${index}-${item.word}`}
          renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <SpringPressable
              scaleTo={0.98}
              activeOpacity={0.94}
              style={styles.historyItem}
              onPress={() =>
                router.push({
                  pathname: "/word/[id]",
                  params: { id: item.word, source: "history" },
                })
              }
            >
              <View style={styles.historyContent}>
                <Text style={styles.historyText}>
                  {capitalizeFirst(item.word)}
                </Text>
              </View>
              <ChevronRight size={20} color={tailwindColors.gray["400"]} />
            </SpringPressable>
          </View>
        )}
        ListHeaderComponent={
          <>
            <View style={styles.largeTitleContainer}>
              <Text style={styles.largeTitle}>{t.historyTitle}</Text>
            </View>
            <View style={styles.container}>
              {history.length > 0 && (
                <View style={styles.statsContainer}>
                  <Info size={16} color={tailwindColors.gray["600"]} />
                  <Text style={styles.statsText}>{t.historyCount(history.length)}</Text>
                </View>
              )}
            </View>
            <View style={{ height: 24 }} />
          </>
        }
        ListEmptyComponent={
          <View style={styles.container}>
            <View style={styles.emptyContainer}>
              <HistoryIcon size={48} color={tailwindColors.gray["300"]} />
              <Text style={styles.emptyTitle}>{t.noHistory}</Text>
              <Text style={styles.emptyDescription}>{t.noHistoryDesc}</Text>
            </View>
          </View>
        }
      />
      {history.length > 0 ? (
        <AdaptiveBannerAd screen="history" style={{ paddingBottom: insets.bottom }} />
      ) : null}
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  scrollView: {
    backgroundColor: "#fff",
  },
  largeTitleContainer: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 24,
  },
  largeTitle: {
    fontSize: 32,
    fontFamily: "SpaceGrotesk_700Bold",
    color: "#000",
  },
  container: {
    paddingHorizontal: 16,
    gap: 24,
    width: "100%",
    alignSelf: "center",
  },
  statsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 16,
    padding: 16,
  },
  statsText: {
    fontSize: 14,
    fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["800"],
  },
  section: {
    gap: 12,
  },
  historyItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 16,
    padding: 16,
  },
  historyContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  historyText: {
    fontSize: 16,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["900"],
    flex: 1,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
    gap: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["600"],
    textAlign: "center",
  },
  emptyDescription: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["500"],
    textAlign: "center",
    maxWidth: 280,
  },
});
