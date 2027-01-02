import { WORDS } from "@/assets/database/database";
import { AdaptiveBannerAd } from "@/components/ui/adaptive-banner-ad";
import { SpringPressable } from "@/components/ui/spring-pressable";
import { tailwindColors } from "@/constants/tailwind-colors";
import { useAds } from "@/context/ads-context";
import { useLanguage } from "@/context/language-context";
import { FONT_FAMILY } from "@/fonts";
import { useRewardedAdFree } from "@/hooks/use-rewarded-ad-free";
import { AnalyticsService } from "@/services/analytics";
import { getRemoteAdsConfig } from "@/services/remote-config-sync";
import {
  DEFAULT_QUIZ_ROUND_SIZE,
  generateQuizRound,
  getEliminatedOptionIndices,
  type QuizQuestion,
} from "@/services/quiz-generator";
import { Stack } from "expo-router";
import {
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  Trophy,
  XCircle,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const createNewRound = (): QuizQuestion[] =>
  generateQuizRound(WORDS, DEFAULT_QUIZ_ROUND_SIZE);

/**
 * Route screen for `/exercises`.
 *
 * Offline 5-question multiple-choice vocabulary quiz built directly from the
 * local Angolan Portuguese dictionary, with immediate feedback, score tracking,
 * and an optional rewarded-ad hint that eliminates 2 wrong options when
 * rewarded ads are configured and available.
 *
 * @returns The vocabulary exercises screen.
 */
export default function ExercisesScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { prepareInterstitial, playInterstitial } = useAds();
  const {
    isRewardedAvailable,
    isLoading: isHintLoading,
    watchAdForReward,
  } = useRewardedAdFree();

  const [questions, setQuestions] = useState<QuizQuestion[]>(createNewRound);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>([]);
  const [score, setScore] = useState(0);
  const [isFinished, setIsFinished] = useState(false);

  const currentQuestion = questions[currentIndex] ?? null;
  const isAnswered = selectedIndex !== null;

  /** Pre-warm Interstitial on the penultimate question so round completion shows in 0ms. */
  useEffect(() => {
    if (isFinished || questions.length < 2) return;
    if (currentIndex !== questions.length - 2) return;
    if (!getRemoteAdsConfig().exercisesInterstitialEnabled) return;

    prepareInterstitial("exercises_completion");
  }, [currentIndex, questions.length, isFinished, prepareInterstitial]);

  const handleSelectOption = useCallback(
    (optionIndex: number) => {
      if (!currentQuestion || isAnswered) return;
      if (eliminatedIndices.includes(optionIndex)) return;

      setSelectedIndex(optionIndex);
      const isCorrect = optionIndex === currentQuestion.correctIndex;
      if (isCorrect) {
        setScore((prev) => prev + 1);
      }

      AnalyticsService.logEvent("quiz_answer", {
        word: currentQuestion.word,
        correct: isCorrect,
      });
    },
    [currentQuestion, isAnswered, eliminatedIndices]
  );

  const handleUseHint = useCallback(() => {
    if (!currentQuestion || isAnswered || eliminatedIndices.length > 0) return;

    watchAdForReward(() => {
      const toEliminate = getEliminatedOptionIndices(currentQuestion, 2);
      setEliminatedIndices(toEliminate);
      AnalyticsService.logEvent("quiz_hint_used", {
        word: currentQuestion.word,
      });
    });
  }, [currentQuestion, isAnswered, eliminatedIndices.length, watchAdForReward]);

  const handleNext = useCallback(() => {
    if (currentIndex + 1 >= questions.length) {
      setIsFinished(true);
      AnalyticsService.logEvent("quiz_round_completed", {
        score,
        total: questions.length,
      });
      return;
    }

    setCurrentIndex((prev) => prev + 1);
    setSelectedIndex(null);
    setEliminatedIndices([]);
  }, [currentIndex, questions.length, score]);

  const handleNewRound = useCallback(() => {
    if (getRemoteAdsConfig().exercisesInterstitialEnabled) {
      playInterstitial("exercises_completion");
    }
    setQuestions(createNewRound());
    setCurrentIndex(0);
    setSelectedIndex(null);
    setEliminatedIndices([]);
    setScore(0);
    setIsFinished(false);
    AnalyticsService.logEvent("quiz_round_started", {});
  }, [playInterstitial]);

  const resultMessage =
    score === questions.length
      ? t.exercisesResultPerfect
      : score >= Math.ceil(questions.length * 0.6)
        ? t.exercisesResultGood
        : t.exercisesResultKeepPracticing;

  return (
    <>
      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: "#fff" },
          headerBlurEffect: undefined,
          headerShadowVisible: false,
          headerTintColor: "#000",
          headerBackTitle: "",
          title: "",
          headerRight: undefined,
        }}
      />
      <View style={styles.container}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={{
            paddingTop: insets.top + 64,
            paddingBottom: 32,
            paddingHorizontal: 16,
            gap: 20,
          }}
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.headerBlock}>
          <Text style={styles.title}>{t.exercisesTitle}</Text>
          <Text style={styles.subtitle}>{t.exercisesSubtitle}</Text>
        </View>

        {questions.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyText}>{t.exercisesEmpty}</Text>
          </View>
        ) : isFinished ? (
          <View style={styles.resultCard}>
            <View style={styles.trophyBadge}>
              <Trophy size={32} color="#111111" />
            </View>
            <Text style={styles.resultTitle}>{t.exercisesResultTitle}</Text>
            <Text style={styles.resultScore}>
              {score} / {questions.length}
            </Text>
            <Text style={styles.resultBody}>
              {t.exercisesResultScore(score, questions.length)}
            </Text>
            <Text style={styles.resultHint}>{resultMessage}</Text>

            <SpringPressable
              scaleTo={0.97}
              style={styles.primaryButton}
              onPress={handleNewRound}
              accessibilityRole="button"
            >
              <RotateCcw size={18} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>{t.exercisesNewRound}</Text>
            </SpringPressable>
          </View>
        ) : currentQuestion ? (
          <>
            <View style={styles.metaRow}>
              <Text style={styles.metaText}>
                {t.exercisesProgress(currentIndex + 1, questions.length)}
              </Text>
              <Text style={styles.metaScore}>
                {t.exercisesScore(score, questions.length)}
              </Text>
            </View>

            <View style={styles.questionCard}>
              <Text style={styles.promptLabel}>
                {t.exercisesQuestionPrompt(currentQuestion.word)}
              </Text>
              <Text style={styles.headword}>{currentQuestion.word}</Text>
            </View>

            <View style={styles.optionsList}>
              {currentQuestion.options.map((option, index) => {
                const isEliminated = eliminatedIndices.includes(index);
                const isSelected = selectedIndex === index;
                const isCorrectOption = index === currentQuestion.correctIndex;

                const optionStyle = [
                  styles.optionButton,
                  isEliminated && styles.optionEliminated,
                  isAnswered && isCorrectOption && styles.optionCorrect,
                  isAnswered &&
                    isSelected &&
                    !isCorrectOption &&
                    styles.optionWrong,
                ];

                return (
                  <SpringPressable
                    key={`${currentQuestion.id}-opt-${index}`}
                    scaleTo={0.98}
                    style={optionStyle}
                    onPress={() => handleSelectOption(index)}
                    disabled={isAnswered || isEliminated}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.optionText,
                        isEliminated && styles.optionTextEliminated,
                        isAnswered &&
                          isCorrectOption &&
                          styles.optionTextCorrect,
                        isAnswered &&
                          isSelected &&
                          !isCorrectOption &&
                          styles.optionTextWrong,
                      ]}
                    >
                      {option}
                    </Text>

                    {isAnswered && isCorrectOption ? (
                      <CheckCircle2 size={20} color="#15803D" />
                    ) : isAnswered && isSelected && !isCorrectOption ? (
                      <XCircle size={20} color="#B91C1C" />
                    ) : null}
                  </SpringPressable>
                );
              })}
            </View>

            {isRewardedAvailable && !isAnswered ? (
              eliminatedIndices.length > 0 ? (
                <Text style={styles.hintAppliedText}>{t.exercisesHintUsed}</Text>
              ) : (
                <SpringPressable
                  scaleTo={0.97}
                  style={styles.hintButton}
                  onPress={handleUseHint}
                  accessibilityRole="button"
                >
                  <Lightbulb size={18} color={tailwindColors.gray["800"]} />
                  <Text style={styles.hintButtonText}>
                    {isHintLoading
                      ? t.exercisesHintLoading
                      : t.exercisesHintButton}
                  </Text>
                </SpringPressable>
              )
            ) : null}

            {isAnswered ? (
              <View style={styles.feedbackSection}>
                <View
                  style={[
                    styles.feedbackBox,
                    selectedIndex === currentQuestion.correctIndex
                      ? styles.feedbackBoxCorrect
                      : styles.feedbackBoxWrong,
                  ]}
                >
                  <Text
                    style={[
                      styles.feedbackText,
                      selectedIndex === currentQuestion.correctIndex
                        ? styles.feedbackTextCorrect
                        : styles.feedbackTextWrong,
                    ]}
                  >
                    {selectedIndex === currentQuestion.correctIndex
                      ? t.exercisesCorrectFeedback
                      : t.exercisesWrongFeedback(currentQuestion.correctMeaning)}
                  </Text>
                  {currentQuestion.example ? (
                    <Text style={styles.exampleText}>
                      &ldquo;{currentQuestion.example}&rdquo;
                    </Text>
                  ) : null}
                </View>

                <SpringPressable
                  scaleTo={0.97}
                  style={styles.primaryButton}
                  onPress={handleNext}
                  accessibilityRole="button"
                >
                  <Text style={styles.primaryButtonText}>
                    {currentIndex + 1 >= questions.length
                      ? t.exercisesFinishRound
                      : t.exercisesNextQuestion}
                  </Text>
                </SpringPressable>
              </View>
            ) : null}
          </>
        ) : null}
        </ScrollView>
        <AdaptiveBannerAd screen="exercises" hideOnKeyboard={false} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  scrollView: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  headerBlock: {
    paddingHorizontal: 8,
    gap: 6,
  },
  title: {
    fontSize: 32,
    fontFamily: FONT_FAMILY.bold,
    color: "#000000",
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["600"],
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  metaText: {
    fontSize: 14,
    fontFamily: FONT_FAMILY.semibold,
    color: tailwindColors.gray["600"],
  },
  metaScore: {
    fontSize: 14,
    fontFamily: FONT_FAMILY.bold,
    color: "#111111",
  },
  card: {
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 20,
    padding: 20,
  },
  emptyText: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["600"],
    textAlign: "center",
  },
  questionCard: {
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 20,
    padding: 24,
    gap: 8,
  },
  promptLabel: {
    fontSize: 14,
    fontFamily: FONT_FAMILY.medium,
    color: tailwindColors.gray["600"],
  },
  headword: {
    fontSize: 28,
    fontFamily: FONT_FAMILY.bold,
    color: "#000000",
  },
  optionsList: {
    gap: 12,
  },
  optionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tailwindColors.gray["200"],
    backgroundColor: "#FFFFFF",
  },
  optionEliminated: {
    opacity: 0.35,
    backgroundColor: tailwindColors.gray["50"],
  },
  optionCorrect: {
    borderColor: "#15803D",
    backgroundColor: "#F0FDF4",
  },
  optionWrong: {
    borderColor: "#B91C1C",
    backgroundColor: "#FEF2F2",
  },
  optionText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: FONT_FAMILY.medium,
    color: "#111111",
  },
  optionTextEliminated: {
    textDecorationLine: "line-through",
    color: tailwindColors.gray["500"],
  },
  optionTextCorrect: {
    color: "#166534",
    fontFamily: FONT_FAMILY.semibold,
  },
  optionTextWrong: {
    color: "#991B1B",
    fontFamily: FONT_FAMILY.semibold,
  },
  hintButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 46,
    borderRadius: 14,
    backgroundColor: tailwindColors.gray["100"],
  },
  hintButtonText: {
    fontSize: 14,
    fontFamily: FONT_FAMILY.semibold,
    color: tailwindColors.gray["800"],
  },
  hintAppliedText: {
    fontSize: 13,
    fontFamily: FONT_FAMILY.medium,
    color: tailwindColors.gray["500"],
    textAlign: "center",
  },
  feedbackSection: {
    gap: 14,
  },
  feedbackBox: {
    padding: 16,
    borderRadius: 16,
    gap: 6,
  },
  feedbackBoxCorrect: {
    backgroundColor: "#F0FDF4",
  },
  feedbackBoxWrong: {
    backgroundColor: "#FEF2F2",
  },
  feedbackText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONT_FAMILY.semibold,
  },
  feedbackTextCorrect: {
    color: "#166534",
  },
  feedbackTextWrong: {
    color: "#991B1B",
  },
  exampleText: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["700"],
  },
  primaryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 52,
    borderRadius: 14,
    backgroundColor: "#111111",
    width: "100%",
  },
  primaryButtonText: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.bold,
    color: "#FFFFFF",
  },
  resultCard: {
    backgroundColor: tailwindColors.gray["50"],
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  trophyBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  resultTitle: {
    fontSize: 22,
    fontFamily: FONT_FAMILY.bold,
    color: "#000000",
  },
  resultScore: {
    fontSize: 36,
    fontFamily: FONT_FAMILY.bold,
    color: "#111111",
  },
  resultBody: {
    fontSize: 15,
    fontFamily: FONT_FAMILY.medium,
    color: tailwindColors.gray["700"],
    textAlign: "center",
  },
  resultHint: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONT_FAMILY.regular,
    color: tailwindColors.gray["600"],
    textAlign: "center",
    marginBottom: 8,
  },
});
