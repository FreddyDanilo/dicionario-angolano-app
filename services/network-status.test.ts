import {
  checkConnectivity,
  CONTROL_ENDPOINTS,
  markAdDeliveryHealthy,
  resetConnectivityCache,
} from "./network-status";

/** Rejection used to simulate a refused connection. */
const networkError = () => new Error("network down");

/**
 * Builds a fetch mock and casts it to the probe signature.
 *
 * @param implementation Mock implementation.
 * @returns The mock, ready to inject.
 */
function mockFetch(
  implementation: (...args: Parameters<typeof fetch>) => Promise<Response>
): jest.Mock {
  return jest.fn(implementation);
}

describe("Service/NetworkStatus", () => {
  beforeEach(() => {
    resetConnectivityCache();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("reports online when one control endpoint answers", async () => {
    const fetchFn = mockFetch(() => Promise.resolve({} as Response));

    const result = await checkConnectivity({
      fetchFn: fetchFn as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    expect(result.isOnline).toBe(true);
    expect(fetchFn).toHaveBeenCalledWith(
      CONTROL_ENDPOINTS[0],
      expect.objectContaining({ method: "HEAD", cache: "no-store" })
    );
  });

  it("reports offline when every control endpoint is refused", async () => {
    const fetchFn = mockFetch(() => Promise.reject(networkError()));

    const result = await checkConnectivity({
      fetchFn: fetchFn as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    expect(result.isOnline).toBe(false);
    /** Three endpoints, two rounds. */
    expect(fetchFn).toHaveBeenCalledTimes(6);
  });

  it("treats a timeout as offline instead of a refusal", async () => {
    jest.useFakeTimers();

    const fetchFn = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          (init as RequestInit).signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        })
    );

    const pending = checkConnectivity({
      fetchFn: fetchFn as unknown as typeof fetch,
      timeoutMs: 50,
      confirmDelayMs: 0,
    });

    await jest.advanceTimersByTimeAsync(500);

    await expect(pending).resolves.toMatchObject({ isOnline: false });
  });

  it("reuses a healthy result from the cache", async () => {
    const fetchFn = mockFetch(() => Promise.resolve({} as Response));

    const first = await checkConnectivity({
      fetchFn: fetchFn as unknown as typeof fetch,
      confirmDelayMs: 0,
    });
    const callsAfterFirstProbe = fetchFn.mock.calls.length;

    const second = await checkConnectivity({
      fetchFn: fetchFn as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    expect(second).toBe(first);
    expect(fetchFn).toHaveBeenCalledTimes(callsAfterFirstProbe);
  });

  it("bypasses the cache when forced", async () => {
    const onlineFetch = mockFetch(() => Promise.resolve({} as Response));
    await checkConnectivity({
      fetchFn: onlineFetch as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    const offlineFetch = mockFetch(() => Promise.reject(networkError()));
    const forced = await checkConnectivity({
      force: true,
      fetchFn: offlineFetch as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    expect(forced.isOnline).toBe(false);
    expect(offlineFetch).toHaveBeenCalled();
  });

  it("shares one in-flight probe between concurrent callers", async () => {
    const fetchFn = mockFetch(() => Promise.resolve({} as Response));

    const first = checkConnectivity({
      fetchFn: fetchFn as unknown as typeof fetch,
      confirmDelayMs: 0,
    });
    const second = checkConnectivity({
      fetchFn: fetchFn as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    const [firstResult, secondResult] = await Promise.all([first, second]);

    expect(secondResult).toBe(firstResult);
    expect(fetchFn).toHaveBeenCalledTimes(CONTROL_ENDPOINTS.length);
  });

  it("trusts a real ad delivery over a cached offline verdict", async () => {
    const offlineFetch = mockFetch(() => Promise.reject(networkError()));
    await checkConnectivity({
      fetchFn: offlineFetch as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    markAdDeliveryHealthy();

    const onlineFetch = mockFetch(() => Promise.resolve({} as Response));
    const result = await checkConnectivity({
      fetchFn: onlineFetch as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    expect(result.isOnline).toBe(true);
    expect(onlineFetch).not.toHaveBeenCalled();
  });

  it("probes again after the cache is reset", async () => {
    const onlineFetch = mockFetch(() => Promise.resolve({} as Response));
    await checkConnectivity({
      fetchFn: onlineFetch as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    resetConnectivityCache();

    const offlineFetch = mockFetch(() => Promise.reject(networkError()));
    const result = await checkConnectivity({
      fetchFn: offlineFetch as unknown as typeof fetch,
      confirmDelayMs: 0,
    });

    expect(result.isOnline).toBe(false);
    expect(offlineFetch).toHaveBeenCalled();
  });
});
