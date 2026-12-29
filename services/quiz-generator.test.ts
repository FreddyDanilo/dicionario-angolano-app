import { WORDS } from "@/assets/database/database";
import type { Word } from "@/types/word";
import {
  DEFAULT_QUIZ_ROUND_SIZE,
  QUIZ_OPTIONS_COUNT,
  generateQuizRound,
  getEliminatedOptionIndices,
} from "./quiz-generator";

const createWord = (
  word: string,
  meanings: string[],
  extra?: Partial<Word>
): Word => ({
  word,
  meanings,
  author: ["Equipa"],
  partOfSpeech: ["substantivo"],
  englishMeanings: ["term"],
  ...extra,
});

const SAMPLE_WORDS: Word[] = [
  createWord("mambo", ["coisa ou assunto"], {
    examples: [
      {
        angolan: "Esse mambo está bonito.",
        portuguese: "Essa coisa está bonita.",
        english: "That thing is nice.",
      },
    ],
  }),
  createWord("kamba", ["amigo próximo"]),
  createWord("cota", ["pessoa mais velha"]),
  createWord("kubico", ["casa ou residência"]),
  createWord("bazar", ["ir embora"]),
  createWord("kumbu", ["dinheiro"]),
  createWord("sensivel", ["termo ofensivo"], { isSensitive: true }),
  createWord("vazio", []),
];

describe("Service/QuizGenerator", () => {
  it("generates 5 distinct questions with 4 unique options each", () => {
    const questions = generateQuizRound(SAMPLE_WORDS, DEFAULT_QUIZ_ROUND_SIZE);

    expect(questions).toHaveLength(DEFAULT_QUIZ_ROUND_SIZE);

    const seenWords = new Set<string>();
    for (const q of questions) {
      expect(seenWords.has(q.word)).toBe(false);
      seenWords.add(q.word);

      expect(q.options).toHaveLength(QUIZ_OPTIONS_COUNT);
      expect(new Set(q.options).size).toBe(QUIZ_OPTIONS_COUNT);
      expect(q.options[q.correctIndex]).toBe(q.correctMeaning);
    }
  });

  it("excludes sensitive entries and entries without meanings", () => {
    const questions = generateQuizRound(SAMPLE_WORDS, 10);

    expect(questions.some((q) => q.word === "sensivel")).toBe(false);
    expect(questions.some((q) => q.word === "vazio")).toBe(false);
  });

  it("never picks one of the target word's own meanings as a distractor", () => {
    const wordsWithMultiMeanings: Word[] = [
      createWord("mambo", ["coisa", "assunto"]),
      createWord("outro", ["assunto"]),
      createWord("kamba", ["amigo"]),
      createWord("cota", ["mais velho"]),
      createWord("kubico", ["casa"]),
      createWord("kumbu", ["dinheiro"]),
    ];

    const questions = generateQuizRound(wordsWithMultiMeanings, 6);
    const mamboQuestion = questions.find((q) => q.word === "mambo");

    expect(mamboQuestion).toBeDefined();
    expect(mamboQuestion?.options).not.toContain("assunto");
  });

  it("returns an empty array when fewer than 4 distinct meanings exist", () => {
    const tiny = SAMPLE_WORDS.slice(0, 3);
    expect(generateQuizRound(tiny, 5)).toEqual([]);
  });

  it("eliminates 2 distinct wrong option indices without touching the correct answer", () => {
    const [question] = generateQuizRound(SAMPLE_WORDS, 1);
    expect(question).toBeDefined();

    const eliminated = getEliminatedOptionIndices(question, 2);
    expect(eliminated).toHaveLength(2);
    expect(new Set(eliminated).size).toBe(2);
    expect(eliminated).not.toContain(question.correctIndex);
  });

  it("works reliably with the real bundled Angolan dictionary", () => {
    const questions = generateQuizRound(WORDS, 5);
    expect(questions).toHaveLength(5);
    for (const q of questions) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options[q.correctIndex]).toBe(q.correctMeaning);
    }
  });
});
