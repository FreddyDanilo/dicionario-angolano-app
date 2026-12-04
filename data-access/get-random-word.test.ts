import { getRandomWord } from "./get-random-word";
jest.mock("@/assets/database/database", () => ({
  WORDS: [
    { word: "camba", meanings: ["amigo"], isSensitive: false },
    { word: "madié", meanings: ["indivíduo"], isSensitive: false },
    { word: "palavrao", meanings: ["ofensa"], isSensitive: true },
  ],
}));
describe("DataAccess/getRandomWord", () => {
  it("should return a random non-sensitive word from the database", () => {
    jest.spyOn(Math, "random").mockReturnValue(0);
    const result = getRandomWord();
    expect(result.word).toBe("camba");
    expect(result.meanings).toHaveLength(1);
    jest.restoreAllMocks();
  });
  it("should never return a sensitive word", () => {
    jest.spyOn(Math, "random").mockReturnValue(0.99);
    const result = getRandomWord();
    expect(result.word).toBe("madié");
    expect(result.word).not.toBe("palavrao");
    jest.restoreAllMocks();
  });
});
