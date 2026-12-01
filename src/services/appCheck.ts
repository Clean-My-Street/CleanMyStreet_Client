import {
  getToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";
import { Platform } from "react-native";
import { app } from "./firebase";

// Firebase App Check proves requests come from the real CleanMyStreet app.
// The API verifies the X-Firebase-AppCheck header whenever it is sent, and
// requires it once ENFORCE_APP_CHECK=true is set for the functions.
//
// Web: set EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY to a reCAPTCHA Enterprise
// key registered for the web app in Firebase console › App Check.
// iOS/Android: the Firebase JS SDK has no device attestation provider; that
// needs @react-native-firebase/app-check with the project's
// google-services.json and GoogleService-Info.plist. Until then native
// requests are sent without a token, so keep enforcement off.
const siteKey = process.env.EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY?.trim();

let appCheck: AppCheck | null = null;

if (Platform.OS === "web" && siteKey) {
  try {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (error) {
    console.warn("App Check could not start.", error);
  }
}

// The current App Check token, or null when App Check isn't set up here.
export async function getAppCheckToken(): Promise<string | null> {
  if (!appCheck) return null;
  try {
    return (await getToken(appCheck, false)).token;
  } catch (error) {
    console.warn("Could not get an App Check token.", error);
    return null;
  }
}
