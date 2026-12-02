import { useRouter } from "expo-router";
import { JSX } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { feedColors as colors } from "../constants/feedColors";
import {
  LEGAL_DOCUMENTS,
  LEGAL_EFFECTIVE_DATE,
  type LegalDocumentId,
} from "../constants/legal";

// Shows the privacy policy or the terms of service. Reachable signed in and
// signed out, so people can read them before creating an account.
export default function Legal({
  documentId,
}: {
  documentId: LegalDocumentId;
}): JSX.Element {
  const router = useRouter();
  const legalDocument = LEGAL_DOCUMENTS[documentId];
  const otherId: LegalDocumentId = documentId === "privacy" ? "terms" : "privacy";

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
        >
          <Text style={styles.backIcon}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">
          {legalDocument.title}
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.effective}>Effective {LEGAL_EFFECTIVE_DATE}</Text>
        <Text style={styles.summary}>{legalDocument.summary}</Text>
        {legalDocument.sections.map((section) => (
          <View key={section.heading} style={styles.section}>
            <Text style={styles.heading} accessibilityRole="header">
              {section.heading}
            </Text>
            {section.paragraphs.map((paragraph) => (
              <Text key={paragraph} style={styles.paragraph}>
                {paragraph}
              </Text>
            ))}
          </View>
        ))}
        <Pressable
          onPress={() =>
            router.replace({ pathname: "/legal", params: { doc: otherId } })
          }
          accessibilityRole="link"
          style={styles.otherLink}
        >
          <Text style={styles.otherLinkText}>
            Read the {LEGAL_DOCUMENTS[otherId].title}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    height: 56,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 14,
  },
  backIcon: { color: colors.ink, fontSize: 32, lineHeight: 32 },
  headerTitle: { color: colors.ink, fontSize: 16, fontWeight: "700" },
  content: { padding: 20, paddingBottom: 40 },
  effective: { color: colors.muted, fontSize: 12, marginBottom: 8 },
  summary: { color: colors.ink, fontSize: 14, lineHeight: 21, marginBottom: 8 },
  section: { marginTop: 18 },
  heading: { color: colors.green, fontSize: 15, fontWeight: "700", marginBottom: 6 },
  paragraph: { color: colors.ink, fontSize: 13, lineHeight: 20, marginBottom: 8 },
  otherLink: { marginTop: 24, paddingVertical: 10 },
  otherLinkText: { color: colors.green, fontSize: 14, fontWeight: "700" },
});
