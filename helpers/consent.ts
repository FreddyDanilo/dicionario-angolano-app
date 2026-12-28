import {
  getAnalytics,
  setAnalyticsCollectionEnabled,
} from "@react-native-firebase/analytics";
import mobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  AdsConsentStatus,
} from "react-native-google-mobile-ads";

import { AnalyticsService } from "@/services/analytics";
import {
  ensureTrackingPermission,
  syncMetaAdvertiserTracking,
} from "@/helpers/att";
import {
  getAdsPersonalizationPreference,
  getAnalyticsPreference,
} from "@/services/privacy-preferences";

/**
 * Outcome of the one-time consent flow.
 *
 * Every startup consumer (analytics, ads, the privacy options entry point)
 * reads the same resolution, so the app never asks Google twice and never
 * requests an ad before the user has answered.
 */
export interface ConsentResolution {
  /** Whether UMP says ads may be requested at all (`canRequestAds`). */
  canRequestAds: boolean;
  /** Whether the consent answer itself allows tracking-based processing. */
  consentGranted: boolean;
  /** Whether Firebase Analytics may collect events (consent + preference). */
  analyticsAllowed: boolean;
  /** Whether ads may be personalized (consent + preference). */
  personalizedAdsAllowed: boolean;
  /** Whether the app must expose an entry point to review privacy choices. */
  privacyOptionsRequired: boolean;
}

/** Resolution used when the flow fails or times out: everything stays off. */
export const DENIED_CONSENT: ConsentResolution = {
  canRequestAds: false,
  consentGranted: false,
  analyticsAllowed: false,
  personalizedAdsAllowed: false,
  privacyOptionsRequired: false,
};

/**
 * Turns Firebase Analytics collection off.
 *
 * `firebase.json` already ships the collection disabled at build time, which
 * also covers the automatic events of the very first launch, before JavaScript
 * runs. This call keeps the JavaScript side consistent with that default.
 *
 * Never throws: a failure here must not break the app start.
 */
export async function disableAnalytics(): Promise<void> {
  AnalyticsService.setEnabled(false);

  try {
    await setAnalyticsCollectionEnabled(getAnalytics(), false);
  } catch (error) {
    if (__DEV__) console.warn("[Helper/Consent] disableAnalytics failed:", error);
  }
}

/**
 * Asks for ATT only when Google's consent form is not in the way.
 *
 * Two native prompts must never stack: when UMP still reports a required form, the user has not
 * finished it, so the ATT alert is left for the next launch instead of racing the form. A failing
 * UMP lookup is not a reason to skip ATT, and a denial never blocks ads or changes personalisation,
 * which stays driven by the UMP answer.
 */
async function requestTrackingAfterConsentForm(): Promise<void> {
  try {
    const info = await AdsConsent.getConsentInfo();
    const formPending =
      info?.isConsentFormAvailable === true && info?.status === AdsConsentStatus.REQUIRED;
    if (formPending) return;
  } catch {
    /** UMP could not answer; asking ATT is still allowed. */
  }
  const status = await ensureTrackingPermission();
  syncMetaAdvertiserTracking(status);
}

/**
 * Initialises the Google Mobile Ads SDK.
 *
 * Split out of {@link checkConsent} because of *when* it is worth doing: the
 * initialisation is a binder round trip to the Google Play services process,
 * and the startup path should not pay for it. Nothing on the first screen
 * needs the SDK, and banners are gated on the consent answer, not on the SDK.
 *
 * App Tracking Transparency is asked here, right before the SDK starts, because the SDK reads the
 * IDFA when it initialises. The request is bounded by `ATT_TIMEOUT_MS`, so a user that leaves the
 * alert open cannot delay the SDK - and the first ad - by more than that ceiling.
 *
 * Idempotent, and never throws: a failure leaves the app usable without ads.
 *
 * @returns `true` when the SDK was initialised.
 */
export async function initializeAdsSdk(): Promise<boolean> {
  try {
    await requestTrackingAfterConsentForm();
    await mobileAds().initialize();
    return true;
  } catch (error) {
    if (__DEV__) console.warn("[Helper/Consent] ads init failed:", error);
    return false;
  }
}

