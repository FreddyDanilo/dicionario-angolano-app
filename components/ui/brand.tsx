import {
  View,
  Text,
  TouchableWithoutFeedback,
} from "react-native";
import { Image } from "expo-image";
import { useLanguage } from "@/context/language-context";
const source = require("../../assets/images/logo.png");
interface Props {
  /** Replaces the localized brand subtitle; the logo is hidden when set. */
  title?: string;
}

/**
 * Brand lockup with the app logo and a localized subtitle.
 *
 * Used as the home header's left slot; passing a `title` replaces the subtitle
 * and hides the logo.
 *
 * @param props Component props.
 * @param props.title Optional label shown instead of the localized brand name.
 * @returns The rendered logo and title row.
 */
export function Brand({ title }: Props) {
  const { t } = useLanguage();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 8,
        alignItems: "center",
        paddingLeft: 4,
        paddingRight: 8,
      }}
    >
      {!title && (
        <TouchableWithoutFeedback>
          <Image
            source={source}
            style={{
              borderRadius: 8,
              width: 32,
              height: 32,
            }}
          />
        </TouchableWithoutFeedback>
      )}
      <Text
        style={{
          fontSize: 18,
          fontFamily: "SpaceGrotesk_700Bold",
          textAlign: "center",
        }}
      >
        {title || t.brandSubtitle}
      </Text>
    </View>
  );
}
