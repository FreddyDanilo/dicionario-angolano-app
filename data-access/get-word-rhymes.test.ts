import { getWordRhymes } from "./get-word-rhymes";
jest.mock("@/helpers/shuffle-array", () => ({
  shuffleArray: (arr: string[]) => arr,
}));
jest.mock("@/assets/database/words.json", () => ({
  words: [
    { word: "camba", isSensitive: false },
    { word: "bamba", isSensitive: false },
    { word: "mamba", isSensitive: false },
    { word: "tamba", isSensitive: false },
    { word: "amba", isSensitive: false },
    { word: "macumba", isSensitive: false },
    { word: "catumba", isSensitive: false },
    { word: "tumba", isSensitive: false },
    { word: "omba", isSensitive: false },
    { word: "palavraomuitoextensa", isSensitive: false },
    { word: "bambaofensiva", isSensitive: true },
  ],
}));
describe("DataAccess/getWordRhymes", () => {
  it("should return empty if word length is greater than 18", () => {
    const result = getWordRhymes({ word: "palavramuitograndemesmomesmo" });
    expect(result.rhymes).toEqual([]);
    expect(result.totalRhymes).toBe(0);
  });
  it("should find rhyming words matching last 3 or 2 characters", () => {
    const result = getWordRhymes({ word: "camba" });
    expect(result.rhymes.length).toBeLessThanOrEqual(8);
    expect(result.rhymes).toContain("bamba");
    expect(result.rhymes).toContain("mamba");
    expect(result.rhymes).toContain("tamba");
    expect(result.rhymes).toContain("macumba");
    expect(result.rhymes).not.toContain("camba");
  });
  it("should exclude sensitive words and words longer than 17 chars", () => {
    const result = getWordRhymes({ word: "camba" });
    expect(result.rhymes).not.toContain("bambaofensiva");
    expect(result.rhymes).not.toContain("palavraomuitoextensa");
  });
  it("should cap the returned array to a maximum of 8 words", () => {
    const result = getWordRhymes({ word: "camba" });
    expect(result.rhymes.length).toBeLessThanOrEqual(8);
    expect(result.totalRhymes).toBe(result.rhymes.length);
  });
});
