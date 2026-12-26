import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AdsConsent } from "react-native-google-mobile-ads";

import {
  DENIED_CONSENT,
  refreshConsentResolution,
  type ConsentResolution,
} from "@/helpers/consent";
import { AnalyticsService } from "@/services/analytics";

/**
 * Ads state shared by the whole app.
 *
 * The consent answer is stored here (not in the ads provider) because the
 * privacy options entry point and the analytics gate need it too, and because
 * there must be exactly one place that knows whether ads may be requested.
 */
export interface MonetizationContextType {
  /** Whether the Google Mobile Ads SDK finished initialising. */
  isAdSdkReady: boolean;
  /** Records the SDK initialisation outcome. */
  setIsAdSdkReady: (ready: boolean) => void;
  /** The consent resolution for this process; denied until the flow runs. */
  consent: ConsentResolution;
  /** Stores the resolution produced by the startup consent flow. */
  setConsent: (resolution: ConsentResolution) => void;
  /** Whether the app must let the user review or withdraw consent. */
  isPrivacyOptionsRequired: boolean;
  /** Reopens Google's privacy options form. */
  openPrivacyOptions: () => Promise<void>;
}

/**
 * Context object read by {@link useMonetization}; `undefined` until a provider
 * mounts.
 */
export const MonetizationContext = createContext<MonetizationContextType | undefined>(
  undefined
);

/**
 * Provides the ads readiness and consent state.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
export const MonetizationProvider = ({ children }: { children: ReactNode }) => {
  const [isAdSdkReady, setIsAdSdkReadyState] = useState(false);
  const [consent, setConsent] = useState<ConsentResolution>(DENIED_CONSENT);

  const setIsAdSdkReady = useCallback((ready: boolean) => {
    setIsAdSdkReadyState(ready);
  }, []);

  /**
   * Reopens the UMP privacy options form so the user can change or withdraw
   * the choices given at first launch.
   */
  const openPrivacyOptions = useCallback(async (): Promise<void> => {
    AnalyticsService.logEvent("privacy_options_opened", {});

    try {
      await AdsConsent.showPrivacyOptionsForm();
      const updated = await refreshConsentResolution();
      setConsent(updated);
    } catch (error) {
      if (__DEV__) {
        console.warn("[MonetizationContext] privacy options form failed:", error);
      }
    }
  }, []);

  const contextValue = useMemo(
    () => ({
      isAdSdkReady,
      setIsAdSdkReady,
      consent,
      setConsent,
      isPrivacyOptionsRequired: consent.privacyOptionsRequired,
      openPrivacyOptions,
    }),
    [isAdSdkReady, setIsAdSdkReady, consent, openPrivacyOptions]
  );

  return (
    <MonetizationContext.Provider value={contextValue}>
      {children}
    </MonetizationContext.Provider>
  );
};

/**
 * Reads the monetization context.
 *
 * @returns The ads readiness and consent state.
 * @throws When used outside of {@link MonetizationProvider}.
 */
export const useMonetization = (): MonetizationContextType => {
  const context = useContext(MonetizationContext);
  if (!context) {
    throw new Error(
      "useMonetization must be used within a MonetizationProvider."
    );
  }
  return context;
};
