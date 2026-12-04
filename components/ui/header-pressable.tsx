import { SpringPressable, type SpringPressableProps } from "./spring-pressable";

/** Props for the {@link HeaderPressable} component. */
export type HeaderPressableProps = SpringPressableProps;

/**
 * Shared pressable primitive for interactive header buttons.
 *
 * Alias of `SpringPressable` so headers and the rest of the app share the exact
 * same UI-thread press physics.
 */
export const HeaderPressable = SpringPressable;
