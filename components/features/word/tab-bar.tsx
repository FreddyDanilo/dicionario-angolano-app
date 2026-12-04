import { useRef, useState, useEffect } from "react";
import {
  View,
  Text,
  Animated,
  Easing,
  StyleSheet,
  LayoutChangeEvent,
} from "react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { SpringPressable } from "@/components/ui/spring-pressable";
/** A single tab shown in the word tab bar. */
interface Tab {
  /** Stable identifier compared against `activeTab`. */
  id: string;
  /** Text shown inside the tab. */
  label: string;
}
/** Props for the {@link WordTabBar} component. */
interface WordTabBarProps {
  /** Tabs to render, in order. */
  tabs: Tab[];
  /** Id of the currently selected tab. */
  activeTab: string;
  /**
   * Called when a tab is pressed.
   *
   * @param tabId Id of the pressed tab.
   * @param direction Side the indicator should come from.
   */
  onTabChange: (tabId: string, direction: "left" | "right") => void;
}
/**
 * Horizontal tab bar whose pill-shaped background slides to the active tab.
 *
 * @param tabs — Tabs to render, in order.
 * @param activeTab — Id of the currently selected tab.
 * @param onTabChange — Called with the pressed tab id and the direction the
 * indicator should move.
 */
export function WordTabBar({ tabs, activeTab, onTabChange }: WordTabBarProps) {
  const [indicatorInitialized, setIndicatorInitialized] = useState(false);
  const [indicatorAnim] = useState(() => new Animated.Value(0));
  const [indicatorWidthAnim] = useState(() => new Animated.Value(0));
  const tabLayoutsRef = useRef<{ [key: string]: { x: number; width: number } }>({});
  useEffect(() => {
    if (indicatorInitialized && tabLayoutsRef.current[activeTab]) {
      const newTabLayout = tabLayoutsRef.current[activeTab];
      const easing = Easing.out(Easing.cubic);
      Animated.parallel([
        Animated.timing(indicatorAnim, {
          toValue: newTabLayout.x,
          duration: 280,
          easing,
          useNativeDriver: false,
        }),
        Animated.timing(indicatorWidthAnim, {
          toValue: newTabLayout.width,
          duration: 280,
          easing,
          useNativeDriver: false,
        }),
      ]).start();
    }
  }, [activeTab, indicatorInitialized, indicatorAnim, indicatorWidthAnim]);
  const handleLayout = (event: LayoutChangeEvent, tabId: string) => {
    const { x, width } = event.nativeEvent.layout;
    tabLayoutsRef.current[tabId] = { x, width };
    if (activeTab === tabId && !indicatorInitialized) {
      indicatorAnim.setValue(x);
      indicatorWidthAnim.setValue(width);
      setIndicatorInitialized(true);
    }
  };
  const handlePress = (tabId: string) => {
    const currentIndex = tabs.findIndex((t) => t.id === activeTab);
    const newIndex = tabs.findIndex((t) => t.id === tabId);
    const direction = newIndex > currentIndex ? "left" : "right";
    onTabChange(tabId, direction);
  };
  return (
    <View style={styles.tabContainer}>
      <Animated.View
        style={[
          styles.activeIndicator,
          {
            transform: [{ translateX: indicatorAnim }],
            width: indicatorWidthAnim,
          },
        ]}
      />
      {tabs.map((tab) => (
        <SpringPressable
          key={tab.id}
          onLayout={(e) => handleLayout(e, tab.id)}
          onPress={() => handlePress(tab.id)}
          style={[styles.tab, activeTab === tab.id && styles.activeTab]}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === tab.id && styles.activeTabText,
            ]}
          >
            {tab.label}
          </Text>
        </SpringPressable>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  tabContainer: {
    flexDirection: "row",
    paddingHorizontal: 16,
    gap: 4,
    position: "relative",
    alignItems: "center",
    marginBottom: 12,
  },
  tab: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    position: "relative",
    zIndex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  activeTab: {},
  tabText: {
    fontSize: 15,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: "#9CA3AF",
  },
  activeTabText: {
    color: "#000",
  },
  activeIndicator: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 20,
    zIndex: 0,
  },
});
