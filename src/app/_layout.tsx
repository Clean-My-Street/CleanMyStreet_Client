import { Stack, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  initErrorReporting,
  reportError,
  setErrorReportingUser,
  wrapRootComponent,
} from '../services/errorReporting';
import { auth } from '../services/firebase';
import {
  addNotificationTapListener,
  configureNotificationDisplay,
  registerPushToken,
  showActivityAlert,
  syncCleanupReminders,
} from '../services/localNotificationService';
import { subscribeNewNotifications } from '../services/notificationsService';
import { subscribeUserPreferences } from '../services/userPreferencesService';

initErrorReporting();
configureNotificationDisplay();

function syncReminders(enabled: boolean) {
  syncCleanupReminders(enabled).catch((error) =>
    console.error('Could not update cleanup reminders.', error),
  );
}

// Shown instead of a screen that crashed while rendering.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(error, { boundary: 'root' });
  }, [error]);

  return (
    <View style={styles.errorScreen}>
      <Text style={styles.errorTitle}>Something went wrong</Text>
      <Text style={styles.errorText}>
        This screen ran into a problem. Try again, and if it keeps happening,
        restart the app.
      </Text>
      <Pressable
        style={styles.errorButton}
        onPress={retry}
        accessibilityRole="button"
      >
        <Text style={styles.errorButtonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

function RootLayout() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [isAuthResolved, setIsAuthResolved] = useState(false);
  const [activityAlerts, setActivityAlerts] = useState(false);
  const [hasPushToken, setHasPushToken] = useState(false);

  useEffect(
    () =>
      onAuthStateChanged(auth, (nextUser) => {
        setUser(nextUser);
        setIsAuthResolved(true);
        setErrorReportingUser(nextUser?.uid ?? null);
      }),
    [],
  );

  // Keep this device's local notifications in line with the saved preferences.
  useEffect(() => {
    if (!user) {
      setActivityAlerts(false);
      if (isAuthResolved) syncReminders(false);
      return;
    }
    return subscribeUserPreferences(
      user.uid,
      (preferences) => {
        setActivityAlerts(preferences.activityAlerts);
        syncReminders(preferences.cleanupReminders);
      },
      (error) => console.error('Could not load preferences.', error),
    );
  }, [isAuthResolved, user]);

  // With alerts on, register this device for push notifications. The server
  // sends them even while the app is closed.
  useEffect(() => {
    setHasPushToken(false);
    if (!user || !activityAlerts) return;
    let isActive = true;
    registerPushToken(user.uid)
      .then((registered) => {
        if (isActive) setHasPushToken(registered);
      })
      .catch((error) => console.error('Could not register for push.', error));
    return () => {
      isActive = false;
    };
  }, [activityAlerts, user]);

  // Where push isn't available (for example Expo Go), fall back to showing
  // new updates as local notifications while the app is running.
  useEffect(() => {
    if (!user || !activityAlerts || hasPushToken) return;
    return subscribeNewNotifications(user.uid, (title) => {
      showActivityAlert(title).catch((error) =>
        console.error('Could not show notification.', error),
      );
    });
  }, [activityAlerts, hasPushToken, user]);

  // Tapping a notification opens the screen it points at.
  useEffect(
    () =>
      addNotificationTapListener((path) => {
        if (auth.currentUser) router.push(path as never);
      }),
    [router],
  );

  // Wait for the persisted session to load so signed-in users don't flash the login screen.
  if (!isAuthResolved) return null;

  const isSignedIn = user !== null;

  // Denied users are sent to the first available screen: home when signed in, index otherwise.
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={isSignedIn}>
        <Stack.Screen name="home" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="community" />
        <Stack.Screen name="editprofile" />
        <Stack.Screen name="location" />
        <Stack.Screen name="myactivity" />
        <Stack.Screen name="news" />
        <Stack.Screen name="news_and_sites" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="paymentmethods" />
        <Stack.Screen name="paymentresult" />
        <Stack.Screen name="previewcampaign" />
        <Stack.Screen name="privacysecurity" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="reportdumping" />
        <Stack.Screen name="saveditems" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="sites" />
        <Stack.Screen name="viewcampaign" />
      </Stack.Protected>

      <Stack.Protected guard={!isSignedIn}>
        <Stack.Screen name="index" />
      </Stack.Protected>

      {/* The privacy policy and terms are readable signed in or out. */}
      <Stack.Screen name="legal" />
    </Stack>
  );
}

export default wrapRootComponent(RootLayout);

const styles = StyleSheet.create({
  errorScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#FFFFFF',
  },
  errorTitle: { color: '#124A2A', fontSize: 18, fontWeight: '700' },
  errorText: {
    color: '#68706A',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
  },
  errorButton: {
    backgroundColor: '#36B86B',
    borderRadius: 10,
    paddingHorizontal: 22,
    paddingVertical: 12,
    marginTop: 20,
  },
  errorButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
