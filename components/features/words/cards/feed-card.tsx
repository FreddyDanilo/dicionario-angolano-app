import { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AlertTriangle, MessageSquare, Volume2, ChevronRight } from "lucide-react-native";
import { tailwindColors } from "@/constants/tailwind-colors";
import { SpringPressable } from "@/components/ui/spring-pressable";
/** Props for the {@link FeedCard} row. */
interface FeedCardProps {
  /** Called when the card is tapped. */
  onPress: () => void;
  /** Called on a long press, when provided. */
  onLongPress?: () => void;
  /** Background color of the card. */
  bgColor?: string;
  /** Shows the sensitive-word warning icon. */
  hasSensitive?: boolean;
  /** Shows the examples icon. */
  hasExamples?: boolean;
  /** Shows the audio icon. */
  hasAudio?: boolean;
  /** Hides the trailing chevron. */
  hideArrow?: boolean;
  /** Row content. */
  children: ReactNode;
}
/**
 * Pressable feed row used by the dictionary list.
 *
 * Shows its content with optional status icons (sensitive word, examples,
 * audio), a trailing chevron, and a subtle scale animation while pressed.
 *
 * @param onPress - Called when the card is tapped.
 * @param onLongPress - Called on a long press, when provided.
 * @param bgColor - Background color of the card.
 * @param hasSensitive - Shows the sensitive-word warning icon.
 * @param hasExamples - Shows the examples icon.
 * @param hasAudio - Shows the audio icon.
 * @param hideArrow - Hides the trailing chevron.
 * @param children - Row content.
 */
export function FeedCard({
  onPress,
  onLongPress,
  bgColor = tailwindColors.gray["50"],
  hasSensitive,
  hasExamples,
  hasAudio,
  hideArrow,
  children,
}: FeedCardProps) {
  return (
    <SpringPressable
      scaleTo={0.98}
      activeOpacity={0.94}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[styles.container, { backgroundColor: bgColor }]}
    >
        <View style={styles.contentArea}>
          {children}
        </View>
        <View style={styles.iconsContainer}>
          {hasSensitive && (
            <AlertTriangle size={18} color={tailwindColors.orange["500"]} />
          )}
          {hasExamples && (
            <MessageSquare size={18} color={tailwindColors.gray["600"]} />
          )}
          {hasAudio && (
            <Volume2 size={18} color={tailwindColors.gray["600"]} />
          )}
          {!hideArrow && (
            <ChevronRight size={20} color={tailwindColors.gray["400"]} />
          )}
        </View>
    </SpringPressable>
  );
}
const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 20,
    padding: 18,
  },
  contentArea: {
    flex: 1,
    paddingRight: 16,
    gap: 4,
  },
  iconsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
});
