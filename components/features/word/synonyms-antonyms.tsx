import { useEffect, useState } from "react";
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { Tags } from "lucide-react-native";
import { DetailCard } from "@/components/features/words/cards/detail-card";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { tailwindColors } from "@/constants/tailwind-colors";
import { capitalizeFirst } from "@/helpers/capitalize-first";
import { router } from "expo-router";
import { WORDS } from "@/assets/database/database";
interface Props {
  title: string;
  items: string[];
}

/**
 * Lifts every character of the text one after another, creating a rolling
 * wave effect.
 *
 * @param text - Text to animate.
 * @param style - Style applied to each character.
 * @param trigger - Restarts the wave each time it becomes true.
 */
function RollingWaveText({
  text,
  style,
  trigger,
}: {
  text: string;
  style: StyleProp<TextStyle>;
  trigger: boolean;
}) {
  const chars = text.split("");
  const [anims] = useState(() => chars.map(() => new Animated.Value(0)));

  useEffect(() => {
    if (trigger) {
      anims.forEach(a => a.setValue(0));

      const animations = anims.map((anim) =>
        Animated.timing(anim, {
          toValue: 1,
          duration: 350,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        })
      );

      Animated.stagger(40, animations).start();
    }
  }, [trigger, anims]);

  return (
    <View style={{ flexDirection: "row", overflow: "hidden", height: 22 }}>
      {chars.map((char, i) => {
        const translateY = anims[i].interpolate({
          inputRange: [0, 1],
          outputRange: [0, -22]
        });
        return (
          <Animated.View key={i} style={{ transform: [{ translateY }] }}>
            <Text style={[style, { height: 22, lineHeight: 22 }]}>{char}</Text>
            <Text style={[style, { height: 22, lineHeight: 22 }]}>{char}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

/**
 * Card with clickable synonym or antonym tags.
 *
 * Tags whose word exists in the dictionary cycle through a rolling-text
 * animation and open that word on press; the others are shown disabled.
 *
 * @param title - Card title, e.g. "Synonym" or "Antonym".
 * @param items - Words to display as tags.
 */
export function WordSynonymsAntonyms({ title, items }: Props) {
  const [randomActiveIndex, setRandomActiveIndex] = useState(0);

  const parsedItems = items.map(item => ({
    word: item,
    exists: WORDS.some((w) => w.word.toLocaleLowerCase() === item.toLocaleLowerCase())
  }));

  const activeCount = parsedItems.filter(i => i.exists).length;

  useEffect(() => {
    if (activeCount === 0) return;
    const interval = setInterval(() => {
      setRandomActiveIndex((prev: number) => {
        if (activeCount <= 1) return 0;
        let next = prev;
        while (next === prev) {
          next = Math.floor(Math.random() * activeCount);
        }
        return next;
      });
    }, 2000);
    return () => clearInterval(interval);
  }, [activeCount]);

  if (!items || items.length === 0) return null;

  let activeIndexCounter = 0;
  return (
    <DetailCard title={title} icon={Tags}>
      <View style={styles.container}>
        {parsedItems.map((item, idx) => {
          if (!item.exists) {
            return (
              <View key={idx} style={styles.tagDisabled}>
                <Text style={styles.tagTextDisabled}>{capitalizeFirst(item.word)}</Text>
              </View>
            );
          }

          const myActiveIndex = activeIndexCounter++;
          const isMyTurn = randomActiveIndex === myActiveIndex;

          return (
            <SpringPressable
              key={idx}
              style={styles.tag}
              onPress={() =>
                router.push({
                  pathname: "/word/[id]",
                  params: { id: item.word, source: "synonym" },
                })
              }
            >
              <RollingWaveText
                text={capitalizeFirst(item.word)}
                style={styles.tagText}
                trigger={isMyTurn}
              />
            </SpringPressable>
          );
        })}
      </View>
    </DetailCard>
  );
}
const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  tag: {
    backgroundColor: tailwindColors.gray["200"],
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
  },
  tagDisabled: {
    backgroundColor: tailwindColors.gray["100"],
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
  },
  tagText: {
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["800"],
    fontSize: 15,
  },
  tagTextDisabled: {
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["400"],
    fontSize: 15,
  },
});