/**
 * The consent flow, asked once per process.
 *
 * Every prompt the startup raises has to wait for the one before it, and the
 * ads SDK initialisation depends on this answer. Memoising the promise is what
 * makes them share one answer; calling the flow twice would show Google's form
 * twice.
 */
let consentFlow: Promise<ConsentResolution> | null = null;

/**
 * Checks the user's consent for personalized ads and App Tracking Transparency
 * (ATT), using Google UMP (User Messaging Platform), and only then enables
 * Firebase Analytics.
 *
 * Analytics is enabled **only** when the user actually allowed it (`OBTAINED`)
 * or when no consent is required (`NOT_REQUIRED`). It is never enabled because
 * consent could not be determined: the flow fails closed, so a network error
 * or a dismissed form keeps both ads and analytics off.
 *
 * @returns The shared resolution for this process.
 */
export function checkConsent(): Promise<ConsentResolution> {
  if (!consentFlow) consentFlow = runConsentFlow();
  return consentFlow;
}

/**
 * Re-reads the full UMP consent resolution after the user changes their
 * choices in the privacy options form, updating analytics collection as well.
 *
 * @returns The refreshed {@link ConsentResolution} for the current process.
 */
export async function refreshConsentResolution(): Promise<ConsentResolution> {
  try {
    const info = await AdsConsent.getConsentInfo();
    const consentGranted =
      info.status === AdsConsentStatus.OBTAINED ||
      info.status === AdsConsentStatus.NOT_REQUIRED;
    const analyticsAllowed = consentGranted && getAnalyticsPreference() !== false;
    const personalizedAdsAllowed =
      consentGranted && getAdsPersonalizationPreference() !== false;

    await setAnalyticsCollectionEnabled(getAnalytics(), analyticsAllowed);
    AnalyticsService.setEnabled(analyticsAllowed);

    return {
      canRequestAds: info.canRequestAds,
      consentGranted,
      analyticsAllowed,
      personalizedAdsAllowed,
      privacyOptionsRequired:
        info.privacyOptionsRequirementStatus ===
        AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
    };
  } catch (error) {
    if (__DEV__) {
      console.warn("[Helper/Consent] refreshConsentResolution failed:", error);
    }
    AnalyticsService.setEnabled(false);
    return DENIED_CONSENT;
  }
}

/**
 * Re-reads the consent status after the user changes their choices in the UMP
 * privacy options form, and updates the analytics gate accordingly.
 *
 * @returns `true` when analytics collection was enabled.
 */
export async function refreshAnalyticsConsent(): Promise<boolean> {
  const resolution = await refreshConsentResolution();
  return resolution.analyticsAllowed;
}

/** Clears the memoised flow. Only meant for tests and debugging. */
export function resetConsentFlow(): void {
  consentFlow = null;
}

/** The flow behind {@link checkConsent}. Never rejects. */
async function runConsentFlow(): Promise<ConsentResolution> {
  try {
    const info = await AdsConsent.gatherConsent();

    const consentGranted =
      info.status === AdsConsentStatus.OBTAINED ||
      info.status === AdsConsentStatus.NOT_REQUIRED;

    const analyticsAllowed = consentGranted && getAnalyticsPreference() !== false;
    const personalizedAdsAllowed =
      consentGranted && getAdsPersonalizationPreference() !== false;

    await setAnalyticsCollectionEnabled(getAnalytics(), analyticsAllowed);
    AnalyticsService.setEnabled(analyticsAllowed);

    return {
      canRequestAds: info.canRequestAds,
      consentGranted,
      analyticsAllowed,
      personalizedAdsAllowed,
      privacyOptionsRequired:
        info.privacyOptionsRequirementStatus ===
        AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
    };
  } catch (error) {
    if (__DEV__) {
      console.warn("[Helper/Consent] consent flow failed, keeping everything off:", error);
    }
    await disableAnalytics();
    AnalyticsService.setEnabled(false);
    return DENIED_CONSENT;
  }
}
