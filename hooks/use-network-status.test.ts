import { act, renderHook, waitFor } from "@testing-library/react-native";

import {
  NETWORK_CHANGE_DEBOUNCE_MS,
  useNetworkStatus,
} from "./use-network-status";

jest.mock("expo-network", () => ({
  getNetworkStateAsync: jest.fn(),
  addNetworkStateListener: jest.fn(),
  NetworkStateType: { VPN: "VPN" },
}));

jest.mock("@/services/network-status", () => ({
  checkConnectivity: jest.fn(),
  resetConnectivityCache: jest.fn(),
}));

const Network = jest.requireMock("expo-network");
const networkStatus = jest.requireMock("@/services/network-status");

/** Native network event used by the listener tests. */
interface NetworkEvent {
  type?: string;
  isConnected?: boolean;
  isInternetReachable?: boolean;
}

describe("Hooks/useNetworkStatus", () => {
  beforeEach(() => {
    jest.resetAllMocks();

    Network.getNetworkStateAsync.mockResolvedValue({
      type: "WIFI",
      isConnected: true,
      isInternetReachable: true,
    });
    Network.addNetworkStateListener.mockReturnValue({ remove: jest.fn() });
    networkStatus.checkConnectivity.mockResolvedValue({
      isOnline: true,
      timestamp: Date.now(),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("reports online after the startup probe", async () => {
    const { result } = await renderHook(() => useNetworkStatus());

    await waitFor(() => expect(result.current.isOnline).toBe(true));

    expect(networkStatus.checkConnectivity).toHaveBeenCalledWith({ force: true });
  });

  it("reports offline immediately when the OS snapshot says disconnected", async () => {
    Network.getNetworkStateAsync.mockResolvedValue({
      type: "NONE",
      isConnected: false,
      isInternetReachable: false,
    });

    const { result } = await renderHook(() => useNetworkStatus());

    await waitFor(() => expect(result.current.isOnline).toBe(false));
    expect(result.current.isOffline).toBe(true);
    expect(networkStatus.checkConnectivity).not.toHaveBeenCalled();
  });

  it("goes offline immediately on a native disconnect event", async () => {
    let listener: ((event: NetworkEvent) => void) | undefined;
    Network.addNetworkStateListener.mockImplementation(
      (callback: (event: NetworkEvent) => void) => {
        listener = callback;
        return { remove: jest.fn() };
      }
    );

    const { result } = await renderHook(() => useNetworkStatus());
    await waitFor(() => expect(result.current.isOnline).toBe(true));
    await act(async () => {
      listener?.({ type: "NONE", isConnected: false, isInternetReachable: false });
      await Promise.resolve();
    });

    expect(result.current.isOnline).toBe(false);
  });

  it("collapses rapid native handoffs into one debounced probe", async () => {
    let listener: ((event: NetworkEvent) => void) | undefined;
    Network.addNetworkStateListener.mockImplementation(
      (callback: (event: NetworkEvent) => void) => {
        listener = callback;
        return { remove: jest.fn() };
      }
    );

    const { result } = await renderHook(() => useNetworkStatus());
    await waitFor(() => expect(result.current.isOnline).toBe(true));

    /** The first snapshot is ignored: the startup probe already covered it. */
    await act(async () => {
      listener?.({ type: "WIFI", isConnected: true, isInternetReachable: true });
      await Promise.resolve();
    });

    jest.clearAllMocks();

    await act(async () => {
      listener?.({ type: "NONE", isConnected: false, isInternetReachable: false });
      listener?.({ type: "CELLULAR", isConnected: true, isInternetReachable: true });
      await Promise.resolve();
    });

    await waitFor(
      () => {
        expect(networkStatus.resetConnectivityCache).toHaveBeenCalledTimes(1);
        expect(networkStatus.checkConnectivity).toHaveBeenCalledWith({ force: true });
      },
      { timeout: NETWORK_CHANGE_DEBOUNCE_MS * 3 }
    );

    expect(networkStatus.checkConnectivity).toHaveBeenCalledTimes(1);
  });

  it("degrades to the probe when the native module is unavailable", async () => {
    Network.getNetworkStateAsync.mockRejectedValue(
      new Error("Native module ExpoNetwork not linked")
    );
    Network.addNetworkStateListener.mockImplementation(() => {
      throw new Error("Native module ExpoNetwork not linked");
    });

    const { result } = await renderHook(() => useNetworkStatus());

    await waitFor(() => expect(result.current.isOnline).toBe(true));
    expect(networkStatus.checkConnectivity).toHaveBeenCalledWith({ force: true });
  });

  it("removes the native subscription on unmount", async () => {
    const remove = jest.fn();
    Network.addNetworkStateListener.mockReturnValue({ remove });

    const { unmount } = await renderHook(() => useNetworkStatus());
    await waitFor(() =>
      expect(Network.addNetworkStateListener).toHaveBeenCalledTimes(1)
    );

    await act(async () => {
      await unmount();
    });

    expect(remove).toHaveBeenCalledTimes(1);
  });
});
