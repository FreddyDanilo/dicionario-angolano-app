import { words } from "@/assets/database/words.json";
import {
  buildAngolanSearchIndex,
  searchAngolanDictionary,
  stripAccents,
  toAngolanPhoneticKey,
} from "./pt-ao-search";

const index = buildAngolanSearchIndex(words);

describe("PT-AO Search Engine (angolino-app)", () => {
  it("normalizes accents cleanly", () => {
    expect(stripAccents("Kissângua")).toBe("kissangua");
    expect(stripAccents("Dendém")).toBe("dendem");
    expect(stripAccents("Bombó")).toBe("bombo");
  });

  it("unifies Angolan orthographic variants via phonetic key", () => {
    expect(toAngolanPhoneticKey("ginguba")).toBe(toAngolanPhoneticKey("jinguba"));
    expect(toAngolanPhoneticKey("gindungo")).toBe(toAngolanPhoneticKey("jindungo"));
    expect(toAngolanPhoneticKey("quizaca")).toBe(toAngolanPhoneticKey("Kizaka"));
    expect(toAngolanPhoneticKey("cazucuta")).toBe(toAngolanPhoneticKey("Kazukuta"));
    expect(toAngolanPhoneticKey("quissangua")).toBe(toAngolanPhoneticKey("Kissângua"));
    expect(toAngolanPhoneticKey("txiii")).toBe(toAngolanPhoneticKey("Txi"));
    expect(toAngolanPhoneticKey("bweee")).toBe(toAngolanPhoneticKey("bwé"));
  });

  const expectedWordMatches: [string, string][] = [
    ["ginguba", "jinguba"],
    ["gindungo", "jindungo"],
    ["kissangua", "Kissângua"],
    ["quissangua", "Kissângua"],
    ["quizaca", "Kizaka"],
    ["cazucuta", "Kazukuta"],
    ["dendem", "Dendém"],
    ["bombo", "Bombó"],
    ["kambas", "kamba"],
    ["kotas", "kota"],
    ["bazei", "Bazar"],
    ["kuiando", "Kuiar"],
    ["bandeira", "Dar bandeira"],
    ["tamo junto", "Tamos juntos"],
    ["kandogueiro", "kandongueiro"],
    ["txii", "Txi"],
    ["bwee", "bwé"],
  ];

  it.each(expectedWordMatches)(
    'finds "%s" -> "%s"',
    (query, expectedWord) => {
      const res = searchAngolanDictionary(index, query);
      const hitWords = res.words.map((w) => w.word.toLowerCase());
      expect(hitWords).toContain(expectedWord.toLowerCase());
    },
  );

  it("finds words by searching terms inside Portuguese meanings", () => {
    const resAmendoim = searchAngolanDictionary(index, "amendoim");
    const hitAmendoim = [...resAmendoim.synonyms, ...resAmendoim.means].map((m) =>
      m.item.word.toLowerCase(),
    );
    expect(hitAmendoim).toContain("paracuca");

    const resCasamento = searchAngolanDictionary(index, "casamento");
    const hitCasamento = resCasamento.means.map((m) => m.item.word.toLowerCase());
    expect(hitCasamento).toContain("alambamento");
  });
});
