import * as Sentry from "@sentry/react-native";

// Crash and error reporting with Sentry. It stays off until
// EXPO_PUBLIC_SENTRY_DSN is set (in .env or the EAS build environment), so
// development builds and forks without a Sentry project send nothing.
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();

export const isErrorReportingEnabled = Boolean(dsn);

export function initErrorReporting(): void {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: __DEV__ ? "development" : "production",
    // No IP addresses, cookies or request bodies: reports carry only the
    // error, the device and the user ID set below.
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
  });
}

// Links reports to the signed-in user's ID (never their name or email), so a
// crash can be matched to an account deletion or support request.
export function setErrorReportingUser(userId: string | null): void {
  if (!dsn) return;
  Sentry.setUser(userId ? { id: userId } : null);
}

export function reportError(error: unknown, context?: Record<string, unknown>): void {
  if (!dsn) {
    console.error(error, context ?? "");
    return;
  }
  Sentry.captureException(error, context ? { extra: context } : undefined);
}

// Wraps the root layout so Sentry can measure app start and catch errors
// outside screens. A no-op when reporting is off.
export function wrapRootComponent<T extends React.ComponentType<any>>(component: T): T {
  return dsn ? (Sentry.wrap(component as React.ComponentType<Record<string, unknown>>) as unknown as T) : component;
}
