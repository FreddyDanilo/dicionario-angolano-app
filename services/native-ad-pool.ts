import { AppState, type AppStateStatus } from "react-native";
import { NativeAd } from "react-native-google-mobile-ads";

import { getNativeCascadeUnitIds } from "@/constants/ads";
import { getLastKnownConnectionType } from "@/hooks/use-network-status";
import { AnalyticsService } from "@/services/analytics";
import { getRemoteAdsConfig } from "@/services/remote-config-sync";
import {
  classifyAdError,
  resolveNativeSurface,
  type AdConnectionType,
  type AdFloorTier,
} from "@/utils/ad-error-classifier";
import {
  buildNativeAdRequestOptions,
  type AdTargetingLocale,
} from "@/utils/ad-targeting";

/** Maximum number of slot-indexed NativeAd entries retained in memory. */
export const NATIVE_AD_POOL_MAX_SIZE = 8;

/** Native ad time-to-live (50 minutes; AdMob expires creatives after 60). */
export const NATIVE_AD_TTL_MS = 50 * 60 * 1000;

/** Cooldown (ms) after all cascade tiers return no-fill for a surface. */
export const NATIVE_NO_FILL_COOLDOWN_MS = 45_000;

/** Fast-bypass window (ms) for High Floor after 2 consecutive surface misses. */
export const NATIVE_HIGH_FLOOR_BYPASS_MS = 30_000;

/** Consecutive High-Floor misses on a surface required to trigger fast-bypass. */
const HIGH_FLOOR_MISS_THRESHOLD = 2;

/** Options passed when acquiring a slot-indexed NativeAd from the pool. */
export interface NativeAdPoolRequestOptions {
  /** Stable slot identifier isolating creatives across list and detail cards. */
  slotId?: string;
  /** Whether personalized ads are allowed by UMP consent and user preference. */
  personalizedAdsAllowed: boolean;
  /** Active interface locale (`"pt"` or `"en"`). */
  locale?: AdTargetingLocale;
  /** Optional dictionary headword for contextual `contentUrl` and `keywords`. */
  word?: string;
  /** Optional category or grammatical class for contextual `keywords`. */
  category?: string;
  /** Optional logical screen or surface identifier for ad telemetry. */
  surface?: string;
  /** Optional canonical connection type override for ad telemetry. */
  connectionType?: AdConnectionType;
}

/** Result returned by {@link NativeAdPool.acquireSlot}. */
export interface AcquiredNativeSlot {
  /** Stable slot identifier. */
  slotId: string;
  /** Loaded NativeAd creative. */
  ad: NativeAd;
  /** Floor tier that filled this creative. */
  floorTier: AdFloorTier;
  /** Timestamp (ms) when the creative finished loading. */
  loadedAt: number;
  /** Whether this result came from an existing warm slot or a fresh request. */
  loadOrigin: "fresh" | "pool";
}

interface SlotEntry {
  slotId: string;
  ad: NativeAd;
  loadedAt: number;
  lastAccessAt: number;
  personalizedAdsAllowed: boolean;
  floorTier: AdFloorTier;
  impressedAt: number | null;
  refCount: number;
}

interface SurfaceCascadeHealth {
  consecutiveHighFloorMisses: number;
  bypassHighFloorUntil: number;
  noFillCooldownUntil: number;
}

/**
 * Slot-indexed in-memory pool of {@link NativeAd} creatives with ref-counting,
 * post-impression rotation, and a 2-tier High-Floor -> All-Prices cascade.
 *
 * - Zero speculative background fills (`scheduleRefill` eliminated).
 * - Never destroys a mounted slot (`refCount > 0`).
 * - Never recycles an already-impressed creative into another slot; rotates an
 *   impressed slot after `nativeRefreshAfterImpressionSec` (default 45s) once unmounted.
 * - Cascades High Floor (2.2s timeout + late-response cleanup) -> All Prices,
 *   with a 30s fast-bypass after 2 consecutive High-Floor misses and a 45s
 *   surface `no_fill` cooldown.
 */
export class NativeAdPool {
  private readonly maxSize: number;
  private readonly ttlMs: number;
  private slots = new Map<string, SlotEntry>();
  private inFlight = new Map<string, Promise<AcquiredNativeSlot | null>>();
  private surfaceHealth = new Map<string, SurfaceCascadeHealth>();
  private lastPersonalization: boolean | null = null;
  private appState: AppStateStatus =
    (AppState.currentState as AppStateStatus | undefined) ?? "active";
  private appStateSubscription: { remove: () => void } | null = null;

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

