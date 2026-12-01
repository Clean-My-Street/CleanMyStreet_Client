import Constants from "expo-constants";
import type * as NotificationsModule from "expo-notifications";
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { Platform } from "react-native";
import { db } from "./firebase";

// Local notifications (the weekly cleanup reminder) are scheduled on this
// device. Report and campaign updates arrive as push notifications: the app
// stores this device's Expo push token at users/{uid}/pushTokens and the
// onNotificationCreated Cloud Function sends to it.
const REMINDER_ID = "weekly-cleanup-reminder";
const REMINDER_CHANNEL_ID = "cleanup-reminders";
const ACTIVITY_CHANNEL_ID = "activity-alerts";
// expo-notifications numbers weekdays 1–7 starting on Sunday.
const SATURDAY = 7;

let notificationsModule: typeof NotificationsModule | null | undefined;

// expo-notifications is loaded on first use instead of imported at the top:
// some runtimes (web, and Expo Go on Android) lack its native modules, and a
// failed top-level import would crash every screen that imports this file.
function getNotifications(): typeof NotificationsModule | null {
  if (notificationsModule !== undefined) return notificationsModule;
  if (Platform.OS === "web") {
    notificationsModule = null;
    return null;
  }
  try {
    notificationsModule = require("expo-notifications") as typeof NotificationsModule;
  } catch (error) {
    console.warn("Local notifications are unavailable in this app build.", error);
    notificationsModule = null;
  }
  return notificationsModule;
}

export function areLocalNotificationsSupported(): boolean {
  return getNotifications() !== null;
}

export function configureNotificationDisplay(): void {
  getNotifications()?.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidChannels(
  Notifications: typeof NotificationsModule,
): Promise<void> {
  // Android 13+ only shows the permission prompt once a channel exists.
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: "Cleanup reminders",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationChannelAsync(ACTIVITY_CHANNEL_ID, {
    name: "Report and campaign updates",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

// Asks for permission if needed. Returns false when notifications can't be shown.
export async function requestNotificationPermission(): Promise<boolean> {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  await ensureAndroidChannels(Notifications);

  let permissions = await Notifications.getPermissionsAsync();
  if (!permissions.granted && permissions.canAskAgain) {
    permissions = await Notifications.requestPermissionsAsync();
  }
  return permissions.granted;
}

async function hasNotificationPermission(): Promise<boolean> {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  await ensureAndroidChannels(Notifications);
  return (await Notifications.getPermissionsAsync()).granted;
}

// Shows a notification right away for an update to the user's reports or pledges.
export async function showActivityAlert(title: string): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications || !(await hasNotificationPermission())) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: "CleanMyStreet", body: title },
    trigger: { channelId: ACTIVITY_CHANNEL_ID },
  });
}

async function scheduleReminder(
  Notifications: typeof NotificationsModule,
): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: {
      title: "Cleanup day",
      body: "See which dumping sites near you need a hand this weekend.",
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      channelId: REMINDER_CHANNEL_ID,
      weekday: SATURDAY,
      hour: 8,
      minute: 0,
    },
  });
}

// Asks for permission if needed. Returns false when reminders can't be shown.
export async function enableCleanupReminders(): Promise<boolean> {
  const Notifications = getNotifications();
  if (!Notifications || !(await requestNotificationPermission())) return false;
  await scheduleReminder(Notifications);
  return true;
}

export async function disableCleanupReminders(): Promise<void> {
  await getNotifications()?.cancelScheduledNotificationAsync(REMINDER_ID);
}

// Matches this device's schedule to the saved preference without prompting,
// e.g. after signing in on a new device or signing out.
export async function syncCleanupReminders(enabled: boolean): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications) return;
  if (enabled && (await hasNotificationPermission())) {
    await scheduleReminder(Notifications);
  } else {
    await disableCleanupReminders();
  }
}

let registeredPushToken: string | null = null;

function easProjectId(): string | undefined {
  const fromExpoConfig = Constants.expoConfig?.extra?.eas?.projectId;
  return typeof fromExpoConfig === "string"
    ? fromExpoConfig
    : Constants.easConfig?.projectId;
}

// Saves this device's push token for the user, without prompting. Returns
// false when push isn't available (web, simulators, no permission, Expo Go).
export async function registerPushToken(userId: string): Promise<boolean> {
  const Notifications = getNotifications();
  if (!Notifications || !(await hasNotificationPermission())) return false;
  const projectId = easProjectId();
  if (!projectId) return false;
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await setDoc(doc(db, "users", userId, "pushTokens", token), {
      token,
      platform: Platform.OS === "ios" ? "ios" : "android",
      updatedAt: serverTimestamp(),
    });
    registeredPushToken = token;
    return true;
  } catch (error) {
    // Push needs a development or store build on a real device.
    console.warn("Push notifications are unavailable on this device.", error);
    return false;
  }
}

// Forgets this device's token, e.g. before signing out, so the next person to
// use the device doesn't get the previous user's notifications.
export async function unregisterPushToken(userId: string): Promise<void> {
  if (!registeredPushToken) return;
  const token = registeredPushToken;
  registeredPushToken = null;
  await deleteDoc(doc(db, "users", userId, "pushTokens", token));
}

// Calls onOpen with the in-app path a tapped notification points at.
export function addNotificationTapListener(
  onOpen: (path: string) => void,
): () => void {
  const Notifications = getNotifications();
  if (!Notifications) return () => {};
  const subscription = Notifications.addNotificationResponseReceivedListener(
    (response) => {
      const url = response.notification.request.content.data?.url;
      if (typeof url === "string" && url.startsWith("/")) onOpen(url);
    },
  );
  return () => subscription.remove();
}
