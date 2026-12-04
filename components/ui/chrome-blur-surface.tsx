import { BlurTargetRef, isAndroidBlurSupported } from "../../context/screen-blur-context";
import { BlurTint, BlurView } from "expo-blur";
import { ReactNode } from "react";
import { Platform, StyleProp, StyleSheet, View, ViewProps, ViewStyle } from "react-native";

interface ChromeBlurSurfaceProps extends ViewProps {
  /** Target `BlurTargetView` ref for Android 12+ hardware-accelerated blur. */
  blurTarget?: BlurTargetRef | undefined;
  /** Key that forces Android `BlurView` to re-bind cleanly when the active target changes. */
  blurTargetKey?: string | undefined;
  /** Blur intensity passed to `BlurView`. Defaults to `80`. */
  intensity?: number | undefined;
  /** Tint passed to `BlurView`. Defaults to `"light"`. */
  tint?: BlurTint | undefined;
  /** Translucent tint painted behind the blur on iOS and Android. */
  blurBackgroundColor: string;
  /** Darkening veil painted over the Android 12+ blur, before the children. */
  androidOverlayColor: string;
  /** Opaque surface colour used on Android < 12 or when no blur target is active. */
  fallbackBackgroundColor: string;
  /** Optional corner radius forwarded to the native blur backdrop so rounded surfaces clip cleanly on Android. */
  borderRadius?: number | undefined;
  /** Container styles applied to the outer surface (`BlurView` or fallback `View`). */
  style?: StyleProp<ViewStyle> | undefined;
  children?: ReactNode;
}

/**
 * Shared chrome surface for page headers and page bottom bars.
 *
 * - iOS: native `BlurView` (`UIVisualEffectView`) over `blurBackgroundColor`.
 * - Android 12+ (API 31+) with an active `blurTarget`: GPU `BlurView`
 *   (`dimezisBlurViewSdk31Plus`) plus a veil painted *inside* it, because on
 *   Android the outer `style.backgroundColor` sits behind the blurred snapshot.
 * - Android < 12 or without an active target: solid `fallbackBackgroundColor`,
 *   with no `BlurView` mounted at all.
 *
 * The backdrop is an absolute sibling of the children, so a change of
 * `blurTargetKey` re-binds the native blur without unmounting the controls.
 *
 * @param props Surface configuration, including the Android blur target.
 * @returns The blur surface with the given children on top of it.
 */
export function ChromeBlurSurface({
  blurTarget,
  blurTargetKey,
  intensity = 80,
  tint = "light",
  blurBackgroundColor,
  androidOverlayColor,
  fallbackBackgroundColor,
  borderRadius,
  style,
  children,
  ...rest
}: ChromeBlurSurfaceProps) {
  const radiusStyle = borderRadius != null ? { borderRadius } : undefined;
  let backdrop: ReactNode;

  if (Platform.OS === "ios") {
    backdrop = (
      <BlurView
        intensity={intensity}
        tint={tint}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: blurBackgroundColor }, radiusStyle]}
      />
    );
  } else if (isAndroidBlurSupported() && blurTarget?.current) {
    backdrop = (
      <BlurView
        key={blurTargetKey}
        intensity={intensity}
        tint={tint}
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={blurTarget}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: blurBackgroundColor }, radiusStyle]}
      >
        <View
          pointerEvents="none"
          testID="android-blur-darken-overlay"
          style={[StyleSheet.absoluteFill, { backgroundColor: androidOverlayColor }, radiusStyle]}
        />
      </BlurView>
    );
  } else {
    backdrop = (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: fallbackBackgroundColor }, radiusStyle]}
      />
    );
  }

  return (
    <View style={style} {...rest}>
      {backdrop}
      {children}
    </View>
  );
}
