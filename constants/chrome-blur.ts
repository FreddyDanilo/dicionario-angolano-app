import type { BlurTint } from "expo-blur";

/** Valores que fazem o chrome da app parecer o mesmo em iOS e Android 12+. */
export interface ChromeBlurTokens {
  /** Intensidade de blur entregue ao `BlurView`. */
  intensity: number;
  /** Tint entregue ao `BlurView`; acompanha o tema da app. */
  tint: BlurTint;
  /** Véu translúcido pintado atrás do blur. */
  blurBackgroundColor: string;
  /** Véu pintado por cima do blur nativo Android 12+, antes do conteúdo da barra. */
  androidOverlayColor: string;
  /** Cor sólida usada em Android < 12 ou quando não há alvo activo. */
  fallbackBackgroundColor: string;
}

/**
 * Tokens do chrome blur para o tema claro da app.
 *
 * O véu Android é o que aproxima o resultado do vidro do iOS: no Android o
 * `backgroundColor` do `BlurView` fica *atrás* do snapshot desfocado, por isso
 * o clareamento tem de ser um filho pintado por cima do blur.
 */
export const CHROME_BLUR: ChromeBlurTokens = {
  intensity: 80,
  tint: "light",
  blurBackgroundColor: "rgba(255,255,255,0.68)",
  androidOverlayColor: "rgba(255,255,255,0.50)",
  fallbackBackgroundColor: "#ffffff",
};
