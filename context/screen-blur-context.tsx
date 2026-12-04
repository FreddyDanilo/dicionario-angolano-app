import { BlurTargetView } from "expo-blur";
import { usePathname } from "expo-router";
import {
  ComponentRef,
  createContext,
  ReactNode,
  RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform, StyleProp, View, ViewStyle } from "react-native";

/** Ref pointing to a native `View` used as the target for Android hardware blur. */
export type BlurTargetRef = RefObject<ComponentRef<typeof View> | null>;

interface BlurTargetEntry {
  ref: BlurTargetRef;
  pathname?: string | undefined;
}

interface ScreenBlurContextValue {
  hasProvider: boolean;
  registerBlurTarget: (key: string, ref: BlurTargetRef, pathname?: string) => void;
  unregisterBlurTarget: (key: string, ref: BlurTargetRef) => void;
  getBlurTarget: (routeKey?: string | null) => {
    blurTarget: BlurTargetRef | undefined;
    blurTargetKey: string;
  };
}

const noop = () => {};

const DEFAULT_CONTEXT: ScreenBlurContextValue = {
  hasProvider: false,
  registerBlurTarget: noop,
  unregisterBlurTarget: noop,
  getBlurTarget: () => ({ blurTarget: undefined, blurTargetKey: "none" }),
};

const ScreenBlurContext = createContext<ScreenBlurContextValue>(DEFAULT_CONTEXT);

/**
 * Holds the current Stack screen's `route.key` provided by `screenLayout`.
 * Defaults to `null` outside a Stack navigator (such as isolated unit tests).
 */
const CurrentRouteKeyContext = createContext<string | null>(null);

/**
 * Returns whether the current device supports hardware-accelerated page chrome blur on Android.
 *
 * Android 12+ (API 31+) supports `BlurView` with `dimezisBlurViewSdk31Plus` backed by `BlurTargetView`.
 * Android 11 and below return `false` so bars keep their solid `COLORS.gray` surface with zero overhead.
 */
export function isAndroidBlurSupported(): boolean {
  return Platform.OS === "android" && Number(Platform.Version) >= 31;
}

/**
 * Provides the active Stack screen's `route.key` to descendants without calling navigation hooks
 * directly inside screen components (keeping isolated unit tests free of router container setup).
 *
 * @param props Route key of the enclosing screen and the subtree that reads it.
 * @returns The provider wrapping the given children.
 */
export function CurrentRouteKeyProvider(props: { routeKey: string | null; children: ReactNode }) {
  return (
    <CurrentRouteKeyContext.Provider value={props.routeKey}>
      {props.children}
    </CurrentRouteKeyContext.Provider>
  );
}

/**
 * Returns the enclosing Stack screen's `route.key`, or `null` outside a Stack navigator.
 */
export function useCurrentRouteKey(): string | null {
  return useContext(CurrentRouteKeyContext);
}

