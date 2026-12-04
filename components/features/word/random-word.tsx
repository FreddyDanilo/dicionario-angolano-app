import { useEffect, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  Animated,
  Easing,
} from "react-native";
import { Image } from "expo-image";
import { Shuffle } from "lucide-react-native";
import { router } from "expo-router";
import { getRandomWord } from "@/data-access/get-random-word";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { tailwindColors } from "@/constants/tailwind-colors";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { useLanguage } from "@/context/language-context";
const source = require("../../../assets/images/illustrations/random-word.png");
/**
 * "Random word" card with a slowly rotating shuffle icon and an illustration.
 *
 * Picks one word when mounted and opens its detail screen on press.
 */
export function RandomWord() {
  const { t, locale } = useLanguage();
  const [random] = useState<{
    word: string;
    meanings: string[];
    englishMeanings?: string[];
  } | null>(() => getRandomWord());
  const [spinValue] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.delay(2000),
        Animated.timing(spinValue, {
          toValue: 1,
          duration: 1000,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(spinValue, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [spinValue]);
  const handleWordClick = () => {
    if (random?.word) {
      router.navigate({
        pathname: "/word/[id]",
        params: { id: random.word, source: "random" },
      });
    }
  };
  const spin = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });
  if (!random) return null;
  return (
    <SpringPressable scaleTo={0.98} activeOpacity={0.94} onPress={handleWordClick}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Animated.View style={{ transform: [{ rotate: spin }] }}>
            <Shuffle size={20} color={tailwindColors.green["600"]} />
          </Animated.View>
          <Text style={styles.headerText}>{t.randomWord}</Text>
        </View>
        <View style={styles.content}>
          <View style={styles.wordSection}>
            <Text style={styles.wordText}>{capitalizeFirst(random.word)}</Text>
          </View>
          <View style={styles.meaningSection}>
            <Text style={styles.meaningLabel}>{t.meanings}</Text>
            <Text style={styles.meaningText}>
              {capitalizeFirst(
                (locale === "en" && random.englishMeanings && random.englishMeanings.length > 0)
                  ? random.englishMeanings[0]
                  : random.meanings[0]
              )}
            </Text>
          </View>
        </View>
      </View>
      <Image source={source} style={styles.illustration} contentFit="contain" />
    </SpringPressable>
  );
}
const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    backgroundColor: tailwindColors.gray["50"],
    padding: 18,
    position: "relative",
    minHeight: 120,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  headerText: {
    fontSize: 15,
    fontFamily: "SpaceGrotesk_700Bold",
    color: tailwindColors.gray["800"],
  },
  content: {
    gap: 8,
    marginRight: 100,
  },
  wordSection: {
    marginBottom: 4,
  },
  wordText: {
    fontSize: 19,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["900"],
  },
  meaningSection: {
    gap: 4,
  },
  meaningLabel: {
    fontSize: 11,
    fontFamily: "SpaceGrotesk_500Medium",
    color: tailwindColors.gray["500"],
    letterSpacing: 0.5,
  },
  meaningText: {
    fontSize: 15,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["600"],
    lineHeight: 22,
  },
  illustration: {
    borderRadius: 8,
    height: 160,
    position: "absolute",
    right: 0,
    bottom: 0,
    borderBottomRightRadius: 20,
    width: 160,
  },
});
