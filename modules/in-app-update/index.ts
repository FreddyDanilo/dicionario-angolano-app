import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

/** Install lifecycle states reported by Google Play Core In-App Updates. */
export type PlayInstallStatus =
  | "unknown"
  | "pending"
  | "downloading"
  | "downloaded"
  | "installing"
  | "installed"
  | "failed"
  | "canceled";

/** Result of querying Google Play for an available flexible in-app update. */
export interface PlayUpdateCheckResult {
  supported: boolean;
  updateAvailable: boolean;
  flexibleAllowed: boolean;
  availableVersionCode: number;
  installStatus: PlayInstallStatus;
}

/** Progress event emitted while a Play Store flexible update downloads or installs. */
export interface PlayInstallStateEvent {
  status: PlayInstallStatus;
  bytesDownloaded: number;
  totalBytesToDownload: number;
  progress: number | null;
}

interface NativeInAppUpdateModule {
  checkUpdate(): Promise<PlayUpdateCheckResult>;
  startFlexibleUpdate(): Promise<boolean>;
  completeUpdate(): Promise<boolean>;
  addListener(
    eventName: "onInstallStateChange",
    listener: (event: PlayInstallStateEvent) => void,
  ): { remove: () => void };
}

const nativeModule =
  Platform.OS === "android"
    ? requireOptionalNativeModule<NativeInAppUpdateModule>("InAppUpdate")
    : null;

const UNSUPPORTED_RESULT: PlayUpdateCheckResult = {
  supported: false,
  updateAvailable: false,
  flexibleAllowed: false,
  availableVersionCode: 0,
  installStatus: "unknown",
};

/** Safe JS wrapper around the optional Android Google Play In-App Update native module. */
export const InAppUpdate = {
  isAvailable: Boolean(nativeModule),

  async checkUpdate(): Promise<PlayUpdateCheckResult> {
    if (!nativeModule) return UNSUPPORTED_RESULT;
    try {
      return await nativeModule.checkUpdate();
    } catch {
      return UNSUPPORTED_RESULT;
    }
  },

  async startFlexibleUpdate(): Promise<boolean> {
    if (!nativeModule) return false;
    try {
      return await nativeModule.startFlexibleUpdate();
    } catch {
      return false;
    }
  },

  async completeUpdate(): Promise<boolean> {
    if (!nativeModule) return false;
    try {
      return await nativeModule.completeUpdate();
    } catch {
      return false;
    }
  },

  addInstallStateListener(
    listener: (event: PlayInstallStateEvent) => void,
  ): { remove: () => void } {
    if (!nativeModule) {
      return { remove: () => {} };
    }
    try {
      return nativeModule.addListener("onInstallStateChange", listener);
    } catch {
      return { remove: () => {} };
    }
  },
};
