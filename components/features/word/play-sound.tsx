import { useAudioPlayer } from "expo-audio";
import { Volume2 } from "lucide-react-native";
import { getAudio } from "@/data-access/get-audio";
import { AnalyticsService } from "@/services/analytics";
import { SpringPressable } from "@/components/ui/spring-pressable";
interface Props {
  word: string;
}
/**
 * Round play button that pronounces the word from the bundled audio files.
 *
 * Renders nothing when no audio is available for the word.
 *
 * @param word - Word whose audio should play.
 */
export function PlaySound({ word }: Props) {
  const hasAudio = getAudio(word);
  const player = useAudioPlayer(hasAudio);
  if (!hasAudio) return null;
  const handlePlaySoundClick = async () => {
    try {
      await player.seekTo(0);
      player.play();
      AnalyticsService.logEvent("audio_played", { word });
    } catch {
      /** Ignore audio playback failures on unsupported/interrupted sessions. */
    }
  };
  return (
    <SpringPressable
      scaleTo={0.94}
      onPress={() => {
        void handlePlaySoundClick();
      }}
      style={{
        height: 32,
        width: 32,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 32,
        borderWidth: 1,
        borderColor: "#dddddd",
      }}
    >
      <Volume2 size={20} color="black" />
    </SpringPressable>
  );
}
