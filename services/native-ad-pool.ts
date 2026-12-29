import { AppState, type AppStateStatus } from "react-native";
import { NativeAd } from "react-native-google-mobile-ads";

import { buildAdRequestOptions, getNativeAdUnitId } from "@/constants/ads";
import { getLastKnownConnectionType } from "@/hooks/use-network-status";
import { AnalyticsService } from "@/services/analytics";
import {
  classifyAdError,
  resolveNativeSurface,
  type AdConnectionType,
} from "@/utils/ad-error-classifier";

/** Maximum number of ready NativeAd instances kept warm in memory. */
export const NATIVE_AD_POOL_MAX_SIZE = 3;

/** Native ad time-to-live (50 minutes; AdMob expires creatives after 60). */
export const NATIVE_AD_TTL_MS = 50 * 60 * 1000;

/** Cooldown (ms) after a load error before allowing automatic background refill. */
const REFILL_FAILURE_COOLDOWN_MS = 30_000;

/** Options passed when acquiring or warming up native ads from the pool. */
export interface NativeAdPoolRequestOptions {
  /** Whether personalized ads are allowed by UMP consent and user preference. */
  personalizedAdsAllowed: boolean;
  /** Optional dictionary headword for contextual `contentUrl` and `keywords`. */
  word?: string;
  /** Optional category or grammatical class for contextual `keywords`. */
  category?: string;
  /** Optional logical screen or surface identifier for ad telemetry. */
  surface?: string;
  /** Optional canonical connection type override for ad telemetry. */
  connectionType?: AdConnectionType;
}

interface PooledNativeAd {
  ad: NativeAd;
  loadedAt: number;
  personalizedAdsAllowed: boolean;
}

interface PendingWaiter {
  resolve: (ad: NativeAd | null) => void;
  personalizedAdsAllowed: boolean;
}

/**
 * Persistent in-memory pool of preloaded {@link NativeAd} instances.
 *
 * Prevents wasted AdMob/Meta requests when `FlashList` recycles rows or when
 * the user types in search, while respecting a 50 minute TTL, deduplicating
 * concurrent in-flight requests, and pausing refills while backgrounded.
 */
export class NativeAdPool {
  private readonly maxSize: number;
  private readonly ttlMs: number;
  private ready: PooledNativeAd[] = [];
  private inFlight = new Map<string, Promise<NativeAd | null>>();
  private waiters: PendingWaiter[] = [];
  private lastPersonalization: boolean | null = null;
  private lastFailureAt = 0;
  private appState: AppStateStatus =
    (AppState.currentState as AppStateStatus | undefined) ?? "active";
  private appStateSubscription: { remove: () => void } | null = null;
  private requestCounter = 0;

