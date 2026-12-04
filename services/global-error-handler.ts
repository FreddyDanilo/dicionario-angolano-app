interface ErrorUtilsLike {
  getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
  setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
}

let installed = false;

/**
 * Installs idempotent global error guards for uncaught non-fatal JS exceptions
 * so transient async errors do not terminate the app in production.
 */
export function installGlobalErrorHandler(): void {
  if (installed) return;
  installed = true;

  const g = globalThis as unknown as { ErrorUtils?: ErrorUtilsLike };
  const errorUtils = g.ErrorUtils;
  if (!errorUtils?.getGlobalHandler || !errorUtils?.setGlobalHandler) return;

  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    if (__DEV__) {
      console.error(isFatal ? "[Global/Fatal]" : "[Global/Error]", error);
    }
    if (__DEV__ || isFatal) {
      try {
        previous?.(error, isFatal);
      } catch {
        /** Previous handler failed — nothing further can safely be done. */
      }
    }
  });
}
