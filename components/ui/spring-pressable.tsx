import { memo, useCallback, useEffect, useMemo } from "react";
import {
  type AccessibilityRole,
  type AccessibilityState,
  type GestureResponderEvent,
  type Insets,
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import Animated, {
  type AnimatedStyle,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { MOTION } from "@/constants/motion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Props for the {@link SpringPressable} component. */
export interface SpringPressableProps {
  children?: React.ReactNode;
  onPress?: (event: GestureResponderEvent) => void;
  onLongPress?: (event: GestureResponderEvent) => void;
  onPressIn?: (event: GestureResponderEvent) => void;
  onPressOut?: (event: GestureResponderEvent) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /**
   * Extra animated style (colors, borders). It is applied after the static
   * style and before the press scale. Callers must not animate `transform` or
   * `opacity` here: those two belong to the primitive.
   */
  animatedStyle?: AnimatedStyle<ViewStyle>;
  hitSlop?: Insets | number;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  pointerEvents?: ViewProps["pointerEvents"];
  /** Target scale while pressed. Defaults to `0.94`. */
  scaleTo?: number;
  /** Target opacity multiplier while pressed. Defaults to `0.86`. */
  activeOpacity?: number;
}

/**
 * Shared UI-thread spring pressable primitive used across the dictionary.
 *
 * Press physics:
 * - press-in: spring scale `1 -> 0.94` (`MOTION.spring.press`) plus a `0.86`
 *   opacity fade (`75ms`);
 * - press-out: spring release back to `1` and opacity `1`
 *   (`MOTION.duration.fast`);
 * - multiplies the caller's `style.opacity` (for example a disabled `0.5`)
 *   instead of overriding it;
 * - respects `useReducedMotion()`: no scale bounce, keeps the subtle fade.
 */
export const SpringPressable = memo(function SpringPressable({
  children,
  onPress,
  onLongPress,
  onPressIn,
  onPressOut,
  onLayout,
  disabled = false,
  style,
  animatedStyle,
  hitSlop,
  testID,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = "button",
  accessibilityState,
  pointerEvents,
  scaleTo = 0.94,
  activeOpacity = 0.86,
}: SpringPressableProps) {
  const reducedMotion = useReducedMotion();
  const pressScale = useSharedValue(1);
  const pressOpacity = useSharedValue(1);

  /** Opacity declared by the caller (disabled, loading, etc.). */
  const baseOpacity = useMemo(() => {
    if (!style) return 1;
    const flat = StyleSheet.flatten(style);
    return typeof flat?.opacity === "number" ? flat.opacity : 1;
  }, [style]);
  const baseOpacitySV = useSharedValue(baseOpacity);

  useEffect(() => {
    baseOpacitySV.value = baseOpacity;
  }, [baseOpacity, baseOpacitySV]);

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      if (disabled) return;
      if (!reducedMotion) {
        pressScale.value = withSpring(scaleTo, MOTION.spring.press);
      }
      pressOpacity.value = withTiming(activeOpacity, { duration: 75 });
      onPressIn?.(event);
    },
    [disabled, reducedMotion, scaleTo, activeOpacity, pressScale, pressOpacity, onPressIn],
  );

  const handlePressOut = useCallback(
    (event: GestureResponderEvent) => {
      if (!reducedMotion) {
        pressScale.value = withSpring(1, MOTION.spring.press);
      }
      pressOpacity.value = withTiming(1, { duration: MOTION.duration.fast });
      onPressOut?.(event);
    },
    [reducedMotion, pressScale, pressOpacity, onPressOut],
  );

  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      if (disabled) return;
      onPress?.(event);
    },
    [disabled, onPress],
  );

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
    opacity: baseOpacitySV.value * pressOpacity.value,
  }));

  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        ...accessibilityState,
        disabled: Boolean(disabled) || Boolean(accessibilityState?.disabled),
      }}
      pointerEvents={pointerEvents}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      onLongPress={onLongPress}
      onLayout={onLayout}
      disabled={disabled}
      hitSlop={hitSlop}
      style={[style, animatedStyle, pressStyle]}
    >
      {children}
    </AnimatedPressable>
  );
});
