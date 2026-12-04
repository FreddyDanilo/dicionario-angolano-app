import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useDictionary, type DictionaryContextType } from "./dictionary-context";
import { useMonetization, type MonetizationContextType } from "./monetization-context";
import { AnalyticsService } from "@/services/analytics";
import { startAppUpdateMonitoring, useAppUpdate } from "@/services/app-update";
/**
 * Aggregate state exposed by {@link AppProvider}.
 *
 * Merges the dictionary state (search results and viewing stats), the
 * monetization state (ads SDK readiness and consent) and the app-update state,
 * so screens can reach all of them through a single {@link useApp} call.
 */
export interface AuthContextType extends DictionaryContextType, MonetizationContextType {
  /** Whether the store advertises a version newer than the installed one. */
  hasAppUpdate: boolean;
  /** Latest store version discovered, when known. */
  latestVersion: string | null;
}
/**
 * Context object read by {@link useApp}; `undefined` until a provider mounts.
 */
export const AuthContext = createContext<AuthContextType | undefined>(undefined);
/**
 * Provides the dictionary and monetization state to the whole app.
 *
 * Owns no state of its own: it reads the dictionary and monetization contexts
 * through {@link useDictionary} and {@link useMonetization} and memoises their
 * merged value. Both providers must therefore sit above it in the tree. The
 * consumer hook {@link useApp} returns the merged state.
 *
 * @param props Component props.
 * @param props.children The application tree.
 * @returns The context provider element wrapping `children`.
 */
export const AppProvider = ({ children }: { children: ReactNode }) => {
  const dictionaryCtx = useDictionary();
  const monetizationCtx = useMonetization();
  const { hasAppUpdate, latestVersion } = useAppUpdate();

  useEffect(() => startAppUpdateMonitoring(), []);

  const value = useMemo(
    () => ({
      ...dictionaryCtx,
      ...monetizationCtx,
      hasAppUpdate,
      latestVersion,
    }),
    [dictionaryCtx, monetizationCtx, hasAppUpdate, latestVersion]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
/**
 * Reads the aggregated app context.
 *
 * @returns The dictionary and monetization state merged by {@link AppProvider}.
 * @throws When used outside of {@link AppProvider}; the failure is logged
 * through {@link AnalyticsService} before the error is thrown.
 */
export const useApp = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    AnalyticsService.recordError(
      "app_context",
      new Error("App context is undefined outside AppProvider")
    );
    throw new Error("App context is undefined. Make sure AppProvider is wrapping your app.");
  }
  return context;
};
