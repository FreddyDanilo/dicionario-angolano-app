import { AUDIOS } from "@/assets/database/audios";
/**
 * Looks up the audio recording for a dictionary word.
 *
 * Pure and case-insensitive: it reads the bundled `AUDIOS` dataset without
 * mutating it.
 *
 * @param word - Word whose audio should be found.
 * @returns The audio source, or `undefined` when the word has no recording.
 */
export const getAudio = (word: string) => {
  return AUDIOS.find(
    (item) => item.word.toLocaleLowerCase() === word.toLocaleLowerCase()
  )?.audio;
};