  private getSurfaceHealth(surface: string): SurfaceCascadeHealth {
    let health = this.surfaceHealth.get(surface);
    if (!health) {
      health = {
        consecutiveHighFloorMisses: 0,
        bypassHighFloorUntil: 0,
        noFillCooldownUntil: 0,
      };
      this.surfaceHealth.set(surface, health);
    }
    return health;
  }

  private safeDestroy(ad: NativeAd): void {
    try {
      ad.destroy();
    } catch {
      /** Destroying an already-destroyed native ad must never throw. */
    }
  }

  private getRefreshAfterImpressionMs(): number {
    return getRemoteAdsConfig().nativeRefreshAfterImpressionSec * 1000;
  }

  private isSlotExpiredOrStale(entry: SlotEntry, now: number): boolean {
    if (now - entry.loadedAt >= this.ttlMs) {
      return true;
    }
    if (
      entry.refCount <= 0 &&
      entry.impressedAt !== null &&
      now - entry.impressedAt >= this.getRefreshAfterImpressionMs()
    ) {
      return true;
    }
    return false;
  }

  /**
   * Removes and destroys any unmounted slots whose TTL or post-impression
   * rotation window has elapsed. Mounted slots (`refCount > 0`) are never destroyed.
   *
   * @param now Current timestamp in milliseconds.
   */
  public pruneExpired(now: number = Date.now()): void {
    for (const [slotId, entry] of this.slots.entries()) {
      if (entry.refCount > 0) continue;
      if (this.isSlotExpiredOrStale(entry, now)) {
        this.slots.delete(slotId);
        this.safeDestroy(entry.ad);
      }
    }
  }

  private syncPersonalization(personalizedAdsAllowed: boolean): void {
    if (
      this.lastPersonalization !== null &&
      this.lastPersonalization !== personalizedAdsAllowed
    ) {
      for (const [slotId, entry] of this.slots.entries()) {
        if (entry.refCount > 0) continue;
        this.slots.delete(slotId);
        this.safeDestroy(entry.ad);
      }
    }
    this.lastPersonalization = personalizedAdsAllowed;
  }

  private evictIfOverCapacity(protectedSlotId: string): void {
    if (this.slots.size < this.maxSize) return;

    let oldestUnmounted: SlotEntry | null = null;
    for (const entry of this.slots.values()) {
      if (entry.slotId === protectedSlotId || entry.refCount > 0) continue;
      if (
        !oldestUnmounted ||
        entry.lastAccessAt < oldestUnmounted.lastAccessAt
      ) {
        oldestUnmounted = entry;
      }
    }

    if (oldestUnmounted) {
      this.slots.delete(oldestUnmounted.slotId);
      this.safeDestroy(oldestUnmounted.ad);
    }
  }

  /**
   * Increments the mount reference count for `slotId` so the creative is never
   * evicted or destroyed while rendered on screen.
   *
   * @param slotId Slot identifier.
   */
  public retainSlot(slotId: string): void {
    const entry = this.slots.get(slotId);
    if (entry) {
      entry.refCount += 1;
      entry.lastAccessAt = Date.now();
    }
  }

  /**
   * Decrements the mount reference count for `slotId` and prunes the slot if
   * it has already expired or passed its post-impression rotation window.
   *
   * @param slotId Slot identifier.
   */
  public releaseSlot(slotId: string): void {
    const entry = this.slots.get(slotId);
    if (!entry) return;
    entry.refCount = Math.max(0, entry.refCount - 1);
    entry.lastAccessAt = Date.now();

    if (entry.refCount === 0 && this.isSlotExpiredOrStale(entry, Date.now())) {
      this.slots.delete(slotId);
      this.safeDestroy(entry.ad);
    }
  }

  /**
   * Records that a real `NativeAdEventType.IMPRESSION` fired for `slotId`.
   *
   * Once unmounted, the slot will rotate to a fresh creative after
   * `nativeRefreshAfterImpressionSec` (default 45s).
   *
   * @param slotId Slot identifier.
   * @param impressedAt Optional timestamp override (ms).
   */
  public markImpressed(slotId: string, impressedAt: number = Date.now()): void {
    const entry = this.slots.get(slotId);
    if (entry && entry.impressedAt === null) {
      entry.impressedAt = impressedAt;
    }
  }

