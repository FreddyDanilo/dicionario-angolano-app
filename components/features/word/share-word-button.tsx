import { useAds } from "@/context/ads-context";
import { Share2 } from "lucide-react-native";
import { Share } from "react-native";
import { Word } from "@/types/word";
import { URL } from "@/constants/urls";
import { useLanguage } from "@/context/language-context";
import { AnalyticsService } from "@/services/analytics";
import { SpringPressable } from "@/components/ui/spring-pressable";
interface Props {
  word: Word;
}
/**
 * Share button that opens the native share sheet with a link to the word's
 * web page.
 *
 * The message is localized through `t.shareWordMessage`, and an interstitial
 * ad plays after a successful share.
 *
 * @param word — Word to share.
 */
export function ShareWordButton({ word }: Props) {
  const { playInterstitial } = useAds();
  const { t } = useLanguage();
  const means = word.meanings?.join(", ");
  const handleShareClick = async () => {
    try {
      const URLComponent = encodeURI(URL.website + "word/" + word.word);
      const url = URLComponent.replace(" ", "");
      const message = t.shareWordMessage(word.word, means, url);
      await Share.share({ message });
      AnalyticsService.logEvent("share", {
        content_type: "word",
        item_id: word.word,
      });
      playInterstitial();
    } catch (error) {
      AnalyticsService.recordError("word_share", error);
    }
  };
  return (
    <SpringPressable
      scaleTo={0.9}
      style={{
        width: 32,
        height: 32,
        alignItems: "flex-end",
        justifyContent: "center",
      }}
      onPress={() => { void handleShareClick(); }}
    >
      <Share2 size={22} color="black" />
    </SpringPressable>
  );
}
