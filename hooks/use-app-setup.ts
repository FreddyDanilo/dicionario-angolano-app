import { useEffect } from "react";

import { AnalyticsService } from "@/services/analytics";
import {
  DENIED_CONSENT,
  checkConsent,
  initializeAdsSdk,
  type ConsentResolution,
} from "@/helpers/consent";
import {
  initializeLocalServices,
  logAppOpenEvent,
} from "@/services/app-initialization";
import { legalConsentGateSettled } from "@/services/legal-consent";
import { afterDelay, afterInteractions } from "@/utils/event-loop";
import { useLanguage } from "@/context/language-context";

/**
 * Guard for the consent flow (ms). A network stall must not hang the startup.
 */
const CONSENT_TIMEOUT_MS = 2500;

/**
 * Startup and lifecycle initialisation.
 *
 * Order matters and is enforced here:
 * 1. local services (cache, streak, notifications) start immediately - none of
 *    them collects personal data;
 * 2. the legal gate finishes first: the UMP/ATT prompts are native dialogs and
 *    cannot share the screen with the React Native consent modal;
 * 3. the UMP/ATT consent flow runs once and answers for the whole process;
 * 4. analytics only logs when consent was actually granted;
 * 5. the ads SDK initialises once the JS thread is idle and only when consent
 *    allows ad requests.
 *
 * @param loaded Whether the fonts finished loading.
 * @param error Font loading error, if any.
 * @param setIsAdSdkReady Records that ads may start loading.
 * @param setConsent Stores the consent resolution for the rest of the app.
 */
export const useAppSetup = (
  loaded: boolean,
  error: unknown,
  setIsAdSdkReady: (ready: boolean) => void,
  setConsent: (resolution: ConsentResolution) => void
) => {
  const { locale } = useLanguage();

  useEffect(() => {
    if (!loaded && !error) return;

    let mounted = true;

    const prepare = async () => {
      const localServices = initializeLocalServices();

      await legalConsentGateSettled();
      if (!mounted) return;

      const resolution = await Promise.race([
        checkConsent(),
        new Promise<ConsentResolution>((resolve) =>
          setTimeout(() => resolve(DENIED_CONSENT), CONSENT_TIMEOUT_MS)
        ),
      ]);

      if (!mounted) return;

      setConsent(resolution);
      setIsAdSdkReady(true);

      if (resolution.analyticsAllowed) {
        AnalyticsService.setUserProperties({ locale });
      }

      void afterInteractions().then(() => {
        if (!mounted || !resolution.canRequestAds) return;
        void initializeAdsSdk();
      });

      if (!__DEV__) {
        void afterInteractions()
          .then(() => afterDelay(5000))
          .then(async () => {
            if (!mounted) return;
            const Updates = await import("expo-updates");
            if (!Updates.isEnabled) return;
            const update = await Updates.checkForUpdateAsync();
            if (mounted && update.isAvailable) {
              await Updates.fetchUpdateAsync();
            }
          })
          .catch(() => {
            /** Network/OTA errors are non-fatal; next session will retry. */
          });
      }

      if (resolution.analyticsAllowed) {
        await logAppOpenEvent();
      }

      await localServices;
    };

    void prepare();

    return () => {
      mounted = false;
    };
  }, [loaded, error, setIsAdSdkReady, setConsent, locale]);
};
