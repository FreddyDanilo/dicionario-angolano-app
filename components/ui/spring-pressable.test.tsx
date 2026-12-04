import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { SpringPressable } from "./spring-pressable";

jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: {
      View,
      createAnimatedComponent: (Component: unknown) =>
        React.forwardRef((props: Record<string, unknown>, ref: unknown) =>
          React.createElement(Component as React.ElementType, { ...props, ref }),
        ),
    },
    useSharedValue: (initial: unknown) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => false,
    withSpring: (value: unknown) => value,
    withTiming: (value: unknown) => value,
  };
});

jest.mock("react-native-worklets", () => ({
  __esModule: true,
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));

describe("components/ui/spring-pressable", () => {
  it("calls onPress once for an enabled button", async () => {
    const onPress = jest.fn();
    const { getByTestId } = await render(
      <SpringPressable testID="btn" onPress={onPress}>
        <Text>Consultar</Text>
      </SpringPressable>,
    );

    await fireEvent.press(getByTestId("btn"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("preserves caller baseOpacity and blocks press when disabled", async () => {
    const onPress = jest.fn();
    const { getByTestId } = await render(
      <SpringPressable testID="btn" disabled style={{ opacity: 0.35 }} onPress={onPress}>
        <Text>Desabilitado</Text>
      </SpringPressable>,
    );

    const button = getByTestId("btn");
    const flattened = StyleSheet.flatten(button.props.style);
    expect(flattened.opacity).toBeCloseTo(0.35, 2);

    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("merges accessibility state instead of replacing it", async () => {
    const { getByTestId } = await render(
      <SpringPressable
        testID="btn"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: true }}
      >
        <Text>Li e concordo</Text>
      </SpringPressable>,
    );

    const button = getByTestId("btn");
    expect(button.props.accessibilityRole).toBe("checkbox");
    expect(button.props.accessibilityState).toEqual({ checked: true, disabled: false });
  });
});