  constructor(
    maxSize: number = NATIVE_AD_POOL_MAX_SIZE,
    ttlMs: number = NATIVE_AD_TTL_MS
  ) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
    this.attachAppStateListener();
  }

  private attachAppStateListener(): void {
    try {
      this.appStateSubscription = AppState.addEventListener(
        "change",
        this.handleAppStateChange
      );
    } catch {
      this.appStateSubscription = null;
    }
  }

  private handleAppStateChange = (nextState: AppStateStatus): void => {
    this.appState = nextState;
    if (nextState === "active") {
      this.pruneExpired();
    }
  };

  /**
   * Returns `true` when the app is in the foreground and allowed to fetch ads.
   *
   * @returns Whether background pause is inactive.
   */
  public isForeground(): boolean {
    return this.appState === "active";
  }

  /**
   * Removes and destroys any cached native ads whose TTL has elapsed.
   *
   * @param now Current timestamp in milliseconds.
   */
  public pruneExpired(now: number = Date.now()): void {
    const kept: PooledNativeAd[] = [];
    for (const entry of this.ready) {
      if (now - entry.loadedAt >= this.ttlMs) {
        this.safeDestroy(entry.ad);
      } else {
        kept.push(entry);
      }
    }
    this.ready = kept;
  }

  private safeDestroy(ad: NativeAd): void {
    try {
      ad.destroy();
    } catch {
      /** Destroying an already-destroyed native ad must never throw. */
    }
  }

  private syncPersonalization(personalizedAdsAllowed: boolean): void {
    if (
      this.lastPersonalization !== null &&
      this.lastPersonalization !== personalizedAdsAllowed
    ) {
      this.clearReady();
    } else if (this.ready.length > 0) {
      const kept: PooledNativeAd[] = [];
      for (const entry of this.ready) {
        if (entry.personalizedAdsAllowed !== personalizedAdsAllowed) {
          this.safeDestroy(entry.ad);
        } else {
          kept.push(entry);
        }
      }
      this.ready = kept;
    }
    this.lastPersonalization = personalizedAdsAllowed;
  }

  private clearReady(): void {
    const items = this.ready;
    this.ready = [];
    for (const entry of items) {
      this.safeDestroy(entry.ad);
    }
  }

  /**
   * Acquires a ready {@link NativeAd} from the pool, or awaits a deduplicated
   * network request if the pool is currently empty.
   *
   * @param options Consent and contextual targeting options.
   * @returns A ready `NativeAd`, or `null` if unavailable/failed/backgrounded.
   */
  public async acquire(
    options: NativeAdPoolRequestOptions
  ): Promise<NativeAd | null> {
    this.syncPersonalization(options.personalizedAdsAllowed);
    this.pruneExpired();

    const cached = this.ready.shift();
    if (cached) {
      const surface = resolveNativeSurface(options.surface ?? "word_list");
      const connectionType =
        options.connectionType ?? getLastKnownConnectionType();
      AnalyticsService.logAdLoaded({
        format: "native",
        surface,
        latencyMs: 0,
        loadOrigin: "pool",
        connectionType,
      });
      this.scheduleRefill(options);
      return cached.ad;
    }

    if (!this.isForeground()) {
      AnalyticsService.logAdGateBlocked({
        format: "native",
        surface: resolveNativeSurface(options.surface ?? "word_list"),
        gateReason: "background",
        connectionType: options.connectionType ?? getLastKnownConnectionType(),
        personalized: options.personalizedAdsAllowed,
      });
      return null;
    }

    /** Deduplicate: if a request is already in flight, wait for it instead of firing another. */
    if (this.inFlight.size > 0) {
      return new Promise<NativeAd | null>((resolve) => {
        this.waiters.push({
          resolve,
          personalizedAdsAllowed: options.personalizedAdsAllowed,
        });
      });
    }

    return this.loadOne(options, true);
  }

  /**
   * Returns a previously acquired {@link NativeAd} back to the pool if it is
   * still fresh and within capacity; otherwise destroys it cleanly.
   *
   * @param ad NativeAd instance released by an unmounting card.
   * @param personalizedAdsAllowed Personalization flag used when the ad was acquired.
   * @param loadedAt Optional original load timestamp for TTL enforcement.
   */
  public release(
    ad: NativeAd,
    personalizedAdsAllowed: boolean,
    loadedAt: number = Date.now()
  ): void {
    this.pruneExpired();

    const isFresh = Date.now() - loadedAt < this.ttlMs;
    const matchesPersonalization =
      this.lastPersonalization === null ||
      this.lastPersonalization === personalizedAdsAllowed;

    if (!isFresh || !matchesPersonalization) {
      this.safeDestroy(ad);
      return;
    }

    const waiter = this.takeMatchingWaiter(personalizedAdsAllowed);
    if (waiter) {
      waiter.resolve(ad);
      return;
    }

    if (this.ready.length < this.maxSize) {
      this.ready.push({ ad, loadedAt, personalizedAdsAllowed });
      return;
    }

    this.safeDestroy(ad);
  }

  /**
   * Preloads native ads in the background up to `targetCount` (capped by pool
   * max size) when in the foreground.
   *
   * @param options Consent and contextual targeting options.
   * @param targetCount Desired number of ready instances.
   */
  public warmUp(
    options: NativeAdPoolRequestOptions,
    targetCount: number = this.maxSize
  ): void {
    if (!this.isForeground()) return;

    this.syncPersonalization(options.personalizedAdsAllowed);
    this.pruneExpired();

    const cappedTarget = Math.min(targetCount, this.maxSize);
    const totalPendingOrReady = this.ready.length + this.inFlight.size;
    const needed = cappedTarget - totalPendingOrReady;
    if (needed <= 0) return;

    if (Date.now() - this.lastFailureAt < REFILL_FAILURE_COOLDOWN_MS) {
      return;
    }

    for (let i = 0; i < needed; i++) {
      void this.loadOne(options, false);
    }
  }

  /**
   * Destroys all cached ads and resolves any pending waiters with `null`.
   */
  public clear(): void {
    this.clearReady();
    const pending = this.waiters;
    this.waiters = [];
    for (const waiter of pending) {
      waiter.resolve(null);
    }
    this.inFlight.clear();
    this.lastFailureAt = 0;
  }

  /**
   * Detaches the `AppState` listener and clears cached ads.
   */
  public dispose(): void {
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
    this.clear();
  }

  /**
   * Returns current pool diagnostics for tests and observability.
   *
   * @returns Counts of ready, in-flight, and waiting consumers.
   */
  public getStats(): { ready: number; inFlight: number; waiters: number } {
    this.pruneExpired();
    return {
      ready: this.ready.length,
      inFlight: this.inFlight.size,
      waiters: this.waiters.length,
    };
  }

  private scheduleRefill(options: NativeAdPoolRequestOptions): void {
    if (!this.isForeground()) return;
    if (Date.now() - this.lastFailureAt < REFILL_FAILURE_COOLDOWN_MS) return;
    if (this.ready.length + this.inFlight.size >= this.maxSize) return;

    void this.loadOne(options, false);
  }

  private takeMatchingWaiter(
    personalizedAdsAllowed: boolean
  ): PendingWaiter | null {
    const index = this.waiters.findIndex(
      (w) => w.personalizedAdsAllowed === personalizedAdsAllowed
    );
    if (index === -1) return null;
    const [waiter] = this.waiters.splice(index, 1);
    return waiter ?? null;
  }

  private loadOne(
    options: NativeAdPoolRequestOptions,
    deliverToCaller: boolean
  ): Promise<NativeAd | null> {
    const unitId = getNativeAdUnitId(0);
    if (!unitId) return Promise.resolve(null);

    const requestKey = `native-${++this.requestCounter}`;
    const surface = resolveNativeSurface(options.surface ?? "word_list");
    const connectionType =
      options.connectionType ?? getLastKnownConnectionType();
    const startedAt = Date.now();
    const requestOptions = buildAdRequestOptions({
      personalizedAdsAllowed: options.personalizedAdsAllowed,
      word: options.word,
      category: options.category,
    });

    AnalyticsService.logAdRequest({
      format: "native",
      surface,
      connectionType,
      personalized: options.personalizedAdsAllowed,
    });

    let rawRequest: Promise<NativeAd> | undefined;
    try {
      rawRequest = NativeAd.createForAdRequest(unitId, requestOptions);
    } catch (error: unknown) {
      this.lastFailureAt = Date.now();
      const classified = classifyAdError(error);
      AnalyticsService.logAdLoadFailed({
        format: "native",
        surface,
        failureReason: classified.reason,
        errorCode: classified.errorCode,
        latencyMs: Date.now() - startedAt,
        connectionType,
        personalized: options.personalizedAdsAllowed,
      });
      return Promise.resolve(null);
    }

    const requestPromise = Promise.resolve(rawRequest);

    const promise = requestPromise
      .then((ad) => {
        if (!ad) {
          this.lastFailureAt = Date.now();
          AnalyticsService.logAdLoadFailed({
            format: "native",
            surface,
            failureReason: "no_fill",
            errorCode: "no_fill",
            latencyMs: Date.now() - startedAt,
            connectionType,
            personalized: options.personalizedAdsAllowed,
          });
          return null;
        }
        const loadedAt = Date.now();
        this.lastFailureAt = 0;

        AnalyticsService.logAdLoaded({
          format: "native",
          surface,
          latencyMs: loadedAt - startedAt,
          loadOrigin: "fresh",
          connectionType,
        });

        const personalizationChanged =
          this.lastPersonalization !== null &&
          this.lastPersonalization !== options.personalizedAdsAllowed;

        if (personalizationChanged) {
          this.safeDestroy(ad);
          return null;
        }

        if (deliverToCaller) {
          this.scheduleRefill(options);
          return ad;
        }

        const waiter = this.takeMatchingWaiter(options.personalizedAdsAllowed);
        if (waiter) {
          waiter.resolve(ad);
          return ad;
        }

        if (this.ready.length < this.maxSize) {
          this.ready.push({
            ad,
            loadedAt,
            personalizedAdsAllowed: options.personalizedAdsAllowed,
          });
        } else {
          this.safeDestroy(ad);
        }

        return ad;
      })
      .catch((error: unknown) => {
        this.lastFailureAt = Date.now();
        const classified = classifyAdError(error);
        AnalyticsService.logAdLoadFailed({
          format: "native",
          surface,
          failureReason: classified.reason,
          errorCode: classified.errorCode,
          latencyMs: Date.now() - startedAt,
          connectionType,
          personalized: options.personalizedAdsAllowed,
        });
        return null;
      })
      .finally(() => {
        this.inFlight.delete(requestKey);

        if (this.inFlight.size === 0 && this.waiters.length > 0) {
          const remaining = this.waiters;
          this.waiters = [];
          for (const waiter of remaining) {
            const next = this.ready.shift();
            waiter.resolve(next ? next.ad : null);
          }
        }
      });

    this.inFlight.set(requestKey, promise);
    return promise;
  }
}

/** Shared singleton native ad pool used across feed and word detail cards. */
export const nativeAdPool = new NativeAdPool();
