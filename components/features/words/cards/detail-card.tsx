import { ReactNode } from "react";
import { StyleSheet, Text, View, ViewStyle } from "react-native";
import { LucideIcon } from "lucide-react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
/** Props for the {@link DetailCard} container. */
interface DetailCardProps {
  /** Optional icon shown before the title. */
  icon?: LucideIcon;
  /** Color of the icon. */
  iconColor?: string;
  /** Optional header text. */
  title?: string;
  /** Color of the title. */
  titleColor?: string;
  /** Card content. */
  children: ReactNode;
  /** Extra style merged into the card container. */
  style?: ViewStyle;
}
/**
 * Rounded card used as the base container for the word detail sections, with
 * an optional icon and title header.
 *
 * @param icon — Icon rendered before the title.
 * @param iconColor — Color of the icon.
 * @param title — Header text; the header is hidden when it is missing.
 * @param titleColor — Color of the title.
 * @param children — Card content.
 * @param style — Extra style merged into the card container.
 */
export function DetailCard({
  icon: Icon,
  iconColor = "#4B5563",
  title,
  titleColor = "#111827",
  children,
  style,
}: DetailCardProps) {
  return (
    <View style={[styles.container, style]}>
      {(Icon || title) && (
        <View style={styles.header}>
          {Icon && iconColor && <Icon size={20} color={iconColor} strokeWidth={2.5} />}
          {title && <Text style={[styles.title, { color: titleColor }]}>{title}</Text>}
        </View>
      )}
      {children}
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    borderRadius: 24,
    padding: 20,
    backgroundColor: tailwindColors.gray["50"],
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 20,
  },
  title: {
    fontSize: 18,
    fontFamily: "SpaceGrotesk_700Bold",
    color: "#111827",
  },
});
