import { ReactNode, useEffect, useState } from "react";
import { StyleSheet, View, Animated, Easing } from "react-native";
import { ChevronDown, LucideIcon } from "lucide-react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { MenuRow } from "./menu-row";
interface MenuAccordionProps {
  /** Icon component shown at the start of the header row. */
  icon: LucideIcon;
  /** Label shown in the header row. */
  title: string;
  /** Whether the section content is currently visible. */
  isExpanded: boolean;
  /** Called when the header row is pressed to expand or collapse the section. */
  onToggle: () => void;
  /** Content revealed while the section is expanded. */
  children: ReactNode;
}

/**
 * Collapsible settings section with an animated chevron.
 *
 * The expanded state is owned by the parent; this component only animates the
 * chevron and mounts the children while `isExpanded` is true.
 *
 * @param props Component props.
 * @param props.icon Icon shown next to the title.
 * @param props.title Section label.
 * @param props.isExpanded Whether the children are shown.
 * @param props.onToggle Called when the header row is pressed.
 * @param props.children Content revealed while expanded.
 * @returns The accordion header and, when expanded, its content.
 */
export function MenuAccordion({ icon, title, isExpanded, onToggle, children }: MenuAccordionProps) {
  const [rotateAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(rotateAnim, {
      toValue: isExpanded ? 1 : 0,
      duration: 250,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [isExpanded, rotateAnim]);

  const rotation = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "180deg"]
  });

  return (
    <View>
      <MenuRow
        icon={icon}
        title={title}
        onPress={onToggle}
        rightElement={
          <Animated.View style={{ transform: [{ rotate: rotation }] }}>
            <ChevronDown size={24} color={tailwindColors.gray["400"]} />
          </Animated.View>
        }
      />
      {isExpanded && (
        <View style={styles.expandedContent}>
          {children}
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  expandedContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 4,
    backgroundColor: tailwindColors.gray["50"],
    gap: 12,
  },
});
