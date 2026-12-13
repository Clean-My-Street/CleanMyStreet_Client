import {
  faBookmark,
  faClock,
  faCreditCard,
  faGear,
  faHome,
  faNewspaper,
  faRightFromBracket,
  faShieldHalved,
  faUserShield,
  faUsers
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-native-fontawesome";
import { router } from "expo-router";
import { JSX, useEffect, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ProfileNavButton } from "../components/ProfileNavButton";
import { subscribeIsAdmin } from "../services/adminService";
import {
  logoutUser,
  refreshEmailVerified,
  resendVerificationEmail,
} from "../services/authService";
import { auth } from "../services/firebase";
type ProfileRowProps = {
  icon: typeof faClock;
  label: string;
  onPress?: () => void;
};

export default function Profile(): JSX.Element {
  const user = auth.currentUser;
  const profileName =
    user?.displayName?.trim() || user?.email?.split("@")[0] || "User";
  const profileEmail = user?.email || "No email available";
  const [isEmailVerified, setIsEmailVerified] = useState(
    user?.emailVerified ?? false,
  );
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSendingVerification, setIsSendingVerification] = useState(false);

  useEffect(() => {
    if (!user) return;
    // Pick up a link opened since the app last refreshed the session.
    refreshEmailVerified()
      .then(setIsEmailVerified)
      .catch(() => undefined);
    return subscribeIsAdmin(user.uid, setIsAdmin);
  }, [user]);

  async function handleResendVerification() {
    setIsSendingVerification(true);
    try {
      await resendVerificationEmail();
      Alert.alert(
        "Verification email sent",
        `Open the link we sent to ${profileEmail}, then come back and tap "I've verified".`,
      );
    } catch (error) {
      Alert.alert(
        "Could not send the email",
        error instanceof Error && error.message.includes("too-many-requests")
          ? "Please wait a few minutes before asking for another email."
          : "Please try again.",
      );
    } finally {
      setIsSendingVerification(false);
    }
  }

  async function handleCheckVerification() {
    const verified = await refreshEmailVerified().catch(() => false);
    setIsEmailVerified(verified);
    if (!verified) {
      Alert.alert(
        "Not verified yet",
        "Open the link in the email we sent, then try again.",
      );
    }
  }
  const avatarInitials =
    profileName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "U";
  async function handleLogout() {
    try {
      await logoutUser();
    } catch (error) {
      Alert.alert(
        "Could not log out",
        error instanceof Error ? error.message : "Please try again.",
      );
    }
  }
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Pressable onPress={() => router.back()}>
              <Text style={styles.backIcon}>‹</Text>
            </Pressable>

            <View style={styles.logoMark}>
              <Image
                source={require("../../assets/images/cleanmystreet.png")}
                style={styles.logo}
              />
            </View>

            <Text style={styles.headerTitle}>Profile</Text>
          </View>

          <View style={styles.profileSummary}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{avatarInitials}</Text>
            </View>
            <View style={styles.profileDetails}>
              <Text style={styles.profileName}>{profileName}</Text>
              <Text style={styles.profileEmail}>{profileEmail}</Text>
            </View>
            <Pressable
              style={styles.editButton}
              onPress={() => router.push("/editprofile")}
              accessibilityLabel="Edit profile"
            >
              <Text style={styles.editButtonText}>Edit Profile</Text>
            </Pressable>
          </View>

          {isEmailVerified ? (
            <View
              style={styles.verifiedBadge}
              accessibilityLabel="Email address verified"
            >
              <Text style={styles.verifiedBadgeText}>✓</Text>
            </View>
          ) : (
            <View style={styles.verifyBanner}>
              <Text style={styles.verifyTitle}>Verify your email address</Text>
              <Text style={styles.verifyText}>
                Confirm {profileEmail} so we can reach you about your reports,
                payments and account.
              </Text>
              <View style={styles.verifyActions}>
                <Pressable
                  style={styles.verifyButton}
                  onPress={handleResendVerification}
                  disabled={isSendingVerification}
                  accessibilityRole="button"
                >
                  <Text style={styles.verifyButtonText}>
                    {isSendingVerification ? "Sending..." : "Send link"}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.verifyButtonSecondary}
                  onPress={handleCheckVerification}
                  accessibilityRole="button"
                >
                  <Text style={styles.verifyButtonSecondaryText}>
                    I've verified
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {isAdmin && (
            <ProfileSection title="Moderation">
              <ProfileRow
                icon={faUserShield}
                label="Moderator tools"
                onPress={() => router.push("/admin")}
              />
            </ProfileSection>
          )}

          <ProfileSection title="Account">
            <ProfileRow
              icon={faClock}
              label="My Activity"
              onPress={() => router.push("/myactivity")}
            />
            <ProfileRow
              icon={faBookmark}
              label="Saved Items"
              onPress={() => router.push("/saveditems")}
            />
            <ProfileRow
              icon={faCreditCard}
              label="Payment Methods"
              onPress={() => router.push("/paymentmethods")}
            />
          </ProfileSection>

          <ProfileSection title="Settings">
            <ProfileRow
              icon={faGear}
              label="Settings"
              onPress={() => router.push("/settings")}
            />
            <ProfileRow
              icon={faShieldHalved}
              label="Privacy & Security"
              onPress={() => router.push("/privacysecurity")}
            />
          </ProfileSection>

          <ProfileRow
            icon={faRightFromBracket}
            label="Log out"
            onPress={handleLogout}
          />
        </ScrollView>

        <View style={styles.bottomNav}>
          <Pressable
            onPress={() => router.push("/home")}
            accessibilityLabel="Go to Home"
          >
            <FontAwesomeIcon icon={faHome} size={20} color="#124A2A" />
          </Pressable>
          <Pressable
            onPress={() => router.push("/news")}
            accessibilityLabel="View News"
          >
            <FontAwesomeIcon icon={faNewspaper} size={20} color="#124A2A" />
          </Pressable>

          <Pressable
            style={styles.addButton}
            onPress={() => router.push("/reportdumping")}
          >
            <Text style={styles.addButtonText}>+</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/community")}
            accessibilityLabel="Open community messages"
          >
            <FontAwesomeIcon icon={faUsers} size={20} color="#124A2A" />
          </Pressable>
          <ProfileNavButton />
        </View>
      </View>
    </SafeAreaView>
  );
}

