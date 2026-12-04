import { getAudio } from "./get-audio";
jest.mock("@/assets/database/audios", () => ({
  AUDIOS: [
    { word: "camba", audio: "require-path-camba" },
    { word: "MUKUA", audio: "require-path-mukua" },
  ],
}));
describe("DataAccess/getAudio", () => {
  it("should return the audio path for an exact match", () => {
    const audio = getAudio("camba");
    expect(audio).toBe("require-path-camba");
  });
  it("should return the audio path ignoring case differences", () => {
    const audioLower = getAudio("mukua");
    expect(audioLower).toBe("require-path-mukua");
    const audioUpper = getAudio("CAMBA");
    expect(audioUpper).toBe("require-path-camba");
  });
  it("should return undefined if the word is not found", () => {
    const audio = getAudio("unknownword");
    expect(audio).toBeUndefined();
  });
});
