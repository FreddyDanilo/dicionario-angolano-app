import type { NativeStackHeaderProps } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useScreenBlurTarget } from "@/context/screen-blur-context";
import { ChromeBlurSurface } from "@/components/ui/chrome-blur-surface";
import { CHROME_BLUR } from "@/constants/chrome-blur";
import { HeaderPressable } from "@/components/ui/header-pressable";
import { useLanguage } from "@/context/language-context";
import type { AppScreenOptions } from "@/types/navigation";
/**
 * Custom header shared by every stack screen.
 *
 * Renders the optional left, title, right and bottom slots of the screen
 * options, with a translucent blur on iOS. Without an explicit `headerLeft` it
 * shows a back button that falls back to the home route when there is no screen
 * to return to.
 *
 * @param options Resolved navigation options for the current screen, including
 *   the custom `headerBottom` slot.
 * @param back Back-button metadata; absent when the screen has nothing to go
 *   back to.
 * @param navigation Navigation controller for the current stack.
 * @returns The rendered header, including any bottom slot.
 * @remarks
 * The back button prefers the stack's own history, then the router's, and only
 * then replaces the current route with `/`, so a deep link always has a way out.
 */
export function CustomHeader({ options, back, navigation, route }: NativeStackHeaderProps) {
  const { top } = useSafeAreaInsets();
  const { t } = useLanguage();
  const { blurTarget, blurTargetKey } = useScreenBlurTarget(route.key);
  const appOptions = options as AppScreenOptions;
  const headerColor = StyleSheet.flatten(options.headerStyle)?.backgroundColor;
  const backgroundColor = typeof headerColor === "string" ? headerColor : "#fff";
  const titleStyle = StyleSheet.flatten(options.headerTitleStyle);
  const tintColor = options.headerTintColor || "#000";
  const containerStyle = {
    paddingTop: top,
    borderBottomWidth: options.headerShadowVisible === false ? 0 : StyleSheet.hairlineWidth,
    borderBottomColor: "#e5e5e5",
  };
  const topRowStyle = {
    height: 54,
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    alignItems: "center" as const,
    paddingHorizontal: 16,
  };
  return (
    <View style={containerStyle}>
      <ChromeBlurSurface
        blurTarget={blurTarget}
        blurTargetKey={blurTargetKey}
        intensity={CHROME_BLUR.intensity}
        tint={CHROME_BLUR.tint}
        blurBackgroundColor={CHROME_BLUR.blurBackgroundColor}
        androidOverlayColor={CHROME_BLUR.androidOverlayColor}
        fallbackBackgroundColor={backgroundColor}
        style={StyleSheet.absoluteFill}
      />
      <View style={topRowStyle}>
        <View style={styles.leftContainer}>
          {options.headerLeft ? (
            options.headerLeft({ canGoBack: !!back })
          ) : back ? (
            <HeaderPressable
              accessibilityLabel={t.back}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => {
                if (navigation.canGoBack()) {
                  navigation.goBack();
                } else if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace("/");
                }
              }}
              style={styles.backButton}
            >
              <ChevronLeft color={tintColor} size={28} />
            </HeaderPressable>
          ) : null}
        </View>
        <View style={styles.titleContainer}>
        {typeof options.headerTitle === 'function' ? (
          options.headerTitle({ children: options.title || '', tintColor })
        ) : typeof options.headerTitle === 'string' && options.headerTitle !== '' ? (
          <Text style={[titleStyle, { color: tintColor }]}>
            {options.headerTitle}
          </Text>
        ) : typeof options.title === 'string' && options.title !== '' ? (
          <Text style={[titleStyle, { color: tintColor }]}>
            {options.title}
          </Text>
        ) : null}
      </View>
        <View style={styles.rightContainer}>
          {options.headerRight ? options.headerRight({ canGoBack: !!back }) : null}
        </View>
      </View>
      {appOptions.headerBottom ? appOptions.headerBottom() : null}
    </View>
  );
}
const styles = StyleSheet.create({
  leftContainer: {
    alignItems: 'flex-start',
    justifyContent: 'center',
    zIndex: 1,
  },
  titleContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 0,
    pointerEvents: 'none',
  },
  rightContainer: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    zIndex: 1,
  },
  backButton: {
    padding: 4,
    marginLeft: -4,
  }
});