function ProfileSection({
  title,
  children,
}: {
  title: string;
  children: JSX.Element | JSX.Element[];
}): JSX.Element {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.rowGroup}>{children}</View>
    </View>
  );
}

function ProfileRow({ icon, label, onPress }: ProfileRowProps): JSX.Element {
  return (
    <Pressable
      style={styles.profileRow}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.rowIcon}>
        <FontAwesomeIcon icon={icon} size={13} color="#17201A" />
      </View>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { paddingHorizontal: 16, paddingBottom: 24 },
  header: { height: 52, flexDirection: "row", alignItems: "center" },
  backIcon: {
    color: "#17201A",
    fontSize: 32,
    lineHeight: 32,
    marginRight: 8,
  },
  logoMark: {
    width: 25,
    height: 25,
    borderRadius: 13,
    backgroundColor: "#36B86B",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 13,
  },
  logoText: { color: "#FFFFFF", fontSize: 8, fontWeight: "800" },
  logo: { width: 25, height: 25, resizeMode: "contain" },

  headerTitle: { color: "#17201A", fontSize: 12, marginLeft: 7 },
  profileSummary: { flexDirection: "row", alignItems: "center", marginTop: 16 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#D8E9DC",
    borderWidth: 1,
    borderColor: "#36B86B",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#176A39", fontSize: 13, fontWeight: "700" },
  profileDetails: { marginLeft: 12, flex: 1 },
  profileName: { color: "#17201A", fontSize: 13, fontWeight: "600" },
  profileEmail: { color: "#68706A", fontSize: 8, marginTop: 3 },
  editButton: {
    backgroundColor: "#F0F1F0",
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  editButtonText: { color: "#17201A", fontSize: 8, fontWeight: "600" },
  verifiedBadge: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#36B86B",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 34,
    marginTop: -5,
  },
  verifiedBadgeText: { color: "#FFFFFF", fontSize: 8, fontWeight: "800" },
  verifyBanner: {
    marginTop: 16,
    borderRadius: 10,
    backgroundColor: "#FFF6E0",
    padding: 12,
  },
  verifyTitle: { color: "#17201A", fontSize: 12, fontWeight: "700" },
  verifyText: { color: "#5C5136", fontSize: 11, lineHeight: 15, marginTop: 4 },
  verifyActions: { flexDirection: "row", gap: 8, marginTop: 10 },
  verifyButton: {
    backgroundColor: "#36B86B",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  verifyButtonText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  verifyButtonSecondary: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  verifyButtonSecondaryText: { color: "#17201A", fontSize: 11, fontWeight: "600" },
  section: { marginTop: 25 },
  sectionTitle: { color: "#17201A", fontSize: 12, marginBottom: 8 },
  rowGroup: { borderTopWidth: 1, borderTopColor: "#F0F1F0" },
  profileRow: {
    minHeight: 54,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F1F0",
    flexDirection: "row",
    alignItems: "center",
  },
  rowIcon: {
    width: 27,
    height: 27,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#17201A",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  rowLabel: { color: "#39433C", fontSize: 11, marginLeft: 12 },
  chevron: {
    color: "#17201A",
    fontSize: 22,
    fontWeight: "300",
    marginLeft: "auto",
  },
  bottomNav: {
    minHeight: 68,
    borderTopWidth: 1,
    borderTopColor: "#E8E8E8",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 10,
  },
  addButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: "#68706A",
    alignItems: "center",
    justifyContent: "center",
  },
  addButtonText: {
    color: "#17201A",
    fontSize: 28,
    fontWeight: "300",
    lineHeight: 30,
  },

 profileNavButton: {
  width: 36,
  height: 36,
  alignItems: 'center',
  justifyContent: 'center',
},

profileNavImage: {
  width: 28,
  height: 28,
  borderRadius: 14,
  borderWidth: 1,
  borderColor: '#36B86B',
},
});