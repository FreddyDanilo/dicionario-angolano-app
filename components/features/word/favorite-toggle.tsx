import { useAds } from "@/context/ads-context";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useFavorites } from "@/context/favorites-context";
import { AnalyticsService } from "@/services/analytics";
import { Heart } from "lucide-react-native";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { useCallback } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
interface Props {
  word: string;
}
/**
 * Heart button that adds or removes the word from favorites.
 *
 * Reads the current state from the favorites store, shows a spinner while the
 * store loads, and plays an interstitial ad after each toggle attempt.
 *
 * @param word - Word whose favorite state is toggled.
 */
export function FavoriteWord({ word }: Props) {
  const { isFavorite, toggleFavorite, isLoading } = useFavorites();
  const { playInterstitial } = useAds();
  const isFav = isFavorite(word);
  const handleToggleFavorite = useCallback(async () => {
    let added = false;

    try {
      added = await toggleFavorite(word);
    } catch (error) {
      AnalyticsService.recordError("favorites_toggle", error);
    }

    AnalyticsService.logEvent(
      added ? "add_to_favorites" : "remove_from_favorites",
      { word }
    );

    playInterstitial();
  }, [word, toggleFavorite, playInterstitial]);
  return (
    <View style={styles.wrapper}>
      <SpringPressable
        scaleTo={0.9}
        activeOpacity={0.6}
        style={styles.iconButton}
        onPress={() => { void handleToggleFavorite(); }}
        disabled={isLoading}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={tailwindColors.red["600"]} />
        ) : (
          <Heart
            size={24}
            color={tailwindColors.red["600"]}
            fill={isFav ? tailwindColors.red["600"] : "none"}
          />
        )}
      </SpringPressable>
    </View>
  );
}
const styles = StyleSheet.create({
  wrapper: {
    width: 32,
    height: 32,
    marginLeft: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  iconButton: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
});
