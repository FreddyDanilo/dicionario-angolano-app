import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

interface MetaAudienceNetworkBridgeNativeModule {
  setAdvertiserTrackingEnabled: (enabled: boolean) => boolean;
}

let cachedModule: MetaAudienceNetworkBridgeNativeModule | null | undefined;

function getNativeModule(): MetaAudienceNetworkBridgeNativeModule | null {
  if (Platform.OS !== "ios") return null;
  if (cachedModule !== undefined) return cachedModule;
  try {
    cachedModule =
      requireOptionalNativeModule<MetaAudienceNetworkBridgeNativeModule>(
        "MetaAudienceNetworkBridge",
      ) ?? null;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

/**
 * Propagates the iOS App Tracking Transparency (ATT) status to Meta Audience Network
 * (`+[FBAdSettings setAdvertiserTrackingEnabled:]`).
 *
 * Safe no-op on Android, web, and builds where the native module or FBAudienceNetwork is absent.
 *
 * @param enabled - `true` when ATT status is `"granted"`, `false` otherwise.
 * @returns `true` if the native Meta SDK call succeeded, `false` otherwise.
 */
export function setMetaAdvertiserTrackingEnabled(enabled: boolean): boolean {
  const mod = getNativeModule();
  if (!mod || typeof mod.setAdvertiserTrackingEnabled !== "function") {
    return false;
  }
  try {
    return Boolean(mod.setAdvertiserTrackingEnabled(enabled));
  } catch {
    return false;
  }
}
