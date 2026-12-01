import { useRouter } from "expo-router";
import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { JSX, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { LEGAL_EFFECTIVE_DATE, LEGAL_VERSION } from "../constants/legal";
import { auth, db } from "../services/firebase";

// Tells a signed-in user when the privacy policy or terms changed since they
// last agreed, as the policy promises, and records their agreement.
export function LegalUpdateBanner(): JSX.Element | null {
  const router = useRouter();
  const userId = auth.currentUser?.uid;
  const [acceptedVersion, setAcceptedVersion] = useState<string | null | undefined>(
    undefined,
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    return onSnapshot(
      doc(db, "users", userId),
      (snapshot) => {
        const version = snapshot.get("termsVersion");
        setAcceptedVersion(typeof version === "string" ? version : null);
      },
      () => setAcceptedVersion(undefined),
    );
  }, [userId]);

  // Hidden while loading, and for accounts already on the current version.
  if (!userId || acceptedVersion === undefined || acceptedVersion === LEGAL_VERSION) {
    return null;
  }

  const accept = async () => {
    setIsSaving(true);
    try {
      await setDoc(
        doc(db, "users", userId),
        {
          uid: userId,
          termsVersion: LEGAL_VERSION,
          termsAcceptedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch {
      Alert.alert("Could not save", "Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View style={styles.banner} accessibilityRole="summary">
      <Text style={styles.title}>We've updated our terms</Text>
      <Text style={styles.text}>
        Our Privacy Policy and Terms of Service changed on {LEGAL_EFFECTIVE_DATE}.
        Please take a look; by continuing to use CleanMyStreet you agree to them.
      </Text>
      <View style={styles.actions}>
        <Pressable
          onPress={() => router.push({ pathname: "/legal", params: { doc: "privacy" } })}
          accessibilityRole="link"
        >
          <Text style={styles.link}>Privacy Policy</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push({ pathname: "/legal", params: { doc: "terms" } })}
          accessibilityRole="link"
        >
          <Text style={styles.link}>Terms</Text>
        </Pressable>
        <Pressable
          style={styles.button}
          onPress={accept}
          disabled={isSaving}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>{isSaving ? "Saving..." : "OK"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: "#EAF6EE",
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
  },
  title: { color: "#124A2A", fontSize: 13, fontWeight: "700" },
  text: { color: "#39433C", fontSize: 12, lineHeight: 17, marginTop: 4 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 10,
  },
  link: { color: "#176A39", fontSize: 12, fontWeight: "600" },
  button: {
    marginLeft: "auto",
    backgroundColor: "#36B86B",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  buttonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
});
