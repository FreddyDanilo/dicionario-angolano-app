import type {
  AdConnectionType,
  AdFailureReason,
  AdFloorTier,
  AdGateReason,
  AdTelemetryFormat,
} from "@/utils/ad-error-classifier";

/**
 * Typed catalog of every analytics event the app sends.
 *
 * Keeping the names and their parameters in one place means a typo is a compile
 * error instead of a new event that silently never matches anything in GA4.
 * Names follow the GA4 convention (snake_case, 40 characters at most).
 */
export interface AnalyticsEventMap {
  /** App finished its startup sequence. Sent only after consent. */
  app_open: Record<string, never>;

  /**
   * One entry per route change.
   *
   * Emitted by the SDK's `logScreenView`, not through {@link AnalyticsService.logEvent},
   * but typed here so the catalog stays the single source of truth.
   */
  screen_view: {
    /** Logical screen name (`home`, `word`, `favorites`, ...). */
    screen_name: string;
    /** Route path used to derive the logical name. */
    screen_class: string;
  };

  /** A dictionary entry was opened for the first time in this mount. */
  word_viewed: {
    word: string;
    /** Where the navigation started. */
    source: WordViewSource;
    has_audio: boolean;
    has_examples: boolean;
    is_sensitive: boolean;
  };

  /** The user searched the dictionary (debounced, one per settled query). */
  search: {
    search_term: string;
  };

  /** A word was added to favourites. */
  add_to_favorites: {
    word: string;
  };

  /** A word was removed from favourites. */
  remove_from_favorites: {
    word: string;
  };

  /** The native share sheet completed for a word. */
  share: {
    content_type: "word";
    item_id: string;
  };

  /** The pronunciation clip played. */
  audio_played: {
    word: string;
  };

  /** The app was opened from a notification. */
  notification_opened: {
    notification_type?: string;
    word?: string;
  };

  /** Notification preferences were saved. */
  notifications_updated: {
    morning_enabled: boolean;
    afternoon_enabled: boolean;
    weekend_enabled: boolean;
    streak_enabled: boolean;
  };

  /** An interstitial was presented. */
  interstitial_shown: {
    ad_unit: string;
  };

  /** A load failed for good (error or no-fill). */
  interstitial_failed: {
    reason: string;
    retry_count: number;
  };

  /** Impression-level revenue reported by AdMob without clashing with GA4's reserved `ad_impression`. */
  paid_ad_impression: {
    value_micros: number;
    currency: string;
    ad_format: AdTelemetryFormat;
    ad_surface: string;
    ad_source: string;
    floor_tier: AdFloorTier;
    ad_personalized: string;
    ad_unit_id?: string;
    ad_platform: string;
  };

  /** An ad request or display was blocked by a pre-request gate (throttled 15s/key). */
  ad_gate_blocked: {
    ad_format: AdTelemetryFormat;
    ad_surface: string;
    gate_reason: AdGateReason;
    connection_type: AdConnectionType;
    ad_personalized: string;
  };

  /** An ad load request was dispatched to the Google Mobile Ads SDK. */
  ad_request: {
    ad_format: AdTelemetryFormat;
    ad_surface: string;
    connection_type: AdConnectionType;
    ad_personalized: string;
  };

  /** An ad creative finished loading successfully. */
  ad_loaded: {
    ad_format: AdTelemetryFormat;
    ad_surface: string;
    latency_ms: number;
    load_origin: "fresh" | "pool";
    connection_type: AdConnectionType;
  };

  /** An ad load attempt failed (no-fill, network error, timeout, etc.). */
  ad_load_failed: {
    ad_format: AdTelemetryFormat;
    ad_surface: string;
    failure_reason: AdFailureReason;
    error_code: string;
    latency_ms: number;
    connection_type: AdConnectionType;
    ad_personalized: string;
  };

  /** An ad creative was displayed to the user. */
  ad_shown: {
    ad_format: AdTelemetryFormat;
    ad_surface: string;
    was_fallback: string;
    ad_age_ms: number;
  };

  /** An ad creative threw or failed while attempting to show. */
  ad_show_failed: {
    ad_format: AdTelemetryFormat;
    ad_surface: string;
    failure_reason: AdFailureReason;
  };

  /** Tier 2 Rewarded Interstitial fallback ad was successfully shown. */
  ad_rewarded_fallback_shown: {
    ad_surface?: string;
  };

