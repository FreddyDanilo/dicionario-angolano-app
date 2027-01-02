import { useRef, useEffect } from "react";
import { KVStore } from "@/services/storage-kv";
import * as StoreReview from "expo-store-review";

import { useApp } from "@/context/app-context";
import { useAds } from "@/context/ads-context";
import { getAudio } from "@/data-access/get-audio";
import { AnalyticsService, type WordViewSource } from "@/services/analytics";
import { getRemoteAdsConfig } from "@/services/remote-config-sync";
import type { Word } from "@/types/word";

const REVIEW_COUNT_KEY = "@word_view_count";
const HAS_REVIEWED_KEY = "@has_reviewed_app";
const INTERSTITIAL_COUNT_KEY = "@word_interstitial_count";

/**
 * Tracks distinct word views, reports the analytics event and triggers the
 * store review prompt and interstitial ads.
 *
 * Each word is recorded once per mount: the `word_viewed` event carries the
 * navigation source and the word's features, the fifth distinct view asks for a
 * store review (when the platform supports it) and every third view plays an
 * interstitial, with counters persisted in AsyncStorage.
 *
 * @param word - Word currently open, or `null`/`undefined` while it loads.
 * @param source - Where the navigation started; defaults to `direct`.
 */
export function useWordReview(
  word: Word | null | undefined,
  source: WordViewSource = "direct"
) {
  const hasViewedRef = useRef<Set<string>>(new Set());
  const { onWordViewed } = useApp();
  const { prepareInterstitial, playInterstitial } = useAds();

  useEffect(() => {
    async function checkReview() {
      const key = word?.word;
      if (!key || hasViewedRef.current.has(key)) return;

      hasViewedRef.current.add(key);

      try {
        onWordViewed(key);

        AnalyticsService.logEvent("word_viewed", {
          word: key,
          source,
          has_audio: Boolean(getAudio(key)),
          has_examples: Boolean(word?.examples?.length),
          is_sensitive: Boolean(word?.isSensitive),
        });

        const hasReviewed = await KVStore.getItem(HAS_REVIEWED_KEY);
        const currentReviewCount = await KVStore.getItem(REVIEW_COUNT_KEY);
        const newReviewCount = (parseInt(currentReviewCount || "0", 10) + 1).toString();

        if (hasReviewed !== "true") {
          await KVStore.setItem(REVIEW_COUNT_KEY, newReviewCount);

          if (parseInt(newReviewCount, 10) === 5) {
            if (await StoreReview.hasAction()) {
              await StoreReview.requestReview();
              await KVStore.setItem(HAS_REVIEWED_KEY, "true");
              AnalyticsService.logEvent("store_review_requested", {
                trigger: "word_views",
              });
            }
          }
        }

        const interstitialEvery = getRemoteAdsConfig().interstitialEveryNWords;
        const currentAdCount = await KVStore.getItem(INTERSTITIAL_COUNT_KEY);
        let newAdCount = parseInt(currentAdCount || "0", 10) + 1;

        if (newAdCount % interstitialEvery === interstitialEvery - 1) {
          prepareInterstitial("word_navigation");
        } else if (newAdCount % interstitialEvery === 0) {
          const showed = playInterstitial("word_navigation");
          if (!showed) {
            newAdCount -= 1;
          }
        }

        await KVStore.setItem(INTERSTITIAL_COUNT_KEY, newAdCount.toString());
      } catch (error) {
        AnalyticsService.recordError("word_review", error);
      }
    }

    void checkReview();
  }, [word, source, onWordViewed, prepareInterstitial, playInterstitial]);
}
