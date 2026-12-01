import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";

export type UserPreferences = {
  activityAlerts: boolean;
  cleanupReminders: boolean;
  // Use the device's location to sort and measure nearby sites.
  locationServices: boolean;
  // Show the user's name on their community posts and comments; when off
  // they appear as "Community member" (applied by the server).
  publicProfile: boolean;
};

export type UserPreferenceKey = keyof UserPreferences;

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  // Local notifications are off until the user opts in, since they need permission.
  activityAlerts: false,
  cleanupReminders: false,
  // On by default: the operating system still asks for location permission
  // before anything is read.
  locationServices: true,
  publicProfile: true,
};

export function subscribeUserPreferences(
  userId: string,
  onPreferences: (preferences: UserPreferences) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, "users", userId),
    (snapshot) => {
      const stored = snapshot.data()?.preferences;
      const preferences = { ...DEFAULT_USER_PREFERENCES };

      if (typeof stored === "object" && stored !== null) {
        for (const key of Object.keys(DEFAULT_USER_PREFERENCES) as UserPreferenceKey[]) {
          if (typeof stored[key] === "boolean") {
            preferences[key] = stored[key];
          }
        }
      }

      onPreferences(preferences);
    },
    (error) => onError(error),
  );
}

export async function saveUserPreference(
  userId: string,
  key: UserPreferenceKey,
  value: boolean,
): Promise<void> {
  await setDoc(
    doc(db, "users", userId),
    {
      uid: userId,
      preferences: { [key]: value },
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}
