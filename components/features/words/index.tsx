import { tailwindColors } from "@/constants/tailwind-colors";
import { ListItem, useWordsList } from "@/hooks/use-words-list";
import { Search } from "lucide-react-native";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Item } from "./word-row";
import { ItemMean } from "./meaning-row";
import { WordsHeader } from "./words-list-header";
import { NativeWordAdCard } from "@/components/ui/native-word-ad-card";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FlashList, ListRenderItem, FlashListRef } from "@shopify/flash-list";
import { useLanguage } from "@/context/language-context";
import { AnalyticsService } from "@/services/analytics";

const MemoizedItem = memo(Item);
const MemoizedItemMean = memo(ItemMean);
const MemoizedWordsHeader = memo(WordsHeader);

/** Initial index threshold so slot 0 (pos 4) loads immediately while deeper slots lazy-load. */
const INITIAL_NEAR_VIEWPORT_INDEX = 6;

/** How many list rows ahead of the furthest visible row may pre-acquire a native ad. */
const NATIVE_VIEWPORT_LOOKAHEAD = 6;

const CONTAINER_STYLE = {
  flex: 1,
  gap: 16,
  paddingBottom: 16,
} as const;

const VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 10,
} as const;

/**
 * Dictionary list body.
 *
 * Renders the search results or the full word list in a `FlashList`, with the
 * shortcuts header for the unfiltered list, lazy-viewport native ad cards with
 * zero collapsed-gap spacing, and an empty-state message when a search returns nothing.
 */
export const Words = memo(() => {
  const { listData, isEmpty, shouldShowList, searchValue } = useWordsList();
  const flatListRef = useRef<FlashListRef<ListItem>>(null);
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const topPadding = insets.top + 130;
  const bottomPadding = insets.bottom + 20;
  const lastEmptyQueryRef = useRef("");

  const [maxVisibleIndex, setMaxVisibleIndex] = useState(
    INITIAL_NEAR_VIEWPORT_INDEX
  );

  useEffect(() => {
    setMaxVisibleIndex(INITIAL_NEAR_VIEWPORT_INDEX);
  }, [searchValue]);

  const handleViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
      let highest = -1;
      for (const token of viewableItems) {
        if (typeof token.index === "number" && token.index > highest) {
          highest = token.index;
        }
      }
      if (highest >= 0) {
        setMaxVisibleIndex((prev) => (highest > prev ? highest : prev));
      }
    }
  ).current;

  useEffect(() => {
    const term = searchValue.trim();
    if (!isEmpty || term.length < 2 || term === lastEmptyQueryRef.current) {
      return undefined;
    }
    const timer = setTimeout(() => {
      lastEmptyQueryRef.current = term;
      AnalyticsService.logEvent("search_no_results", { search_term: term });
    }, 600);
    return () => clearTimeout(timer);
  }, [isEmpty, searchValue]);

  useEffect(() => {
    if (searchValue && flatListRef.current) {
      flatListRef.current.scrollToOffset({ offset: 0, animated: true });
    }
  }, [searchValue, listData]);

  const renderItem: ListRenderItem<ListItem> = useCallback(
    ({ item, index }) => {
      switch (item.type) {
        case "header":
          return (
            <View style={styles.rowSpacing}>
              <Text style={styles.sectionHeader}>{item.title}</Text>
            </View>
          );
        case "word":
          return (
            <View style={styles.rowSpacing}>
              <MemoizedItem item={item.data} />
            </View>
          );
        case "synonym":
          return (
            <View style={styles.rowSpacing}>
              <MemoizedItemMean item={item.data} />
            </View>
          );
        case "mean":
          return (
            <View style={styles.rowSpacing}>
              <MemoizedItemMean item={item.data} />
            </View>
          );
        case "english_meanings":
          return (
            <View style={styles.rowSpacing}>
              <MemoizedItemMean item={item.data} isEN />
            </View>
          );
        case "native_ad": {
          const isNearViewport =
            item.slotIndex === 0 ||
            index <= maxVisibleIndex + NATIVE_VIEWPORT_LOOKAHEAD;
          return (
            <NativeWordAdCard
              screen={searchValue ? "search" : "home"}
              slotId={item.slotId}
              nearViewport={isNearViewport}
              containerStyle={styles.rowSpacing}
            />
          );
        }
        default:
          return null;
      }
    },
    [searchValue, maxVisibleIndex]
  );

  const keyExtractor = useCallback((item: ListItem) => item.id, []);
  const ListHeaderComponent = useCallback(() => {
    return searchValue ? null : <MemoizedWordsHeader />;
  }, [searchValue]);

  if (isEmpty) {
    return (
      <View style={[styles.emptyContainer, { paddingTop: topPadding }]}>
        <Search size={48} color={tailwindColors.gray["300"]} />
        <Text style={styles.emptyTitle}>{t.searchNoResults}</Text>
        <Text style={styles.emptyDescription}>{t.searchNoResultsDesc}</Text>
      </View>
    );
  }

  if (!shouldShowList) {
    return <View style={CONTAINER_STYLE} />;
  }

  return (
    <View style={CONTAINER_STYLE}>
      <FlashList<ListItem>
        ref={flatListRef}
        data={listData}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        getItemType={(item) => item.type}
        ListHeaderComponent={ListHeaderComponent}
        viewabilityConfig={VIEWABILITY_CONFIG}
        onViewableItemsChanged={handleViewableItemsChanged}
        contentContainerStyle={{
          paddingTop: topPadding,
          paddingBottom: bottomPadding,
          paddingHorizontal: 16,
        }}
      />
    </View>
  );
});

Words.displayName = "Words";

const styles = StyleSheet.create({
  rowSpacing: {
    marginBottom: 16,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["600"],
    textAlign: "center",
  },
  emptyDescription: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "SpaceGrotesk_400Regular",
    color: tailwindColors.gray["500"],
    textAlign: "center",
    maxWidth: 280,
  },
  sectionHeader: {
    fontSize: 16,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: tailwindColors.gray["500"],
    marginTop: 8,
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
});
