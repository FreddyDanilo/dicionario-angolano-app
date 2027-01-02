import { useEffect, useRef } from "react";

import { AnalyticsService } from "@/services/analytics";
import { checkOtaUpdateInBackground } from "@/services/app-update";
import {
  checkConsent,
  initializeAdsSdk,
  type ConsentResolution,
} from "@/helpers/consent";
import {
  initializeLocalServices,
  initializeNotifications,
  logAppOpenEvent,
} from "@/services/app-initialization";
import { legalConsentGateSettled } from "@/services/legal-consent";
import { syncRemoteAdsConfig } from "@/services/remote-config-sync";
import { afterDelay, afterInteractions } from "@/utils/event-loop";
import { useLanguage } from "@/context/language-context";

/**
 * Startup and lifecycle initialisation.
 *
 * Order matters and is enforced here:
 * 1. local services (cache, streak, splash) start immediately - none of
 *    them collects personal data;
 * 2. the legal gate finishes first: the UMP/ATT prompts are native dialogs and
 *    cannot share the screen with the React Native consent modal;
 * 3. the UMP/ATT consent flow runs once and answers for the whole process
 *    without a short timeout racing the user-paced form;
 * 4. analytics only logs when consent was actually granted;
 * 5. the ads SDK initialises once the JS thread is idle and only when consent
 *    allows ad requests, publishing `isAdSdkReady` only after init resolves.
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
  const localeRef = useRef(locale);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    if (!loaded && !error) return;

    let mounted = true;

    const prepare = async () => {
      const localServices = initializeLocalServices({ skipNotifications: true });

      await legalConsentGateSettled();
      if (!mounted) return;

      const resolution = await checkConsent();
      if (!mounted) return;

      setConsent(resolution);

      if (resolution.analyticsAllowed) {
        AnalyticsService.setUserProperties({
          locale: localeRef.current,
          app_language: localeRef.current,
        });
      }

      if (resolution.canRequestAds) {
        void afterInteractions().then(async () => {
          if (!mounted) return;
          void syncRemoteAdsConfig();
          const ready = await initializeAdsSdk();
          if (!mounted) return;
          setIsAdSdkReady(ready);
          void initializeNotifications();
        });
      } else {
        setIsAdSdkReady(false);
        void initializeNotifications();
      }

      if (!__DEV__) {
        void afterInteractions()
          .then(() => afterDelay(5000))
          .then(async () => {
            if (!mounted) return;
            await checkOtaUpdateInBackground();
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
  }, [loaded, error, setIsAdSdkReady, setConsent]);
};
