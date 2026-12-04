import { getWordRelated } from "./get-word-related";
jest.mock("@/assets/database/words.json", () => ({
  words: [
    { word: "camba", isSensitive: false },
    { word: "cambada", isSensitive: false },
    { word: "cambalhota", isSensitive: false },
    { word: "caminho", isSensitive: false },
    { word: "camarada", isSensitive: false },
    { word: "cama", isSensitive: false },
    { word: "calo", isSensitive: false },
    { word: "cabeça", isSensitive: false },
    { word: "carro", isSensitive: false },
    { word: "casa", isSensitive: false },
    { word: "cambalhotasgigantes", isSensitive: false },
    { word: "cambaofensivo", isSensitive: true },
  ],
}));
describe("DataAccess/getWordRelated", () => {
  it("should return empty if word length is less than 2", () => {
    const result = getWordRelated({ word: "a" });
    expect(result.related).toEqual([]);
    expect(result.totalRelated).toBe(0);
  });
  it("should find related words matching up to 4, 3, or 2 char prefixes", () => {
    const result = getWordRelated({ word: "camba" });
    expect(result.related.length).toBeLessThanOrEqual(8);
    expect(result.related).toContain("cambada");
    expect(result.related).toContain("cambalhota");
    expect(result.related).toContain("caminho");
    expect(result.related).toContain("camarada");
    expect(result.related).not.toContain("camba");
  });
  it("should exclude sensitive words and words longer than 17 chars", () => {
    const result = getWordRelated({ word: "camba" });
    expect(result.related).not.toContain("cambaofensivo");
    expect(result.related).not.toContain("cambalhotasgigantes");
  });
  it("should cap the returned array to a maximum of 8 words", () => {
    const result = getWordRelated({ word: "camba" });
    expect(result.related.length).toBeLessThanOrEqual(8);
    expect(result.totalRelated).toBe(result.related.length);
  });
});
