import { tailwindColors } from "@/constants/tailwind-colors";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { useApp } from "@/context/app-context";
import { Search, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useLanguage } from "@/context/language-context";
import { AnalyticsService } from "@/services/analytics";
/**
 * Search field for the dictionary list.
 *
 * Keeps a local value mirrored with the app-wide search, debounces typing into
 * `searchWord` by 300 ms, and animates its border and background on focus. The
 * clear button resets both the local and the global query.
 */
export function SearchBar() {
  const { searchWord, searchValue } = useApp();
  const { t } = useLanguage();
  const [localSearch, setLocalSearch] = useState(searchValue);
  const [focused, setFocused] = useState(false);
  const [focusAnim] = useState(() => new Animated.Value(0));
  const lastLoggedQuery = useRef("");
  useEffect(() => {
    // eslint-disable-next-line
    setLocalSearch(searchValue);
  }, [searchValue]);
  useEffect(() => {
    const handler = setTimeout(() => {
      searchWord(localSearch);

      const term = localSearch.trim();
      if (term.length >= 2 && term !== lastLoggedQuery.current) {
        lastLoggedQuery.current = term;
        AnalyticsService.logEvent("search", { search_term: term });
      }
    }, 300);
    return () => clearTimeout(handler);
  }, [localSearch, searchWord]);
  const handleClearSearch = () => {
    setLocalSearch("");
    searchWord("");
  };
  useEffect(() => {
    Animated.timing(focusAnim, {
      toValue: focused ? 1 : 0,
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [focused, focusAnim]);
  const borderColor = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [tailwindColors.gray["200"], tailwindColors.gray["400"]],
  });
  const backgroundColor = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [tailwindColors.gray["50"], tailwindColors.gray["100"]],
  });
  return (
    <View style={styles.wrapper}>
      <Animated.View
        style={[
          styles.container,
          {
            borderColor,
            backgroundColor,
          },
        ]}
      >
        <Search
          size={18}
          color={
            focused ? tailwindColors.gray["800"] : tailwindColors.gray["500"]
          }
          style={styles.icon}
        />
        <TextInput
          style={styles.input}
          placeholder={t.searchPlaceholder}
          placeholderTextColor={tailwindColors.gray["500"]}
          value={localSearch}
          onChangeText={setLocalSearch}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {localSearch.length > 0 && (
          <SpringPressable
            scaleTo={0.9}
            onPress={handleClearSearch}
            style={styles.clearButton}
          >
            <X
              size={18}
              color={tailwindColors.gray["500"]}
            />
          </SpringPressable>
        )}
      </Animated.View>
    </View>
  );
}
const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: "transparent",
    zIndex: 999,
  },
  container: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 24,
    paddingHorizontal: 14,
  },
  icon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: 13,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["900"],
    paddingVertical: 12,
  },
  clearButton: {
    marginLeft: 8,
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tailwindColors.gray["200"],
    borderRadius: 14,
  },
});
