import * as ExpoLocation from "expo-location";
import { useEffect, useState } from "react";
import { auth } from "../services/firebase";
import { subscribeUserPreferences } from "../services/userPreferencesService";
import type { Coordinates } from "../utils/distance";

export type DeviceLocationState = {
  location: Coordinates | null;
  // "denied" covers a refused permission, a failed GPS fix, and the user
  // turning off Location services in Settings.
  status: "loading" | "ready" | "denied";
};

// The device's current position, used to show how far away sites are.
// Respects the "Location services" setting: when it is off, the location is
// never read and permission is never requested. Otherwise asks for
// foreground permission if it hasn't been answered yet.
export function useDeviceLocation(): DeviceLocationState {
  const [state, setState] = useState<DeviceLocationState>({
    location: null,
    status: "loading",
  });
  const [isEnabled, setIsEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    if (!userId) {
      setIsEnabled(true);
      return;
    }
    return subscribeUserPreferences(
      userId,
      (preferences) => setIsEnabled(preferences.locationServices),
      // If preferences can't load, fall back to the permission prompt alone.
      () => setIsEnabled(true),
    );
  }, []);

  useEffect(() => {
    if (isEnabled === null) return;
    if (!isEnabled) {
      setState({ location: null, status: "denied" });
      return;
    }
    let isActive = true;

    const resolve = async () => {
      try {
        let permission = await ExpoLocation.getForegroundPermissionsAsync();
        if (permission.status !== "granted" && permission.canAskAgain) {
          permission = await ExpoLocation.requestForegroundPermissionsAsync();
        }
        if (permission.status !== "granted") {
          if (isActive) setState({ location: null, status: "denied" });
          return;
        }

        const position =
          (await ExpoLocation.getLastKnownPositionAsync()) ??
          (await ExpoLocation.getCurrentPositionAsync({
            accuracy: ExpoLocation.Accuracy.Balanced,
          }));
        if (isActive) {
          setState({
            location: {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
            },
            status: "ready",
          });
        }
      } catch (error) {
        console.warn("Could not get the device location.", error);
        if (isActive) setState({ location: null, status: "denied" });
      }
    };

    setState({ location: null, status: "loading" });
    void resolve();
    return () => {
      isActive = false;
    };
  }, [isEnabled]);

  return state;
}