  /**
   * Acquires a slot-indexed {@link AcquiredNativeSlot} from the pool or loads
   * one through the 2-tier High-Floor -> All-Prices cascade.
   *
   * @param options Slot, consent, and contextual targeting options.
   * @returns The acquired slot metadata and creative, or `null`.
   */
  public async acquireSlot(
    options: NativeAdPoolRequestOptions
  ): Promise<AcquiredNativeSlot | null> {
    const slotId = options.slotId ?? options.surface ?? "default";
    const surface = resolveNativeSurface(options.surface ?? slotId);
    const connectionType =
      options.connectionType ?? getLastKnownConnectionType();

    this.syncPersonalization(options.personalizedAdsAllowed);
    this.pruneExpired();

    const existing = this.slots.get(slotId);
    if (
      existing &&
      existing.personalizedAdsAllowed === options.personalizedAdsAllowed &&
      !this.isSlotExpiredOrStale(existing, Date.now())
    ) {
      existing.lastAccessAt = Date.now();
      AnalyticsService.logAdLoaded({
        format: "native",
        surface,
        latencyMs: 0,
        loadOrigin: "pool",
        connectionType,
      });
      return {
        slotId,
        ad: existing.ad,
        floorTier: existing.floorTier,
        loadedAt: existing.loadedAt,
        loadOrigin: "pool",
      };
    }

    if (!this.isForeground()) {
      AnalyticsService.logAdGateBlocked({
        format: "native",
        surface,
        gateReason: "background",
        connectionType,
        personalized: options.personalizedAdsAllowed,
      });
      return null;
    }

    const health = this.getSurfaceHealth(surface);
    if (Date.now() < health.noFillCooldownUntil) {
      AnalyticsService.logAdGateBlocked({
        format: "native",
        surface,
        gateReason: "no_fill_cooldown",
        connectionType,
        personalized: options.personalizedAdsAllowed,
      });
      return null;
    }

    const existingFlight = this.inFlight.get(slotId);
    if (existingFlight) {
      return existingFlight;
    }

    const promise = this.loadWithCascade(
      slotId,
      surface,
      connectionType,
      options
    ).finally(() => {
      this.inFlight.delete(slotId);
    });

    this.inFlight.set(slotId, promise);
    return promise;
  }

  /**
   * Convenience wrapper returning just the {@link NativeAd} for a slot.
   *
   * @param options Slot, consent, and contextual targeting options.
   * @returns A ready `NativeAd`, or `null`.
   */
  public async acquire(
    options: NativeAdPoolRequestOptions
  ): Promise<NativeAd | null> {
    const acquired = await this.acquireSlot(options);
    return acquired?.ad ?? null;
  }

