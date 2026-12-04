import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import * as SplashScreen from "expo-splash-screen";

interface CustomSplashScreenProps {
  /** Called once the fade-out animation completes. */
  onFinish: () => void;
}

/**
 * Animated splash overlay shown over the app after the native splash hides.
 *
 * Hides the native splash screen, fades itself out over 400 ms, then reports
 * completion so the root layout can unmount it.
 *
 * @param props Component props.
 * @param props.onFinish Called after the fade-out animation finishes.
 * @returns The full-screen fading splash overlay.
 */
export const CustomSplashScreen = ({ onFinish }: CustomSplashScreenProps) => {
  const opacity = useSharedValue(1);

  useEffect(() => {
    // Hide the native splash screen, revealing this custom one seamlessly
    void SplashScreen.hideAsync();

    // Trigger fade-out animation
    opacity.value = withTiming(
      0,
      { duration: 400 },
      (isFinished) => {
        if (isFinished) {
          scheduleOnRN(onFinish);
        }
      }
    );
  }, [onFinish, opacity]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: opacity.value,
    };
  });

  return (
    <Animated.View style={[styles.container, animatedStyle]}>
      <View style={styles.content}>
        {/* You can put an image/logo here, matching the native splash screen background color */}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute', top: 0, bottom: 0, left: 0, right: 0,
    backgroundColor: "#ffffff", // Should match native splash screen background
    zIndex: 9999,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
