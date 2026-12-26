import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Animated, Easing } from "react-native";
import { WordAuthors } from "./authors";
import { WordDescription } from "./description";
import { WordEnglishMeanings } from "./english-meanings";
import { WordExamples } from "./examples";
import { WordMeanings } from "./meanings";
import { WordPartOfSpeech } from "./part-of-speech";
import { WordRelated } from "./related";
import { WordRhymes } from "./rhymes";
import { WordSensitive } from "./sensitive";
import { WordSynonymsAntonyms } from "./synonyms-antonyms";
import { useLanguage } from "@/context/language-context";
import type { Word } from "@/types/word";
import { getWordRelated } from "@/data-access/get-word-related";
import { getWordRhymes } from "@/data-access/get-word-rhymes";

interface WordTabContentProps {
  activeTab: string;
  word: Word;
}

/**
 * Fades and slides its children in from below, delayed by their position in
 * the list.
 *
 * @param children - Content to animate.
 * @param index - Position used to stagger the animation.
 */
function AnimatedCard({ children, index }: { children: React.ReactNode; index: number }) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(16));

  useEffect(() => {
    const delay = index * 55;
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 280,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 280,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
    return () => {
      opacity.setValue(0);
      translateY.setValue(16);
    };
  }, [index, opacity, translateY]);

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      {children}
    </Animated.View>
  );
}

/**
 * Body of the word detail screen: renders the sections of the selected tab,
 * each fading and sliding in with a small stagger.
 *
 * Known tabs are `definicao` (meanings, synonyms, examples in text, part of
 * speech), `exemplos` and `relacionados` (rhymes, related words, contributors).
 *
 * @param activeTab - Id of the tab currently selected in the tab bar.
 * @param word - Word whose content is displayed.
 */
export function WordTabContent({ activeTab, word }: WordTabContentProps) {
  const { t } = useLanguage();

  if (activeTab === "definicao") {
    const items = [
      word.isSensitive && <WordSensitive key="sensitive" isSensitive />,
      word.meanings && <WordMeanings key="meanings" meanings={word.meanings} />,
      word.englishMeanings && <WordEnglishMeanings key="english-meanings" meanings={word.englishMeanings} />,
      word.synonyms && word.synonyms.length > 0 && (
        <WordSynonymsAntonyms key="synonyms" title={t.synonyms} items={word.synonyms} />
      ),
      word.antonyms && word.antonyms.length > 0 && (
        <WordSynonymsAntonyms key="antonyms" title={t.antonyms} items={word.antonyms} />
      ),
      (word.description || word.englishDescription) && (
        <WordDescription
          key="description"
          description={word.description ?? word.englishDescription ?? ""}
          englishDescription={word.englishDescription}
        />
      ),
      word.partOfSpeech && <WordPartOfSpeech key="pos" poses={word.partOfSpeech} />,
    ].filter(Boolean);

    return (
      <View style={styles.tabContent}>
        {items.map((item, i) => (
          <AnimatedCard key={`${activeTab}-${i}`} index={i}>
            {item}
          </AnimatedCard>
        ))}
      </View>
    );
  }

  if (activeTab === "exemplos") {
    const items = [
      word.examples && word.examples.length > 0
        ? <WordExamples key="examples" examples={word.examples} />
        : <Text key="no-examples" style={styles.emptyText}>{t.noExamples}</Text>,
    ].filter(Boolean);

    return (
      <View style={styles.tabContent}>
        {items.map((item, i) => (
          <AnimatedCard key={`${activeTab}-${i}`} index={i}>
            {item}
          </AnimatedCard>
        ))}
      </View>
    );
  }

  if (activeTab === "relacionados") {
    const relatedData = getWordRelated({ word: word.word });
    const rhymesData = getWordRhymes({ word: word.word });

    const items = [
      rhymesData.totalRhymes > 0 && <WordRhymes key="rhymes" word={word.word} />,
      relatedData.totalRelated > 0 && <WordRelated key="related" word={word.word} />,
      word.author && word.author.length > 0 && <WordAuthors key="authors" authors={word.author} />,
    ].filter(Boolean);

    return (
      <View style={styles.tabContent}>
        {items.map((item, i) => (
          <AnimatedCard key={`${activeTab}-${i}`} index={i}>
            {item}
          </AnimatedCard>
        ))}
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  tabContent: {
    gap: 24,
  },
  emptyText: {
    fontSize: 16,
    fontFamily: "SpaceGrotesk_600SemiBold",
    color: "#606060",
    textAlign: "center",
    marginTop: 20,
  },
});
