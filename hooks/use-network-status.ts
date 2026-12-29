import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  checkConnectivity,
  resetConnectivityCache,
  type ConnectivityResult,
} from "@/services/network-status";
import {
  mapNetworkStateToConnectionType,
  type AdConnectionType,
} from "@/utils/ad-error-classifier";

/** Debounce applied to OS network events so Wi-Fi/cellular handoffs collapse into one probe. */
export const NETWORK_CHANGE_DEBOUNCE_MS = 800;

let lastKnownConnectionType: AdConnectionType = "unknown";

/**
 * Returns the most recently observed canonical network connection type for
 * non-React services (such as {@link NativeAdPool}).
 *
 * @returns Canonical connection type (`wifi`, `cellular`, `vpn`, `none`, or `unknown`).
 */
export function getLastKnownConnectionType(): AdConnectionType {
  return lastKnownConnectionType;
}

/** Connectivity state exposed to consumers. */
export interface NetworkStatus {
  /** `true`/`false` once a check settled; `null` while unknown (startup, background). */
  isOnline: boolean | null;
  /** `true` only when the device is known to be offline. */
  isOffline: boolean;
  /** Canonical OS connection type for ad health telemetry. */
  connectionType: AdConnectionType;
  /**
   * Runs a fresh check and publishes the result.
   *
   * @param force Bypasses the probe cache.
   * @returns Whether the device is online according to the fresh check.
   */
  refresh: (force?: boolean) => Promise<boolean>;
}

/** Shape of the optional native module. */
type ExpoNetworkModule = typeof import("expo-network");

/**
 * Loads `expo-network` without crashing older binaries that do not link it.
 *
 * `requireNativeModule` throws at import time when the native module is absent,
 * so the require is isolated and a missing module degrades to probe-only mode.
 *
 * @returns The module, or `null` when unavailable.
 */
function loadNetworkModule(): ExpoNetworkModule | null {
  try {
    return require("expo-network") as ExpoNetworkModule;
  } catch {
    return null;
  }
}

/**
 * Tracks whether the device has usable internet.
 *
 * Three sources feed the state:
 * 1. the native OS listener (`expo-network`), debounced for handoffs;
 * 2. the startup `getNetworkStateAsync()` snapshot;
 * 3. the active HTTPS probe from {@link checkConnectivity}, which catches
 *    captive portals and connected-but-dead networks.
 *
 * The state starts as `null` (unknown) and returns to `null` when the app goes
 * to the background, so ad loading waits for a fresh verdict after a resume.
 *
 * @returns The current connectivity state and a manual refresh.
 */
export function useNetworkStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [connectionType, setConnectionType] =
    useState<AdConnectionType>("unknown");

  const isMountedRef = useRef(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSignatureRef = useRef<string | null>(null);

  const updateConnectionType = useCallback((next: AdConnectionType) => {
    lastKnownConnectionType = next;
    if (isMountedRef.current) {
      setConnectionType(next);
    }
  }, []);

  const applyResult = useCallback(
    (result: ConnectivityResult): boolean => {
      if (isMountedRef.current) {
        setIsOnline(result.isOnline);
        if (!result.isOnline) {
          lastKnownConnectionType = "none";
          setConnectionType("none");
        }
      }
      return result.isOnline;
    },
    []
  );

  const refresh = useCallback(
    async (force = false): Promise<boolean> => {
      try {
        return applyResult(await checkConnectivity({ force }));
      } catch {
        return applyResult({ isOnline: false, timestamp: Date.now() });
      }
    },
    [applyResult]
  );

  useEffect(() => {
    isMountedRef.current = true;

    const network = loadNetworkModule();
    let cancelled = false;
    let listenerSubscription: { remove: () => void } | null = null;

    const clearDebounce = () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };

    const scheduleProbe = () => {
      clearDebounce();
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        if (!isMountedRef.current) return;
        resetConnectivityCache();
        void refresh(true);
      }, NETWORK_CHANGE_DEBOUNCE_MS);
    };

    if (network) {
      void (async () => {
        try {
          const state = await network.getNetworkStateAsync();
          if (cancelled || !isMountedRef.current) return;

          updateConnectionType(mapNetworkStateToConnectionType(state));

          if (state.isConnected === false || state.isInternetReachable === false) {
            setIsOnline(false);
            return;
          }
        } catch {
          /** The native snapshot is unavailable; the probe below still runs. */
        }

        if (!cancelled && isMountedRef.current) {
          void refresh(true);
        }
      })();

      try {
        listenerSubscription = network.addNetworkStateListener((event) => {
          if (!isMountedRef.current) return;

          updateConnectionType(mapNetworkStateToConnectionType(event));

          const signature = `${event?.type ?? ""}|${String(
            event?.isConnected
          )}|${String(event?.isInternetReachable)}`;
          const previousSignature = lastSignatureRef.current;
          lastSignatureRef.current = signature;

          if (
            event?.isConnected === false ||
            event?.isInternetReachable === false
          ) {
            clearDebounce();
            setIsOnline(false);
            return;
          }

          /** The startup probe already covers the first healthy snapshot. */
          if (previousSignature === null) return;
          if (previousSignature === signature) return;

          scheduleProbe();
        });
      } catch {
        /** Older binary without ExpoNetwork; probe-only mode stays active. */
      }
    } else {
      void (async () => {
        if (!cancelled && isMountedRef.current) {
          await refresh(true);
        }
      })();
    }

    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") {
        clearDebounce();
        setIsOnline(null);
        return;
      }

      if (nextState === "active") {
        resetConnectivityCache();
        void refresh(true);
      }
    });

    return () => {
      cancelled = true;
      isMountedRef.current = false;
      clearDebounce();
      listenerSubscription?.remove?.();
      appStateSubscription?.remove?.();
    };
  }, [refresh, updateConnectionType]);

  return {
    isOnline,
    isOffline: isOnline === false,
    connectionType: isOnline === false ? "none" : connectionType,
    refresh,
  };
}