  private async requestSingleUnit(
    unitId: string,
    options: NativeAdPoolRequestOptions,
    timeoutMs: number | null
  ): Promise<{ ad: NativeAd | null; error: unknown; timedOut: boolean }> {
    const requestOptions = buildNativeAdRequestOptions({
      personalizedAdsAllowed: options.personalizedAdsAllowed,
      locale: options.locale,
      screen: options.surface,
      word: options.word,
      category: options.category,
    });

    let rawRequest: Promise<NativeAd>;
    try {
      rawRequest = Promise.resolve(
        NativeAd.createForAdRequest(unitId, requestOptions)
      );
    } catch (error: unknown) {
      return { ad: null, error, timedOut: false };
    }

    if (timeoutMs === null) {
      try {
        const ad = await rawRequest;
        return { ad: ad ?? null, error: null, timedOut: false };
      } catch (error: unknown) {
        return { ad: null, error, timedOut: false };
      }
    }

    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const guardedRequest = rawRequest
      .then((ad) => {
        if (timedOut) {
          if (ad) this.safeDestroy(ad);
          return { ad: null, error: null, timedOut: true };
        }
        return { ad: ad ?? null, error: null, timedOut: false };
      })
      .catch((error: unknown) => ({
        ad: null,
        error,
        timedOut,
      }));

    const timeoutPromise = new Promise<{
      ad: null;
      error: { code: string; message: string };
      timedOut: boolean;
    }>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        resolve({
          ad: null,
          error: { code: "timeout", message: "High-floor native timeout" },
          timedOut: true,
        });
      }, timeoutMs);
    });

    try {
      return await Promise.race([guardedRequest, timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async loadWithCascade(
    slotId: string,
    surface: string,
    connectionType: AdConnectionType,
    options: NativeAdPoolRequestOptions
  ): Promise<AcquiredNativeSlot | null> {
    const cascadeUnits = getNativeCascadeUnitIds();
    if (cascadeUnits.length === 0) return null;

    const health = this.getSurfaceHealth(surface);
    const hasHighFloorTier = cascadeUnits.length > 1;
    const now = Date.now();
    const shouldBypassHighFloor =
      hasHighFloorTier && now < health.bypassHighFloorUntil;

    const startIndex = shouldBypassHighFloor ? 1 : 0;
    const highFloorTimeoutMs = getRemoteAdsConfig().highFloorLoadTimeoutMs;
    let terminalNoFill = false;

    for (let i = startIndex; i < cascadeUnits.length; i++) {
      const unitId = cascadeUnits[i];
      const floorTier: AdFloorTier =
        hasHighFloorTier && i === 0 ? "high_floor" : "all_prices";
      const startedAt = Date.now();

      AnalyticsService.logAdRequest({
        format: "native",
        surface,
        connectionType,
        personalized: options.personalizedAdsAllowed,
      });

      const { ad, error, timedOut } = await this.requestSingleUnit(
        unitId,
        options,
        floorTier === "high_floor" ? highFloorTimeoutMs : null
      );

      if (ad) {
        const loadedAt = Date.now();
        if (floorTier === "high_floor") {
          health.consecutiveHighFloorMisses = 0;
          health.bypassHighFloorUntil = 0;
        }
        health.noFillCooldownUntil = 0;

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

        const existingSlot = this.slots.get(slotId);
        if (existingSlot && existingSlot.refCount === 0) {
          this.safeDestroy(existingSlot.ad);
        }
        this.evictIfOverCapacity(slotId);

        this.slots.set(slotId, {
          slotId,
          ad,
          loadedAt,
          lastAccessAt: loadedAt,
          personalizedAdsAllowed: options.personalizedAdsAllowed,
          floorTier,
          impressedAt: null,
          refCount: existingSlot ? existingSlot.refCount : 0,
        });

        return {
          slotId,
          ad,
          floorTier,
          loadedAt,
          loadOrigin: "fresh",
        };
      }

      const classified = timedOut
        ? { reason: "timeout" as const, errorCode: "timeout" }
        : error
          ? classifyAdError(error)
          : { reason: "no_fill" as const, errorCode: "no_fill" };

      if (floorTier === "high_floor") {
        health.consecutiveHighFloorMisses += 1;
        if (health.consecutiveHighFloorMisses >= HIGH_FLOOR_MISS_THRESHOLD) {
          health.bypassHighFloorUntil = Date.now() + NATIVE_HIGH_FLOOR_BYPASS_MS;
          health.consecutiveHighFloorMisses = 0;
        }
      }

      const isFinalTier = i === cascadeUnits.length - 1;
      if (
        isFinalTier &&
        (classified.reason === "no_fill" ||
          classified.reason === "mediation_no_fill")
      ) {
        terminalNoFill = true;
      }

      if (isFinalTier || timedOut) {
        AnalyticsService.logAdLoadFailed({
          format: "native",
          surface,
          failureReason: classified.reason,
          errorCode: classified.errorCode,
          latencyMs: Date.now() - startedAt,
          connectionType,
          personalized: options.personalizedAdsAllowed,
        });
      }
    }

    if (terminalNoFill) {
      health.noFillCooldownUntil = Date.now() + NATIVE_NO_FILL_COOLDOWN_MS;
    }

    return null;
  }

  /**
   * Destroys all cached ads and clears cascade health state.
   */
  public clear(): void {
    for (const entry of this.slots.values()) {
      this.safeDestroy(entry.ad);
    }
    this.slots.clear();
    this.inFlight.clear();
    this.surfaceHealth.clear();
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
   * @returns Counts of cached slots, mounted slots, and in-flight requests.
   */
  public getStats(): { slots: number; mounted: number; inFlight: number } {
    this.pruneExpired();
    let mounted = 0;
    for (const entry of this.slots.values()) {
      if (entry.refCount > 0) mounted += 1;
    }
    return {
      slots: this.slots.size,
      mounted,
      inFlight: this.inFlight.size,
    };
  }
}

/** Shared singleton native ad pool used across feed and word detail cards. */
export const nativeAdPool = new NativeAdPool();

/**
 * Retains a slot in {@link nativeAdPool} while its card is mounted.
 *
 * @param slotId Stable native ad slot identifier.
 */
export const retainNativeAdSlot = (slotId: string): void => {
  nativeAdPool.retainSlot(slotId);
};

/**
 * Releases a slot in {@link nativeAdPool} when its card unmounts.
 *
 * @param slotId Stable native ad slot identifier.
 */
export const releaseNativeAdSlot = (slotId: string): void => {
  nativeAdPool.releaseSlot(slotId);
};

/**
 * Marks a slot in {@link nativeAdPool} as impressed after a real SDK impression.
 *
 * @param slotId Stable native ad slot identifier.
 */
export const markNativeAdImpressed = (slotId: string): void => {
  nativeAdPool.markImpressed(slotId);
};