  /** Tier 2 Rewarded Interstitial fallback failed after Tier 1 Rewarded failed. */
  ad_rewarded_fallback_failed: {
    reason: string;
    ad_surface?: string;
  };

  /** The user earned a rewarded 1-hour ad-free session. */
  ad_free_session_granted: {
    duration_minutes: number;
  };

  /** The user answered a vocabulary quiz question. */
  quiz_answer: {
    word: string;
    correct: boolean;
  };

  /** The user watched a rewarded ad to eliminate 2 wrong quiz options. */
  quiz_hint_used: {
    word: string;
  };

  /** The user completed a vocabulary quiz round. */
  quiz_round_completed: {
    score: number;
    total: number;
  };

  /** The user started a new vocabulary quiz round. */
  quiz_round_started: Record<string, never>;

  /** An interstitial preload was requested on demand during active browsing. */
  interstitial_prepared: {
    trigger: string;
  };

  /** An interstitial opportunity was skipped because of the cooldown window. */
  interstitial_skipped_cooldown: {
    remaining_ms: number;
  };

  /** An interstitial opportunity was skipped because the session cap was reached. */
  interstitial_skipped_session_cap: {
    shown_count: number;
    cap: number;
  };

  /** The iOS ATT pre-prompt modal was shown before the system ATT dialog. */
  att_preprompt_shown: Record<string, never>;

  /** The user continued from the iOS ATT pre-prompt modal to the system dialog. */
  att_preprompt_continued: Record<string, never>;

  /** An adaptive banner ad loaded successfully. */
  ad_banner_loaded: {
    screen: string;
  };

  /** An adaptive banner ad failed to load. */
  ad_banner_failed: {
    screen: string;
    code?: string | number;
  };

  /** A native ad card loaded successfully. */
  ad_native_loaded: {
    screen: string;
  };

  /** A native ad card failed to load. */
  ad_native_failed: {
    screen: string;
    code?: string | number;
  };

  /** A native ad card was clicked by the user. */
  ad_native_clicked: {
    screen: string;
    slot_id?: string;
  };

  /** A dictionary search returned zero results. */
  search_no_results: {
    search_term: string;
  };

  /** Android Google Play Flexible In-App Update lifecycle events. */
  in_app_update_available: Record<string, never>;
  in_app_update_started: Record<string, never>;
  in_app_update_downloaded: Record<string, never>;
  in_app_update_completed: Record<string, never>;
  in_app_update_failed: Record<string, never>;

  /** The interface language changed. */
  language_changed: {
    locale: "pt" | "en";
  };

  /** The in-app review sheet was requested. */
  store_review_requested: {
    trigger: "word_views";
  };

  /** The UMP privacy options form was opened. */
  privacy_options_opened: Record<string, never>;

  /** The blocking legal gate was accepted. */
  legal_consent_accepted: {
    is_update: boolean;
    terms_date: string;
    privacy_date: string;
  };

  /** A caught error from a critical flow, reported as a non-fatal exception. */
  app_exception: {
    description: string;
    fatal: boolean;
    context: string;
  };

  /** A newer store version was detected. */
  version_update_available: {
    current_version: string;
    latest_version: string;
  };

  /** System notification permission dialog result. */
  notification_permission_result: {
    status: "granted" | "denied" | "provisional";
    source: string;
  };

  /** A local notification was scheduled with the OS. */
  notification_scheduled: {
    notification_type: string;
    scheduled_hour: number;
    identifier?: string;
  };

  /** An immediate local notification was displayed. */
  notification_shown: {
    notification_type: string;
    source: string;
    is_error: number;
  };

  /** A user tapped on a notification (cold start or foreground/background). */
  notification_clicked: {
    notification_type: string;
    delivery_kind: "scheduled" | "immediate";
    launch_state: "cold_start" | "foreground_or_background";
    action_taken: string;
    scheduled_hour?: number;
    word?: string;
  };

  /** A user toggled a notification preference switch. */
  notification_preference_changed: {
    notification_type: string;
    enabled: number;
  };
}

/** Every event name the app is allowed to send. */
export type AnalyticsEventName = keyof AnalyticsEventMap;

/** Where a word navigation started. */
export type WordViewSource =
  | "search"
  | "list"
  | "favorites"
  | "history"
  | "random"
  | "related"
  | "rhyme"
  | "synonym"
  | "notification"
  | "direct";
