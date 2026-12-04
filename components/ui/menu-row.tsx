import { StyleSheet, Text, View } from "react-native";
import { LucideIcon } from "lucide-react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { SpringPressable } from "@/components/ui/spring-pressable";
interface MenuRowProps {
  /** Icon component shown at the start of the row. */
  icon: LucideIcon;
  /** Row label. */
  title: string;
  /** Called when the row is pressed; its presence is what makes the row pressable. */
  onPress?: () => void;
  /** Icon component shown at the end of the row. */
  rightIcon?: LucideIcon;
  /** Size of `rightIcon`, in pixels. Defaults to 24. */
  rightIconSize?: number;
  /** Text shown at the end of the row. */
  rightText?: string;
  /** Custom trailing element; takes precedence over `rightIcon`. */
  rightElement?: React.ReactNode;
}

/**
 * Single settings row with a leading icon, a label and an optional trailing
 * slot.
 *
 * Renders as a pressable row when `onPress` is provided and as static content
 * otherwise, so informational rows stay non-interactive.
 *
 * @param props Component props.
 * @param props.icon Icon shown at the start of the row.
 * @param props.title Row label.
 * @param props.onPress Called when the row is pressed; also defines whether the
 *   row is pressable.
 * @param props.rightIcon Icon shown at the end of the row.
 * @param props.rightIconSize Size of the trailing icon, in pixels.
 * @param props.rightText Text shown at the end of the row.
 * @param props.rightElement Custom trailing element, used instead of
 *   `rightIcon`.
 * @returns The rendered settings row.
 */
export function MenuRow({ 
  icon: Icon, 
  title, 
  onPress, 
  rightIcon: RightIcon, 
  rightIconSize = 24,
  rightText,
  rightElement
}: MenuRowProps) {
  const content = (
    <>
      <View style={styles.menuItemContent}>
        <View style={styles.iconContainer}>
          <Icon size={22} color={tailwindColors.gray["600"]} />
        </View>
        <Text style={styles.menuItemText}>{title}</Text>
      </View>
      {rightElement ? (
        rightElement
      ) : RightIcon ? (
        <RightIcon size={rightIconSize} color={tailwindColors.gray["400"]} />
      ) : null}
      {rightText && (
        <Text style={styles.rightText} numberOfLines={1} ellipsizeMode="tail">
          {rightText}
        </Text>
      )}
    </>
  );

  if (onPress) {
    return (
      <SpringPressable scaleTo={0.97} activeOpacity={0.9} style={styles.menuItem} onPress={onPress}>
        {content}
      </SpringPressable>
    );
  }

  return <View style={styles.menuItem}>{content}</View>;
}
const styles = StyleSheet.create({
  menuItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 20,
    backgroundColor: tailwindColors.gray["50"],
  },
  menuItemContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    flex: 1,
  },
  iconContainer: {
    width: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  menuItemText: {
    fontSize: 16,
    fontFamily: "SpaceGrotesk_500Medium",
    color: "#000",
  },
  rightText: {
    fontSize: 16,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["500"],
    maxWidth: "50%",
    textAlign: "right",
  },
});
