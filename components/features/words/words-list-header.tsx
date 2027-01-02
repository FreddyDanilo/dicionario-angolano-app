import { tailwindColors } from "@/constants/tailwind-colors";
import {
  Bell,
  Heart,
  History as HistoryIcon,
  type LucideIcon,
} from "lucide-react-native";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import {
  Animated,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLanguage } from "@/context/language-context";
import { RandomWord } from "../word/random-word";
import { SpringPressable } from "@/components/ui/spring-pressable";
/**
 * Pill button used by the header shortcuts.
 *
 * Shrinks slightly while pressed and, when `item.animated` is set, blinks its
 * icon between outline and filled every two seconds.
 *
 * @param item - Visual configuration and destination of the button.
 * @param onPress - Called when the button is tapped.
 */
function AnimatedButton({
  item,
  onPress,
}: {
  item: {
    /** Icon rendered inside the button. */
    icon: LucideIcon;
    /** Text shown next to the icon. */
    label: string;
    /** Route opened when the button is pressed. */
    href: Href;
    /** Color of the icon. */
    color: string;
    /** Background color of the button. */
    bgColor: string;
    /** Blinks the icon between outline and filled. */
    animated: boolean;
    /** Starts with the icon filled. */
    filled?: boolean;
  };
  /** Called when the button is tapped. */
  onPress: () => void;
}) {
  const [iconOpacity] = useState(() => new Animated.Value(1));
  const [showFilled, setShowFilled] = useState(false);
  useEffect(() => {
    if (!item.animated) return;
    const interval = setInterval(() => {
      Animated.sequence([
        Animated.timing(iconOpacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(iconOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
      setShowFilled((prev) => !prev);
    }, 2000);
    return () => clearInterval(interval);
  }, [item.animated, iconOpacity]);
  const IconComponent = item.icon;
  const isFilled = (item.animated && showFilled) || ('filled' in item && item.filled);
  return (
    <SpringPressable scaleTo={0.94} onPress={onPress}>
      <Animated.View
        style={[
          styles.button,
          {
            backgroundColor: item.bgColor,
          },
        ]}
      >
        <Animated.View style={{ opacity: iconOpacity }}>
          <IconComponent 
            size={18} 
            color={item.color} 
            fill={isFilled ? item.color : "none"} 
          />
        </Animated.View>
        <Text style={styles.buttonText} numberOfLines={1}>
          {item.label}
        </Text>
      </Animated.View>
    </SpringPressable>
  );
}
/**
 * Header of the dictionary list: shortcuts to notifications, favorites and
 * history, followed by the random word card and the version update banner.
 */
export function WordsHeader() {
  const { t } = useLanguage();
  const items = [
    {
      icon: Bell,
      label: t.notifications,
      href: "/notifications" as const,
      color: tailwindColors.yellow["600"],
      bgColor: tailwindColors.gray["50"],
      animated: true,
    },
    {
      icon: Heart,
      label: t.favorites,
      href: "/favorites" as const,
      color: tailwindColors.red["600"],
      bgColor: tailwindColors.gray["50"],
      animated: false,
      filled: true,
    },
    {
      icon: HistoryIcon,
      label: t.history,
      href: "/history" as const,
      color: tailwindColors.blue["600"],
      bgColor: tailwindColors.gray["50"],
      animated: false,
    },
  ];
  const handleItemClick = (href: Href) => {
    router.navigate(href);
  };
  return (
    <View style={{ paddingBottom: 16 }}>
      <View style={styles.buttonsContainer}>
        {items.map((item) => (
          <AnimatedButton
            key={item.label}
            item={item}
            onPress={() => handleItemClick(item.href)}
          />
        ))}
      </View>
      <View style={styles.randomWordContainer}>
        <RandomWord />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  buttonsContainer: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
    marginTop: -16,
  },
  button: {
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
  },
  buttonText: {
    fontSize: 13,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["800"],
    flexShrink: 0,
  },
  randomWordContainer: {
    marginTop: 20,
  },
});
