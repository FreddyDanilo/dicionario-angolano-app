import { tailwindColors } from "@/constants/tailwind-colors";
import { useFavorites } from "@/context/favorites-context";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { Info, ChevronRight, Heart } from "lucide-react-native";
import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  Text,
  View,
  StyleSheet,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FlashList } from "@shopify/flash-list";
import { useLanguage } from "@/context/language-context";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { AdaptiveBannerAd } from "@/components/ui/adaptive-banner-ad";
/**
 * Route screen for `/favorites`.
 *
 * Lists the saved words, refreshing them whenever the screen gains focus and on
 * pull-to-refresh. Tapping a word opens its `/word/[id]` route; an empty state
 * explains that no favorites have been saved yet.
 *
 * @returns The favorites list screen, or a loading state while the first load
 *   runs.
 */
export default function Favorites() {
  const { favorites, isLoading, refreshFavorites } = useFavorites();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  useFocusEffect(
    useCallback(() => {
      void refreshFavorites();
    }, [refreshFavorites])
  );
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await refreshFavorites();
    setIsRefreshing(false);
  }, [refreshFavorites]);
  const handleWordPress = useCallback((wordId: string) => {
    router.push({ pathname: "/word/[id]", params: { id: wordId, source: "favorites" } });
  }, []);
  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen
          options={{
            headerStyle: { backgroundColor: "#fff" },
            headerBlurEffect: undefined,
            headerTintColor: "#000",
            headerBackTitle: "",
            title: "",
            headerShadowVisible: false,
            headerRight: undefined,
          }}
        />
        <ActivityIndicator size="large" color={tailwindColors.gray["600"]} />
        <Text style={styles.loadingText}>{t.loadingFavorites}</Text>
      </View>
    );
  }
  return (
    <>
      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: "#fff" },
          headerBlurEffect: undefined,
          headerTintColor: "#000",
          headerBackTitle: "",
          title: "",
          headerShadowVisible: false,
          headerRight: undefined,
        }}
      />
      <View style={{ flex: 1, backgroundColor: "#fff" }}>
        <FlashList
          data={favorites}
          contentContainerStyle={[{ paddingTop: insets.top + 54, paddingBottom: insets.bottom + 20 }]}
          showsVerticalScrollIndicator={false}
          keyExtractor={(id, index) => `${id}-${index}`}
          renderItem={({ item: id }) => (
          <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <SpringPressable
              scaleTo={0.98}
              activeOpacity={0.94}
              style={styles.favoriteItem}
              onPress={() => handleWordPress(id)}
            >
              <View style={styles.favoriteContent}>
                <Text style={styles.favoriteText}>{capitalizeFirst(id)}</Text>
              </View>
              <ChevronRight size={20} color={tailwindColors.gray["400"]} />
            </SpringPressable>
          </View>
        )}
        ListHeaderComponent={
          <>
            <View style={styles.largeTitleContainer}>
              <Text style={styles.largeTitle}>{t.favoritesTitle}</Text>
            </View>
            <View style={styles.container}>
              {favorites.length > 0 && (
                <View style={styles.statsContainer}>
                  <Info size={16} color={tailwindColors.gray["600"]} />
                  <Text style={styles.statsText}>{t.favoritesCount(favorites.length)}</Text>
                </View>
              )}
            </View>
            <View style={{ height: 24 }} />
          </>
        }
        ListEmptyComponent={
          <View style={styles.container}>
            <View style={styles.emptyContainer}>
              <Heart size={48} color={tailwindColors.gray["300"]} />
              <Text style={styles.emptyTitle}>{t.noFavorites}</Text>
              <Text style={styles.emptyDescription}>{t.noFavoritesDesc}</Text>
            </View>
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[tailwindColors.gray["600"]]}
            tintColor={tailwindColors.gray["600"]}
          />
        }
      />
      {favorites.length > 0 ? (
        <AdaptiveBannerAd screen="favorites" style={{ paddingBottom: insets.bottom }} />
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
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#fff",
    gap: 12,
    padding: 32,
  },
  loadingText: {
    fontSize: 16,
    fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["600"],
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
  favoriteItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 16,
    padding: 16,
  },
  favoriteContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  favoriteText: {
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
