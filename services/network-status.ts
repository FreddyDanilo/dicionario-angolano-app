/**
 * Connectivity probe used to keep AdMob requests off the wire while offline.
 *
 * `expo-network` reports interface state, but a connected Wi-Fi network is not
 * proof that the internet works (captive portals, broken DNS, VPNs). Before an
 * ad request may start, the ad layer asks this module for a real HTTPS answer
 * from independent control endpoints, with a short cache so the probe never
 * runs on every impression.
 *
 * The probe is deliberately conservative: a single failed round is not enough
 * to declare the device offline. A second round runs after a short delay, so a
 * transient handoff does not pause monetisation.
 */

/** Result of one connectivity check. */
export interface ConnectivityResult {
  /** Whether at least one control endpoint answered over HTTPS. */
  isOnline: boolean;
  /** Timestamp (ms) when the result was produced. */
  timestamp: number;
}

/** Options accepted by {@link checkConnectivity}. */
export interface CheckConnectivityOptions {
  /** Bypasses the cache and any in-flight check. */
  force?: boolean;
  /** Timeout (ms) for each endpoint probe. Defaults to {@link DEFAULT_TIMEOUT_MS}. */
  timeoutMs?: number;
  /** Delay (ms) before the confirmation round. Defaults to {@link CONFIRM_DELAY_MS}. */
  confirmDelayMs?: number;
  /** Cache TTL (ms) for online results. Defaults to {@link DEFAULT_CACHE_TTL_MS}. */
  cacheTtlMs?: number;
  /** Cache TTL (ms) for offline results. Defaults to {@link RESTRICTED_CACHE_TTL_MS}. */
  restrictedCacheTtlMs?: number;
  /** Fetch implementation, injectable for tests. */
  fetchFn?: typeof fetch;
}

/** Neutral connectivity endpoints from independent providers (HTTP 204 pages). */
export const CONTROL_ENDPOINTS = [
  "https://connectivitycheck.gstatic.com/generate_204",
  "https://cp.cloudflare.com/generate_204",
  "https://captive.apple.com/hotspot-detect.html",
] as const;

/** Per-endpoint timeout: long enough for a cold 3G/4G connection. */
export const DEFAULT_TIMEOUT_MS = 3000;

/** Healthy results are reused for five minutes. */
export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;

/** Restrictive results expire quickly so reconnecting recovers fast. */
export const RESTRICTED_CACHE_TTL_MS = 20 * 1000;

/** Delay before confirming a failed first round. */
export const CONFIRM_DELAY_MS = 600;

/** Three-valued outcome of a single endpoint probe. */
type PingResult = "reachable" | "refused" | "timeout";

let cachedResult: ConnectivityResult | null = null;
let inFlightPromise: Promise<ConnectivityResult> | null = null;
let detectionGeneration = 0;

/**
 * Waits for a delay.
 *
 * @param ms Delay in milliseconds.
 * @returns A promise that settles after the delay.
 */
function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Pings one endpoint over HTTP HEAD with a strict timeout.
 *
 * A request that hits our own timeout is reported as `"timeout"`, not
 * `"refused"`: a slow network must never be mistaken for an offline device.
 *
 * @param url Endpoint to probe.
 * @param timeoutMs Timeout in milliseconds.
 * @param fetchFn Fetch implementation.
 * @returns The probe outcome.
 */
async function pingUrl(
  url: string,
  timeoutMs: number,
  fetchFn: typeof fetch
): Promise<PingResult> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    await fetchFn(url, {
      method: "HEAD",
      cache: "no-store",
      signal: controller.signal,
    });
    return "reachable";
  } catch (error) {
    if (
      timedOut ||
      controller.signal.aborted ||
      (error as { name?: string })?.name === "AbortError"
    ) {
      return "timeout";
    }
    return "refused";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probes every control endpoint in parallel.
 *
 * Resolves `true` as soon as one endpoint answers; `false` only after every
 * endpoint failed.
 *
 * @param timeoutMs Timeout for each endpoint.
 * @param fetchFn Fetch implementation.
 * @returns Whether the internet is reachable.
 */
function probeOnce(timeoutMs: number, fetchFn: typeof fetch): Promise<boolean> {
  return new Promise((resolve) => {
    let remaining = CONTROL_ENDPOINTS.length;
    let settled = false;

    for (const url of CONTROL_ENDPOINTS) {
      void pingUrl(url, timeoutMs, fetchFn).then((outcome) => {
        if (settled) return;

        if (outcome === "reachable") {
          settled = true;
          resolve(true);
          return;
        }

        remaining -= 1;
        if (remaining === 0) {
          settled = true;
          resolve(false);
        }
      });
    }
  });
}

/**
 * Probes connectivity once and repeats it after a confirmation delay when the
 * first round fails.
 *
 * @param timeoutMs Timeout for each endpoint.
 * @param confirmDelayMs Delay before the confirmation round.
 * @param fetchFn Fetch implementation.
 * @returns Whether the internet is reachable.
 */
async function probeWithConfirmation(
  timeoutMs: number,
  confirmDelayMs: number,
  fetchFn: typeof fetch
): Promise<boolean> {
  if (await probeOnce(timeoutMs, fetchFn)) return true;
  await delay(confirmDelayMs);
  return probeOnce(timeoutMs, fetchFn);
}

/**
 * Checks whether the device currently has usable internet.
 *
 * Results are cached (five minutes online, twenty seconds offline) and
 * concurrent calls share one probe. Never throws: a failed probe is reported as
 * offline.
 *
 * @param options Probe and cache overrides.
 * @returns The connectivity result.
 */
export async function checkConnectivity(
  options: CheckConnectivityOptions = {}
): Promise<ConnectivityResult> {
  const {
    force = false,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    confirmDelayMs = CONFIRM_DELAY_MS,
    cacheTtlMs = DEFAULT_CACHE_TTL_MS,
    restrictedCacheTtlMs = RESTRICTED_CACHE_TTL_MS,
    fetchFn = globalThis.fetch.bind(globalThis),
  } = options;

  if (!force && cachedResult) {
    const ttl = cachedResult.isOnline
      ? cacheTtlMs
      : Math.min(cacheTtlMs, restrictedCacheTtlMs);
    if (Date.now() - cachedResult.timestamp < ttl) {
      return cachedResult;
    }
  }

  if (!force && inFlightPromise) {
    return inFlightPromise;
  }

  const generationAtStart = ++detectionGeneration;

  const runPromise = (async (): Promise<ConnectivityResult> => {
    let isOnline = false;

    try {
      isOnline = await probeWithConfirmation(timeoutMs, confirmDelayMs, fetchFn);
    } catch {
      isOnline = false;
    }

    const result: ConnectivityResult = { isOnline, timestamp: Date.now() };

    if (generationAtStart === detectionGeneration) {
      cachedResult = result;
    }

    return result;
  })();

  inFlightPromise = runPromise;

  try {
    return await runPromise;
  } finally {
    if (generationAtStart === detectionGeneration) {
      inFlightPromise = null;
    }
  }
}

/**
 * Records ground truth from the AdMob SDK: a real creative loaded, so the
 * device is online and the cached verdict is stale.
 */
export function markAdDeliveryHealthy(): void {
  detectionGeneration += 1;
  inFlightPromise = null;
  cachedResult = { isOnline: true, timestamp: Date.now() };
}

/** Clears the cache and invalidates any in-flight probe. */
export function resetConnectivityCache(): void {
  detectionGeneration += 1;
  cachedResult = null;
  inFlightPromise = null;
}
