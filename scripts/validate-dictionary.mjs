#!/usr/bin/env node
/**
 * Full-stack editorial, linguistic (PT-AO), graph, and media validator for Dicionário Angolano.
 * Runs in < 1s in CI / prebuild to guarantee zero regressions in `assets/database/words.json`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORDS_PATH = path.join(ROOT, "assets/database/words.json");
const SIBLING_APP_WORDS = path.resolve(ROOT, "../../mobile-projects/angolino-app/assets/database/words.json");
const SIBLING_WEB_WORDS = path.resolve(ROOT, "../../web-projects/angolino-web/assets/database/words.json");

const rawJson = fs.readFileSync(WORDS_PATH, "utf8");
const { words } = JSON.parse(rawJson);

const isWebRepo = fs.existsSync(path.join(ROOT, "public/words"));
const audiosDir = isWebRepo
  ? path.join(ROOT, "public/audios")
  : path.join(ROOT, "assets/audios");

const audioSet = fs.existsSync(audiosDir)
  ? new Set(fs.readdirSync(audiosDir))
  : new Set();
const thumbsPtSet = isWebRepo
  ? new Set(fs.readdirSync(path.join(ROOT, "public/words")))
  : null;
const thumbsEnSet = isWebRepo && fs.existsSync(path.join(ROOT, "public/words/en"))
  ? new Set(fs.readdirSync(path.join(ROOT, "public/words/en")))
  : null;

const BANNED_AI_OPENERS =
  /^(pessoa que|pessoa com|pessoa de|pessoa natural|pessoa responsável|pessoa encarregad|indivíduo |mulher que|mulher com|homem que|homem com|alguém que|jovem que|criança que|ato de|ato ou|o ato de|ação de|acção de|termo (usado|utilizado|popular|angolano|que|para)|expressão (usada|utilizada|popular|angolana|que|para)|palavra (usada|utilizada|que|de origem)|refere-se a|designa |substância psicoativa|estado alterado de consciência|no contexto angolano|na cultura angolana|gíria (para|usada|utilizada|angolana))/i;

const BANNED_PT_BR =
  /\b(telemóvel|telemóveis|celular|celulares|banheiro|banheiros|ônibus|onibus|maconha|pão-duro|zoeira|doidão|garoto|garota|garotos|garotas|moleque|grana|galera|balada|rolê|rolezinho|bacana|maneiro|pênis|econômica|tênis|bônus|antônimo|sinônimo|gênero|prêmio)\b/i;

const BANNED_PT_GERUND =
  /\b(está|estou|estava|estamos|estão|ficou|fica)\s+[a-záéíóúâêîôûãõç]{2,}(ando|endo|indo)\b/i;

const BANNED_EN_CLUTTER = /\((slang|informal|informal use|angolan slang)\)/i;
const VOWELS = /[aeiouáéíóúâêîôûãõàüy]/i;

const errors = [];
const byLower = new Map();

for (const w of words) {
  const lw = (w.word || "").trim().toLowerCase();
  if (byLower.has(lw)) {
    errors.push(`Duplicate word (case-insensitive): "${w.word}" and "${byLower.get(lw).word}"`);
  }
  byLower.set(lw, w);
}

for (const w of words) {
  const tag = `[${w.word}]`;

  if (/^[a-záéíóúâêîôûãõç]/.test(w.word)) {
    errors.push(`${tag} word starts with lowercase letter`);
  }

  if (JSON.stringify(w).includes("—")) {
    errors.push(`${tag} contains forbidden em-dash (—)`);
  }

  // Syllables check
  const normWord = w.word.toLowerCase().replace(/[\s\-·•'’]/g, "");
  const normSyl = (w.syllables || "").toLowerCase().replace(/[\s\-·•'’]/g, "");
  if (!w.syllables || normWord !== normSyl) {
    errors.push(`${tag} syllables "${w.syllables}" do not match word letters`);
  } else if (!/^[A-Z0-9]{2,5}$/.test(w.word) && !/\d/.test(w.word)) {
    for (const part of w.syllables.split(/\s+/)) {
      for (const s of part.split("-").filter(Boolean)) {
        if (/[a-zç]/i.test(s) && !VOWELS.test(s)) {
          errors.push(`${tag} syllable "${s}" in "${w.syllables}" has no vowel`);
        }
      }
    }
  }

  // Audio & Thumbnails (exact case-sensitive filename match via readdirSync Set)
  if (w.audio && w.audio.trim() && audioSet.size > 0 && !audioSet.has(w.audio)) {
    errors.push(`${tag} missing audio file on disk: "${w.audio}"`);
  }
  if (thumbsPtSet && !thumbsPtSet.has(`${w.word}.webp`)) {
    errors.push(`${tag} missing exact-case PT thumbnail: public/words/${w.word}.webp`);
  }
  if (thumbsEnSet && !thumbsEnSet.has(`${w.word}.webp`)) {
    errors.push(`${tag} missing exact-case EN thumbnail: public/words/en/${w.word}.webp`);
  }

  // Meanings & English meanings
  if (!Array.isArray(w.meanings) || w.meanings.length === 0) {
    errors.push(`${tag} empty meanings`);
  }
  if (!Array.isArray(w.englishMeanings) || w.englishMeanings.length !== (w.meanings?.length ?? -1)) {
    errors.push(`${tag} meanings (${w.meanings?.length}) !== englishMeanings (${w.englishMeanings?.length})`);
  }

  for (const m of w.meanings || []) {
    const mt = (m || "").trim();
    if (mt.length < 10) errors.push(`${tag} meaning too short: "${mt}"`);
    if (!/[.!?]$/.test(mt)) errors.push(`${tag} meaning missing final punctuation: "${mt}"`);
    if (BANNED_AI_OPENERS.test(mt)) errors.push(`${tag} AI opener in meaning: "${mt}"`);
    if (BANNED_PT_BR.test(mt)) errors.push(`${tag} PT-BR / telemóvel token in meaning: "${mt}"`);
    if (BANNED_PT_GERUND.test(mt)) errors.push(`${tag} PT-BR gerund in meaning: "${mt}"`);
  }

  if (Array.isArray(w.partOfSpeech) && w.partOfSpeech.length === 1 && w.partOfSpeech[0] === "Verbo") {
    const firstWord = (w.meanings?.[0] || "").trim().split(/[\s,;/]+/)[0].toLowerCase();
    if (!/[aeioô]r(-se)?$/i.test(firstWord)) {
      errors.push(`${tag} Verbo meaning[0] must start with infinitive: "${w.meanings?.[0]}"`);
    }
  }

  for (const em of w.englishMeanings || []) {
    const emt = (em || "").trim();
    if (!/[.!?]$/.test(emt)) errors.push(`${tag} englishMeaning missing punctuation: "${emt}"`);
    if (BANNED_EN_CLUTTER.test(emt)) errors.push(`${tag} remove (slang)/(informal) from englishMeaning: "${emt}"`);
  }

  // Descriptions
  const desc = (w.description || "").trim();
  const enDesc = (w.englishDescription || "").trim();
  if (desc.length < 25) errors.push(`${tag} missing or short description`);
  if (desc && !/[.!?]$/.test(desc)) errors.push(`${tag} description missing punctuation`);
  if (BANNED_PT_BR.test(desc) || BANNED_PT_GERUND.test(desc)) {
    errors.push(`${tag} PT-BR / telemóvel / gerund in description: "${desc}"`);
  }
  if (enDesc.length < 25) errors.push(`${tag} missing or short englishDescription`);
  if (enDesc && !/[.!?]$/.test(enDesc)) errors.push(`${tag} englishDescription missing punctuation`);

  // Examples
  if (!Array.isArray(w.examples) || w.examples.length === 0) {
    errors.push(`${tag} missing examples`);
  } else {
    for (const ex of w.examples) {
      if (!ex.angolan?.trim() || !ex.portuguese?.trim() || !ex.english?.trim()) {
        errors.push(`${tag} incomplete example`);
        continue;
      }
      if (BANNED_PT_BR.test(ex.portuguese) || BANNED_PT_BR.test(ex.angolan)) {
        errors.push(`${tag} PT-BR / telemóvel token in example`);
      }
      if (BANNED_PT_GERUND.test(ex.portuguese)) {
        errors.push(`${tag} PT-BR gerund in example.portuguese: "${ex.portuguese}"`);
      }
    }
  }

  // Synonyms & Antonyms Graph Integrity
  const lw = w.word.toLowerCase();
  const synSeen = new Set();
  if (!Array.isArray(w.synonyms) || w.synonyms.length === 0) {
    errors.push(`${tag} empty synonyms`);
  }
  for (const s of w.synonyms || []) {
    const sl = s.trim().toLowerCase();
    if (sl === lw) errors.push(`${tag} self-synonym "${s}"`);
    if (synSeen.has(sl)) errors.push(`${tag} duplicate synonym "${s}"`);
    synSeen.add(sl);
    const target = byLower.get(sl);
    if (target) {
      if (target.word !== s) errors.push(`${tag} synonym "${s}" must match canonical casing "${target.word}"`);
      if (!w.isSensitive && target.isSensitive) {
        errors.push(`${tag} non-sensitive word links to sensitive synonym "${target.word}"`);
      }
    }
  }

  const antSeen = new Set();
  for (const a of w.antonyms || []) {
    const al = a.trim().toLowerCase();
    if (al === lw) errors.push(`${tag} self-antonym "${a}"`);
    if (antSeen.has(al)) errors.push(`${tag} duplicate antonym "${a}"`);
    if (synSeen.has(al)) errors.push(`${tag} "${a}" appears in both synonyms and antonyms`);
    antSeen.add(al);
    const target = byLower.get(al);
    if (target) {
      if (target.word !== a) errors.push(`${tag} antonym "${a}" must match canonical casing "${target.word}"`);
      if (!w.isSensitive && target.isSensitive) {
        errors.push(`${tag} non-sensitive word links to sensitive antonym "${target.word}"`);
      }
    }
  }
}

// Cross-repo parity check when sibling repo exists locally
const siblingPath = WORDS_PATH === SIBLING_APP_WORDS ? SIBLING_WEB_WORDS : SIBLING_APP_WORDS;
if (fs.existsSync(siblingPath) && path.resolve(siblingPath) !== path.resolve(WORDS_PATH)) {
  const siblingRaw = fs.readFileSync(siblingPath, "utf8");
  if (siblingRaw !== rawJson) {
    errors.push(`Out of sync with sibling repository (${siblingPath})`);
  }
}

if (errors.length > 0) {
  console.error(`✖ Dictionary validation failed with ${errors.length} issue(s):`);
  for (const err of errors.slice(0, 50)) console.error("  -", err);
  if (errors.length > 50) console.error(`  ... and ${errors.length - 50} more`);
  process.exit(1);
}

console.log(`✔ Dictionary validated: ${words.length} entries, 100% PT-AO, 0 issues.`);
