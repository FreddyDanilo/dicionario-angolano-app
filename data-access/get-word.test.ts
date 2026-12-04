import { getWord } from "./get-word";
import { manageHistory } from "@/helpers/manage-history";
jest.mock("@/helpers/manage-history", () => ({
  manageHistory: jest.fn().mockResolvedValue([]),
}));
jest.mock("../assets/database/words.json", () => ({
  words: [
    { word: "camba" },
    { word: "madié" },
  ],
}));
describe("DataAccess/getWord", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it("should return null if word parameter is missing or empty", () => {
    const resultEmpty = getWord({ word: "" });
    expect(resultEmpty.word).toBeNull();
    const resultUndefined = getWord({});
    expect(resultUndefined.word).toBeNull();
  });
  it("should handle word passed as an array and find the exact match", () => {
    const result = getWord({ word: ["camba", "other"] });
    expect(result.word).toEqual({ word: "camba" });
    expect(manageHistory).toHaveBeenCalledTimes(1);
    expect(manageHistory).toHaveBeenCalledWith({ word: "camba" });
  });
  it("should find a word case-insensitively and trigger manageHistory", () => {
    const result = getWord({ word: "CAMBA" });
    expect(result.word).toEqual({ word: "camba" });
    expect(manageHistory).toHaveBeenCalledTimes(1);
  });
  it("should return null if the word does not exist in the database", () => {
    const result = getWord({ word: "notfound" });
    expect(result.word).toBeNull();
    expect(manageHistory).not.toHaveBeenCalled();
  });
});