function normalizeTargetPathname(pathname: string): string {
  if (!pathname) return "/";
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

/**
 * Coordinates `BlurTargetView` refs across Stack screens so page headers (`CustomHeader`,
 * `AnimatedHeader`, `DockedHeaderBar`) and bottom bars (`AnimatedTabBar`, `SettingsView`,
 * `DockedBar`) can blur only the scrollable page content behind them.
 *
 * @param props The subtree that hosts the screens.
 * @returns The provider that keeps the target registry.
 */
export function ScreenBlurProvider(props: { children: ReactNode }) {
  const pathname = usePathname();
  const entriesRef = useRef<Record<string, BlurTargetEntry>>({});
  const [targetVersions, setTargetVersions] = useState<Record<string, number>>({});

  const registerBlurTarget = useCallback(
    (key: string, ref: BlurTargetRef, targetPathname?: string) => {
      const existing = entriesRef.current[key];
      if (existing && existing.ref === ref && existing.pathname === targetPathname) {
        return;
      }
      entriesRef.current[key] = { ref, pathname: targetPathname };
      setTargetVersions((prev) => ({
        ...prev,
        [key]: (prev[key] ?? 0) + 1,
      }));
    },
    [],
  );

  const unregisterBlurTarget = useCallback((key: string, ref: BlurTargetRef) => {
    if (entriesRef.current[key]?.ref !== ref) {
      return;
    }
    delete entriesRef.current[key];
    setTargetVersions((prev) => ({
      ...prev,
      [key]: (prev[key] ?? 0) + 1,
    }));
  }, []);

  const getBlurTarget = useCallback(
    (routeKey?: string | null) => {
      if (routeKey) {
        const entry = entriesRef.current[routeKey];
        return entry
          ? { blurTarget: entry.ref, blurTargetKey: `${routeKey}:${targetVersions[routeKey] ?? 0}` }
          : { blurTarget: undefined, blurTargetKey: "none" };
      }

      if (pathname) {
        const normalized = normalizeTargetPathname(pathname);
        const matched = Object.entries(entriesRef.current)
          .reverse()
          .find(([, entry]) => entry.pathname && normalizeTargetPathname(entry.pathname) === normalized);
        if (matched) {
          const [matchedKey, entry] = matched;
          return {
            blurTarget: entry.ref,
            blurTargetKey: `${matchedKey}:${targetVersions[matchedKey] ?? 0}`,
          };
        }
      }

      return { blurTarget: undefined, blurTargetKey: "none" };
    },
    [pathname, targetVersions],
  );

  const value = useMemo<ScreenBlurContextValue>(
    () => ({
      hasProvider: true,
      registerBlurTarget,
      unregisterBlurTarget,
      getBlurTarget,
    }),
    [registerBlurTarget, unregisterBlurTarget, getBlurTarget],
  );

  return <ScreenBlurContext.Provider value={value}>{props.children}</ScreenBlurContext.Provider>;
}

/**
 * Wraps scrollable page content in `BlurTargetView` on Android 12+ when mounted inside
 * `ScreenBlurProvider`. Renders children directly on iOS, Android < 12, and isolated tests.
 *
 * @param props Target key/pathname, the inner background style and the content.
 * @returns The target wrapper on Android 12+, or the children on every other platform.
 */
export function ScreenBlurTarget(props: {
  routeKey?: string | null | undefined;
  pathname?: string | undefined;
  style?: StyleProp<ViewStyle> | undefined;
  children: ReactNode;
}) {
  const { routeKey, pathname, style, children } = props;
  const targetRef = useRef<ComponentRef<typeof View> | null>(null);
  const contextRouteKey = useCurrentRouteKey();
  const resolvedKey = routeKey ?? contextRouteKey ?? pathname ?? "__default__";
  const { hasProvider, registerBlurTarget, unregisterBlurTarget } = useContext(ScreenBlurContext);
  const active = hasProvider && isAndroidBlurSupported();

  useEffect(() => {
    if (!active) {
      return;
    }
    registerBlurTarget(resolvedKey, targetRef, pathname);
    return () => {
      unregisterBlurTarget(resolvedKey, targetRef);
    };
  }, [active, pathname, registerBlurTarget, resolvedKey, unregisterBlurTarget]);

  if (!active) {
    return <>{children}</>;
  }

  return (
    <BlurTargetView ref={targetRef} style={{ flex: 1 }}>
      {/* Painted inside BlurTargetView so its RenderNode stays opaque instead of showing Android's light decorView background. */}
      <View style={[{ flex: 1 }, style]}>{children}</View>
    </BlurTargetView>
  );
}

/**
 * Resolves the `BlurTargetView` ref and re-bind key for a page header or bottom bar.
 * Pass `routeKey` for screen-scoped chrome (the Stack header), or omit it for
 * root-level chrome (the tab bar) to match by the active `pathname`.
 *
 * @param routeKey Key of the screen whose target should be used; omit to match by pathname.
 * @returns The target ref and the re-bind key for the chrome surface.
 */
export function useScreenBlurTarget(routeKey?: string | null) {
  const { getBlurTarget } = useContext(ScreenBlurContext);
  return getBlurTarget(routeKey);
}
