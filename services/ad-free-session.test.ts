import {
  AD_FREE_DURATION_MS,
  clearAdFreeSession,
  getAdFreeRemainingMs,
  getAdFreeUntil,
  grantAdFreeSession,
  isAdFreeActive,
  subscribeAdFreeSession,
} from "./ad-free-session";

jest.mock("@/services/storage-kv", () => {
  const values = new Map<string, number>();

  return {
    storage: {
      getNumber: (key: string) => values.get(key),
      set: (key: string, value: number) => values.set(key, value),
      remove: (key: string) => values.delete(key),
    },
  };
});

describe("Service/AdFreeSession", () => {
  beforeEach(() => {
    clearAdFreeSession();
  });

  it("is inactive by default", () => {
    const now = 1_700_000_000_000;
    expect(getAdFreeUntil()).toBe(0);
    expect(isAdFreeActive(now)).toBe(false);
    expect(getAdFreeRemainingMs(now)).toBe(0);
  });

  it("grants a 60-minute ad-free session and tracks remaining time", () => {
    const now = 1_700_000_000_000;
    const until = grantAdFreeSession(AD_FREE_DURATION_MS, now);

    expect(until).toBe(now + 60 * 60 * 1000);
    expect(getAdFreeUntil()).toBe(until);
    expect(isAdFreeActive(now)).toBe(true);
    expect(getAdFreeRemainingMs(now + 15 * 60 * 1000)).toBe(45 * 60 * 1000);
  });

  it("expires once the window elapses", () => {
    const now = 1_700_000_000_000;
    grantAdFreeSession(AD_FREE_DURATION_MS, now);

    const atExpiry = now + AD_FREE_DURATION_MS;
    expect(isAdFreeActive(atExpiry)).toBe(false);
    expect(getAdFreeRemainingMs(atExpiry)).toBe(0);
    expect(isAdFreeActive(atExpiry + 1000)).toBe(false);
  });

  it("notifies listeners on grant and clear, and stops after unsubscribe", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAdFreeSession(listener);

    const now = 1_700_000_000_000;
    const until = grantAdFreeSession(AD_FREE_DURATION_MS, now);
    expect(listener).toHaveBeenCalledWith(until);

    clearAdFreeSession();
    expect(listener).toHaveBeenCalledWith(0);

    unsubscribe();
    listener.mockClear();

    grantAdFreeSession(AD_FREE_DURATION_MS, now + 1000);
    expect(listener).not.toHaveBeenCalled();
  });
});
