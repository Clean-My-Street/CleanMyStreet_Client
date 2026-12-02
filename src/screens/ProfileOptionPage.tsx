import {
	faBookmark,
	faBuildingColumns,
	faCheck,
	faCreditCard,
	faHeart,
	faHome,
	faLeaf,
	faNewspaper,
	faShieldHalved,
	faUsers,
	faXmark
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-native-fontawesome";
import { useRouter } from "expo-router";
import { JSX, useEffect, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Image,
	Modal,
	Pressable,
	ScrollView,
	StyleSheet,
	Switch,
	Text,
	TextInput,
	View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ProfileNavButton } from "../components/ProfileNavButton";
import { useSavedItems } from "../hooks/useSavedItems";
import {
  areLocalNotificationsSupported,
  disableCleanupReminders,
  enableCleanupReminders,
  requestNotificationPermission,
} from "../services/localNotificationService";
import {
  subscribeUserActivity,
  type UserActivity,
} from "../services/activityService";
import { getApiErrorMessage, toggleBlockUser } from "../services/api";
import { deleteAccount } from "../services/authService";
import {
  subscribeBlockedUsers,
  type BlockedUser,
} from "../services/communityService";
import { auth } from "../services/firebase";
import {
  paymentStatusLabel,
  subscribeRecentPayments,
  type Payment,
} from "../services/paymentService";
import { formatRelativeTime } from "../utils/formatRelativeTime";
import type { SavedItem } from "../services/savedItemsService";
import {
  DEFAULT_USER_PREFERENCES,
  saveUserPreference,
  subscribeUserPreferences,
  type UserPreferenceKey,
  type UserPreferences,
} from "../services/userPreferencesService";

export type ProfileOption =
  | "activity"
  | "saved"
  | "payments"
  | "settings"
  | "privacy";

type ProfileOptionPageProps = {
  option: ProfileOption;
};

const optionTitles: Record<ProfileOption, string> = {
  activity: "My Activity",
  saved: "Saved Items",
  payments: "Payment Methods",
  settings: "Settings",
  privacy: "Privacy & Security",
};

export default function ProfileOptionPage({
  option,
}: ProfileOptionPageProps): JSX.Element {
  const router = useRouter();
  const userId = auth.currentUser?.uid;
  const savedItemsState = useSavedItems();
  const [preferences, setPreferences] = useState<UserPreferences>(
    DEFAULT_USER_PREFERENCES,
  );
  const [isLoadingPreferences, setIsLoadingPreferences] = useState(true);
  const [preferencesError, setPreferencesError] = useState<string | null>(null);
  const [savingPreference, setSavingPreference] =
    useState<UserPreferenceKey | null>(null);
  const [preferencesRetry, setPreferencesRetry] = useState(0);

  useEffect(() => {
    if (!userId) {
      setIsLoadingPreferences(false);
      setPreferencesError("Sign in to load and save your preferences.");
      return;
    }

    setIsLoadingPreferences(true);
    setPreferencesError(null);
    return subscribeUserPreferences(
      userId,
      (nextPreferences) => {
        setPreferences(nextPreferences);
        setIsLoadingPreferences(false);
      },
      (error) => {
        setPreferencesError(error.message);
        setIsLoadingPreferences(false);
      },
    );
  }, [preferencesRetry, userId]);

  const updatePreference = async (
    key: UserPreferenceKey,
    value: boolean,
  ): Promise<void> => {
    if (!userId || savingPreference) return;
    const previousPreferences = preferences;
    setPreferences((current) => ({ ...current, [key]: value }));
    setSavingPreference(key);
    try {
      const needsPermission =
        key === "activityAlerts" || key === "cleanupReminders";
      if (needsPermission && value) {
        const isEnabled =
          key === "cleanupReminders"
            ? await enableCleanupReminders()
            : await requestNotificationPermission();
        if (!isEnabled) {
          setPreferences(previousPreferences);
          Alert.alert(
            "Notifications unavailable",
            areLocalNotificationsSupported()
              ? "Allow notifications for CleanMyStreet in your device settings to turn this on."
              : "Notifications aren't available in this version of the app. Use the installed CleanMyStreet app (a development or store build).",
          );
          return;
        }
      } else if (key === "cleanupReminders") {
        await disableCleanupReminders();
      }
      await saveUserPreference(userId, key, value);
    } catch (error) {
      setPreferences(previousPreferences);
      Alert.alert(
        "Preference not saved",
        error instanceof Error
          ? error.message
          : "Please check your connection and try again.",
      );
    } finally {
      setSavingPreference(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Pressable
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back to profile"
          >
            <Text style={styles.backIcon}>‹</Text>
          </Pressable>
          <Image
            source={require("../../assets/images/cleanmystreet.png")}
            style={styles.logo}
          />
          <Text style={styles.headerTitle}>{optionTitles[option]}</Text>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {option === "activity" && <ActivityContent userId={userId} />}
          {option === "saved" && (
            <SavedContent
              items={savedItemsState.items}
              isLoading={savedItemsState.isLoading}
              error={savedItemsState.error}
              retry={savedItemsState.retry}
              removeItem={(item) =>
                void savedItemsState.toggleSavedItem(item)
              }
            />
          )}
          {option === "payments" && (
            <PaymentContent userId={userId} />
          )}
          {option === "settings" && (
            <SettingsContent
              preferences={preferences}
              updatePreference={updatePreference}
              disabled={isLoadingPreferences || savingPreference !== null}
              loading={isLoadingPreferences}
              error={preferencesError}
              retry={() => setPreferencesRetry((count) => count + 1)}
            />
          )}
          {option === "privacy" && (
            <PrivacyContent
              userId={userId}
              preferences={preferences}
              updatePreference={updatePreference}
              disabled={isLoadingPreferences || savingPreference !== null}
              loading={isLoadingPreferences}
              error={preferencesError}
              retry={() => setPreferencesRetry((count) => count + 1)}
            />
          )}
        </ScrollView>

        <BottomNavigation />
      </View>
    </SafeAreaView>
  );
}

function ActivityContent({ userId }: { userId?: string }): JSX.Element {
  const [activity, setActivity] = useState<UserActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!userId) {
      setError("Sign in to see your activity.");
      return;
    }
    setActivity(null);
    setError(null);
    return subscribeUserActivity(userId, setActivity, (loadError) =>
      setError(loadError.message),
    );
  }, [retryCount, userId]);

  return (
    <>
      <IntroCard
        icon={faLeaf}
        title="Your community impact"
        text="A record of the sites you’ve reported, your pledges and your posts."
      />
      <View style={styles.statsRow}>
        <StatCard
          value={activity ? String(activity.reportCount) : "–"}
          label="Sites reported"
        />
        <StatCard
          value={
            activity ? `R${activity.pledgeTotal.toLocaleString("en-ZA")}` : "–"
          }
          label="Pledged"
        />
        <StatCard
          value={activity ? String(activity.postCount) : "–"}
          label="Posts shared"
        />
      </View>
      <Text style={styles.sectionTitle}>Recent activity</Text>
      {!activity && !error && (
        <Text style={styles.helperText}>Loading your activity...</Text>
      )}
      {error && (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>Could not load your activity</Text>
          <Text style={styles.emptyText}>{error}</Text>
          {userId && (
            <Pressable
              onPress={() => setRetryCount((count) => count + 1)}
              style={styles.retryButton}
            >
              <Text style={styles.outlineButtonText}>Try again</Text>
            </Pressable>
          )}
        </View>
      )}
      {activity?.items.map((item) => (
        <ActivityRow
          key={item.id}
          title={item.title}
          detail={item.detail}
          date={formatRelativeTime(item.date)}
          status={item.status}
        />
      ))}
      {activity && activity.items.length === 0 && (
        <EmptyState
          title="No activity yet"
          text="Report a dumping site, pledge to a campaign or post in Community and it will show up here."
        />
      )}
    </>
  );
}

function SavedContent({
  items,
  isLoading,
  error,
  retry,
  removeItem,
}: {
  items: SavedItem[];
  isLoading: boolean;
  error: string | null;
  retry: () => void;
  removeItem: (item: SavedItem) => void;
}): JSX.Element {
  return (
    <>
      <IntroCard
        icon={faBookmark}
        title="Your saved items"
        text="Keep useful cleanup sites and campaigns close at hand."
      />
      <Text style={styles.sectionTitle}>Saved for later</Text>
      {isLoading && (
        <Text style={styles.helperText}>Loading your saved items...</Text>
      )}
      {!isLoading && error && (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>Could not load saved items</Text>
          <Text style={styles.emptyText}>{error}</Text>
          <Pressable onPress={retry} style={styles.retryButton}>
            <Text style={styles.outlineButtonText}>Try again</Text>
          </Pressable>
        </View>
      )}
      {!isLoading &&
        !error &&
        items.map((item) => (
          <SavedCard
            key={item.id}
            title={item.title}
            detail={item.detail}
            tag={item.type === "site" ? "Cleanup site" : "Campaign"}
            remove={() => removeItem(item)}
          />
        ))}
      {!isLoading && !error && items.length === 0 && (
        <EmptyState
          title="Nothing saved yet"
          text="Save a cleanup site or campaign and it will appear here."
        />
      )}
    </>
  );
}

function PaymentContent({ userId }: { userId?: string }): JSX.Element {
  const router = useRouter();
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!userId) {
      setError("Sign in to see your payments.");
      return;
    }
    setPayments(null);
    setError(null);
    return subscribeRecentPayments(userId, setPayments, (loadError) =>
      setError(loadError.message),
    );
  }, [retryCount, userId]);

  return (
    <>
      <IntroCard
        icon={faCreditCard}
        title="Payment methods"
        text="Support community campaigns by paying straight from your bank with Ozow."
      />
      <Text style={styles.sectionTitle}>Available method</Text>
      <PaymentCard
        icon={faBuildingColumns}
        title="Ozow instant EFT"
        detail="Pay from your bank app. No card or sign-up needed."
        badge="Default"
        selected
        onPress={() => undefined}
      />
      <Text style={styles.helperTextLeft}>
        Works with Absa, Capitec, FNB, Nedbank, Standard Bank, Investec,
        TymeBank, Discovery Bank and more.
      </Text>

      <Text style={styles.sectionTitle}>How it works</Text>
      <View style={styles.stepsCard}>
        {OZOW_STEPS.map((step, index) => (
          <View key={step.title} style={styles.stepRow}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{index + 1}</Text>
            </View>
            <View style={styles.listCopy}>
              <Text style={styles.cardTitle}>{step.title}</Text>
              <Text style={styles.cardDetail}>{step.detail}</Text>
            </View>
          </View>
        ))}
      </View>

      <Text style={styles.sectionTitle}>Recent payments</Text>
      {error ? (
        <View style={styles.preferenceError}>
          <Text style={styles.cardDetail}>{error}</Text>
          {userId && (
            <Pressable
              onPress={() => setRetryCount((count) => count + 1)}
              accessibilityRole="button"
            >
              <Text style={styles.outlineButtonText}>Try again</Text>
            </Pressable>
          )}
        </View>
      ) : payments === null ? (
        <Text style={styles.helperTextLeft}>Loading payments…</Text>
      ) : payments.length === 0 ? (
        <Text style={styles.helperTextLeft}>
          No payments yet. Payments you make with Ozow will appear here.
        </Text>
      ) : (
        payments.map((payment) => (
          <Pressable
            key={payment.id}
            style={styles.listCard}
            onPress={() =>
              router.push({
                pathname: "/paymentresult",
                params: { paymentId: payment.id },
              })
            }
            accessibilityRole="button"
            accessibilityLabel={`R${payment.amount} to ${payment.campaignTitle}, ${paymentStatusLabel(payment.status)}`}
          >
            <View style={styles.activityIcon}>
              <FontAwesomeIcon
                icon={faBuildingColumns}
                size={13}
                color={colors.green}
              />
            </View>
            <View style={styles.listCopy}>
              <View style={styles.titleDateRow}>
                <Text style={styles.cardTitle}>
                  R{payment.amount.toLocaleString("en-ZA")} ·{" "}
                  {payment.campaignTitle}
                </Text>
                <Text style={styles.dateText}>
                  {payment.createdAt
                    ? formatRelativeTime(payment.createdAt)
                    : ""}
                </Text>
              </View>
              <Text
                style={[
                  styles.statusText,
                  (payment.status === "failed" ||
                    payment.status === "cancelled") &&
                    styles.statusTextMuted,
                ]}
              >
                {paymentStatusLabel(payment.status)}
                {payment.isTest ? " · Test" : ""}
              </Text>
            </View>
          </Pressable>
        ))
      )}
      <Text style={styles.helperText}>
        Payments are processed securely by Ozow. CleanMyStreet never sees or
        stores your bank login details.
      </Text>
    </>
  );
}

const OZOW_STEPS = [
  {
    title: "Choose an amount",
    detail: "Open a campaign and pick how much to give.",
  },
  {
    title: "Pay with Ozow",
    detail: "Select your bank and approve the payment in your banking app.",
  },
  {
    title: "Done",
    detail: "Your contribution counts towards the campaign straight away.",
  },
];

function SettingsContent({
  preferences,
  updatePreference,
  disabled,
  loading,
  error,
  retry,
}: {
  preferences: UserPreferences;
  updatePreference: (key: UserPreferenceKey, value: boolean) => void;
  disabled: boolean;
  loading: boolean;
  error: string | null;
  retry: () => void;
}): JSX.Element {
  return (
    <>
      <IntroCard
        icon={faHeart}
        title="Make the app work for you"
        text="Manage how CleanMyStreet keeps you informed and supports your community work."
      />
      <Text style={styles.sectionTitle}>Notifications</Text>
      {loading && <Text style={styles.helperText}>Loading preferences...</Text>}
      {error && (
        <View style={styles.preferenceError}>
          <Text style={styles.preferenceDetail}>{error}</Text>
          <Pressable onPress={retry} accessibilityRole="button">
            <Text style={styles.outlineButtonText}>Try again</Text>
          </Pressable>
        </View>
      )}
      <PreferenceRow
        title="Report and campaign alerts"
        detail="Notify me on this device when my reports or pledges are updated"
        value={preferences.activityAlerts}
        onChange={(value) => updatePreference("activityAlerts", value)}
        disabled={disabled || Boolean(error)}
      />
      <PreferenceRow
        title="Cleanup reminders"
        detail="A Saturday-morning reminder to check sites near you"
        value={preferences.cleanupReminders}
        onChange={(value) => updatePreference("cleanupReminders", value)}
        disabled={disabled || Boolean(error)}
      />
      <Text style={styles.sectionTitle}>App preferences</Text>
      <PreferenceRow
        title="Location services"
        detail="Use your location to show nearby cleanup sites"
        value={preferences.locationServices}
        onChange={(value) => updatePreference("locationServices", value)}
        disabled={disabled || Boolean(error)}
      />
      <Pressable
        style={styles.preferenceRow}
        onPress={() =>
          Alert.alert("Language", "The app currently uses English.")
        }
        accessibilityRole="button"
      >
        <View style={styles.preferenceCopy}>
          <Text style={styles.preferenceTitle}>Language</Text>
          <Text style={styles.preferenceDetail}>English</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
    </>
  );
}

function PrivacyContent({
  userId,
  preferences,
  updatePreference,
  disabled,
  loading,
  error,
  retry,
}: {
  userId?: string;
  preferences: UserPreferences;
  updatePreference: (key: UserPreferenceKey, value: boolean) => void;
  disabled: boolean;
  loading: boolean;
  error: string | null;
  retry: () => void;
}): JSX.Element {
  const router = useRouter();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  return (
    <>
      <IntroCard
        icon={faShieldHalved}
        title="You’re in control"
        text="Choose what you share and strengthen the security of your account."
      />
      <Text style={styles.sectionTitle}>Privacy</Text>
      {loading && <Text style={styles.helperText}>Loading preferences...</Text>}
      {error && (
        <View style={styles.preferenceError}>
          <Text style={styles.preferenceDetail}>{error}</Text>
          <Pressable onPress={retry} accessibilityRole="button">
            <Text style={styles.outlineButtonText}>Try again</Text>
          </Pressable>
        </View>
      )}
      <PreferenceRow
        title="Public profile"
        detail="Allow community members to find your profile"
        value={preferences.publicProfile}
        onChange={(value) => updatePreference("publicProfile", value)}
        disabled={disabled || Boolean(error)}
      />
      <PreferenceRow
        title="Share activity"
        detail="Show your cleanup activity on your profile"
        value={preferences.activitySharing}
        onChange={(value) => updatePreference("activitySharing", value)}
        disabled={disabled || Boolean(error)}
      />
      <Text style={styles.sectionTitle}>Account security</Text>
      <PreferenceRow
        title="Two-step verification"
        detail="Add an extra step when signing in"
        value={preferences.twoStepVerification}
        onChange={(value) => updatePreference("twoStepVerification", value)}
        disabled={disabled || Boolean(error)}
      />
      <View style={styles.securityTip}>
        <View style={styles.securityIcon}>
          <FontAwesomeIcon
            icon={faShieldHalved}
            size={16}
            color={colors.green}
          />
        </View>
        <View style={styles.securityCopy}>
          <Text style={styles.preferenceTitle}>Keep your account secure</Text>
          <Text style={styles.preferenceDetail}>
            Use a unique password and never share your sign-in details.
          </Text>
        </View>
      </View>

      <BlockedUsersSection userId={userId} />

      <Text style={styles.sectionTitle}>Legal</Text>
      <LinkRow
        title="Privacy Policy"
        onPress={() =>
          router.push({ pathname: "/legal", params: { doc: "privacy" } })
        }
      />
      <LinkRow
        title="Terms of Service"
        onPress={() =>
          router.push({ pathname: "/legal", params: { doc: "terms" } })
        }
      />

      <Text style={styles.sectionTitle}>Account</Text>
      <Pressable
        style={styles.preferenceRow}
        onPress={() => setIsDeleteOpen(true)}
        disabled={!userId}
        accessibilityRole="button"
        accessibilityHint="Opens a confirmation before permanently deleting your account"
      >
        <View style={styles.preferenceCopy}>
          <Text style={[styles.preferenceTitle, styles.dangerText]}>
            Delete account
          </Text>
          <Text style={styles.preferenceDetail}>
            Permanently delete your account and personal data
          </Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
      <DeleteAccountModal
        visible={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
      />
    </>
  );
}

function LinkRow({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}): JSX.Element {
  return (
    <Pressable
      style={styles.preferenceRow}
      onPress={onPress}
      accessibilityRole="link"
    >
      <View style={styles.preferenceCopy}>
        <Text style={styles.preferenceTitle}>{title}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function BlockedUsersSection({ userId }: { userId?: string }): JSX.Element {
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    return subscribeBlockedUsers(userId, setBlockedUsers, (loadError) =>
      setError(loadError.message),
    );
  }, [userId]);

  const unblock = async (blocked: BlockedUser) => {
    if (unblockingId) return;
    setUnblockingId(blocked.userId);
    try {
      // The list updates through the subscription.
      await toggleBlockUser(blocked.userId, blocked.name);
    } catch (unblockError) {
      Alert.alert(
        "Could not unblock",
        getApiErrorMessage(unblockError, "Please try again."),
      );
    } finally {
      setUnblockingId(null);
    }
  };

  return (
    <>
      <Text style={styles.sectionTitle}>Blocked users</Text>
      {error ? (
        <Text style={styles.helperTextLeft}>{error}</Text>
      ) : blockedUsers === null ? (
        <Text style={styles.helperTextLeft}>Loading…</Text>
      ) : blockedUsers.length === 0 ? (
        <Text style={styles.helperTextLeft}>
          You haven’t blocked anyone. To block someone, tap ⋯ on one of their
          posts or comments in Community.
        </Text>
      ) : (
        blockedUsers.map((blocked) => (
          <View key={blocked.userId} style={styles.preferenceRow}>
            <View style={styles.preferenceCopy}>
              <Text style={styles.preferenceTitle}>{blocked.name}</Text>
            </View>
            <Pressable
              onPress={() => void unblock(blocked)}
              disabled={unblockingId !== null}
              accessibilityRole="button"
              accessibilityLabel={`Unblock ${blocked.name}`}
            >
              {unblockingId === blocked.userId ? (
                <ActivityIndicator size="small" color={colors.green} />
              ) : (
                <Text style={styles.outlineButtonText}>Unblock</Text>
              )}
            </Pressable>
          </View>
        ))
      )}
    </>
  );
}

function authErrorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : "";
}

// Confirms with the user's password, then deletes the account. Once it is
// gone, the root layout's auth guard returns the app to the sign-in screen.
function DeleteAccountModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}): JSX.Element {
  const [password, setPassword] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  const close = () => {
    if (isDeleting) return;
    setPassword("");
    onClose();
  };

  const confirmDelete = async () => {
    if (!password || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteAccount(password);
      Alert.alert(
        "Account deleted",
        "Your CleanMyStreet account and personal data have been deleted.",
      );
    } catch (error) {
      const code = authErrorCode(error);
      Alert.alert(
        "Account not deleted",
        code === "auth/invalid-credential" || code === "auth/wrong-password"
          ? "That password is incorrect."
          : code === "auth/too-many-requests"
            ? "Too many attempts. Please wait a while and try again."
            : getApiErrorMessage(error, "Something went wrong. Please try again."),
      );
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle} accessibilityRole="header">
            Delete your account?
          </Text>
          <Text style={styles.modalText}>
            This permanently deletes your profile, profile picture, posts,
            comments, likes, saved items, notifications and block list. It
            can’t be undone.
          </Text>
          <Text style={styles.modalText}>
            Dumping reports you made stay published without your name, and
            payment records are kept for accounting.
          </Text>
          <Text style={styles.modalLabel}>Enter your password to confirm</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            editable={!isDeleting}
            style={styles.modalInput}
            accessibilityLabel="Password"
          />
          <Pressable
            style={[
              styles.dangerButton,
              (!password || isDeleting) && styles.dangerButtonDisabled,
            ]}
            onPress={() => void confirmDelete()}
            disabled={!password || isDeleting}
            accessibilityRole="button"
          >
            {isDeleting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.dangerButtonText}>
                Delete account permanently
              </Text>
            )}
          </Pressable>
          <Pressable
            style={styles.modalCancel}
            onPress={close}
            disabled={isDeleting}
            accessibilityRole="button"
          >
            <Text style={styles.outlineButtonText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function IntroCard({
  icon,
  title,
  text,
}: {
  icon: typeof faLeaf;
  title: string;
  text: string;
}): JSX.Element {
  return (
    <View style={styles.introCard}>
      <View style={styles.introIcon}>
        <FontAwesomeIcon icon={icon} size={20} color={colors.green} />
      </View>
      <View style={styles.introCopy}>
        <Text style={styles.introTitle}>{title}</Text>
        <Text style={styles.introText}>{text}</Text>
      </View>
    </View>
  );
}

function StatCard({
  value,
  label,
}: {
  value: string;
  label: string;
}): JSX.Element {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function ActivityRow({
  title,
  detail,
  date,
  status,
}: {
  title: string;
  detail: string;
  date: string;
  status: string;
}): JSX.Element {
  return (
    <View style={styles.listCard}>
      <View style={styles.activityIcon}>
        <FontAwesomeIcon icon={faCheck} size={14} color={colors.green} />
      </View>
      <View style={styles.listCopy}>
        <View style={styles.titleDateRow}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.dateText}>{date}</Text>
        </View>
        <Text style={styles.cardDetail}>{detail}</Text>
        <Text style={styles.statusText}>{status}</Text>
      </View>
    </View>
  );
}

function SavedCard({
  title,
  detail,
  tag,
  remove,
}: {
  title: string;
  detail: string;
  tag: string;
  remove: () => void;
}): JSX.Element {
  return (
    <View style={styles.savedCard}>
      <View style={styles.savedCardTop}>
        <View style={styles.tag}>
          <Text style={styles.tagText}>{tag}</Text>
        </View>
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${title} from saved items`}
        >
          <FontAwesomeIcon icon={faXmark} size={16} color={colors.muted} />
        </Pressable>
      </View>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardDetail}>{detail}</Text>
    </View>
  );
}

function PaymentCard({
  icon = faCreditCard,
  title,
  detail,
  badge,
  selected,
  onPress,
}: {
  icon?: typeof faCreditCard;
  title: string;
  detail: string;
  badge?: string;
  selected: boolean;
  onPress: () => void;
}): JSX.Element {
  return (
    <Pressable
      style={[styles.paymentCard, selected && styles.paymentCardSelected]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}${selected ? ", default payment method" : ""}`}
    >
      <View style={styles.paymentIcon}>
        <FontAwesomeIcon icon={icon} size={18} color={colors.green} />
      </View>
      <View style={styles.listCopy}>
        <View style={styles.paymentTitleRow}>
          <Text style={styles.cardTitle}>{title}</Text>
          {badge && (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{badge}</Text>
            </View>
          )}
        </View>
        <Text style={styles.cardDetail}>{detail}</Text>
      </View>
      <View style={[styles.radioOuter, selected && styles.radioOuterSelected]}>
        {selected && <View style={styles.radioInner} />}
      </View>
    </Pressable>
  );
}

function PreferenceRow({
  title,
  detail,
  value,
  onChange,
  disabled,
}: {
  title: string;
  detail: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
}): JSX.Element {
  return (
    <View style={styles.preferenceRow}>
      <View style={styles.preferenceCopy}>
        <Text style={styles.preferenceTitle}>{title}</Text>
        <Text style={styles.preferenceDetail}>{detail}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: "#D7DDD8", true: "#9BD8B1" }}
        thumbColor={value ? colors.green : "#FFFFFF"}
        accessibilityLabel={title}
      />
    </View>
  );
}

function EmptyState({
  title,
  text,
}: {
  title: string;
  text: string;
}): JSX.Element {
  return (
    <View style={styles.emptyState}>
      <FontAwesomeIcon icon={faBookmark} size={24} color={colors.green} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

function BottomNavigation(): JSX.Element {
  const router = useRouter();
  return (
    <View style={styles.bottomNav}>
      <Pressable
        onPress={() => router.push("/home")}
        accessibilityRole="button"
        accessibilityLabel="Go to Home"
      >
        <FontAwesomeIcon icon={faHome} size={20} color={colors.green} />
      </Pressable>
      <Pressable
        onPress={() => router.push("/news")}
        accessibilityRole="button"
        accessibilityLabel="View News"
      >
        <FontAwesomeIcon icon={faNewspaper} size={20} color={colors.green} />
      </Pressable>
      <Pressable
        style={styles.addButton}
        onPress={() => router.push("/reportdumping")}
        accessibilityRole="button"
        accessibilityLabel="Report dumping"
      >
        <Text style={styles.addButtonText}>+</Text>
      </Pressable>
      <Pressable
        onPress={() => router.push("/community")}
        accessibilityRole="button"
        accessibilityLabel="Open community messages"
      >
        <FontAwesomeIcon icon={faUsers} size={20} color={colors.green} />
      </Pressable>
      <ProfileNavButton iconColor={colors.green} />
    </View>
  );
}

const colors = {
  green: "#124A2A",
  teal: "#36B86B",
  ink: "#17201A",
  muted: "#68706A",
  border: "#E1E9E2",
  background: "#F5F8F5",
  paleGreen: "#EAF5ED",
};

const styles = StyleSheet.create({
  dangerText: { color: "#C0392B" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 20 },
  modalTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 10,
  },
  modalText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 8,
  },
  modalLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "600",
    marginTop: 6,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
    marginTop: 6,
    marginBottom: 14,
  },
  dangerButton: {
    minHeight: 46,
    borderRadius: 9,
    backgroundColor: "#C0392B",
    alignItems: "center",
    justifyContent: "center",
  },
  dangerButtonDisabled: { opacity: 0.5 },
  dangerButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  modalCancel: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    height: 56,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 9,
  },
  backButton: { minWidth: 27, justifyContent: "center" },
  backIcon: { color: colors.ink, fontSize: 32, lineHeight: 34 },
  logo: { width: 27, height: 27, resizeMode: "contain" },
  headerTitle: {
    color: colors.green,
    fontSize: 15,
    fontWeight: "700",
    flex: 1,
  },
  content: { padding: 16, paddingBottom: 24, flexGrow: 1 },
  introCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 15,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  introIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.paleGreen,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  introCopy: { flex: 1, gap: 4 },
  introTitle: { color: colors.green, fontSize: 14, fontWeight: "700" },
  introText: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  sectionTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 8,
    marginBottom: 10,
  },
  statsRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  statCard: {
    flex: 1,
    minHeight: 68,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    padding: 7,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statValue: { color: colors.green, fontSize: 16, fontWeight: "800" },
  statLabel: {
    color: colors.muted,
    fontSize: 9,
    textAlign: "center",
    marginTop: 4,
  },
  listCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginBottom: 9,
    gap: 10,
  },
  activityIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.paleGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  listCopy: { flex: 1 },
  titleDateRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitle: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "700",
    flexShrink: 1,
  },
  dateText: { color: colors.muted, fontSize: 10 },
  cardDetail: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
  statusText: {
    color: colors.green,
    fontSize: 10,
    fontWeight: "600",
    marginTop: 6,
  },
  savedCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 10,
  },
  savedCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 11,
  },
  tag: {
    alignSelf: "flex-start",
    backgroundColor: colors.paleGreen,
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  tagText: { color: colors.green, fontSize: 9, fontWeight: "700" },
  emptyState: {
    flex: 1,
    minHeight: 190,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: {
    color: colors.green,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 12,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 5,
  },
  paymentCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 13,
    marginBottom: 10,
    gap: 11,
  },
  paymentCardSelected: { borderColor: colors.teal, backgroundColor: "#FBFEFC" },
  paymentIcon: {
    width: 38,
    height: 38,
    borderRadius: 9,
    backgroundColor: colors.paleGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  paymentTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  helperTextLeft: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginBottom: 12,
  },
  stepsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 12,
    marginBottom: 12,
  },
  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.paleGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumberText: { color: colors.green, fontSize: 11, fontWeight: "800" },
  statusTextMuted: { color: colors.muted },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#AAB4AC",
    alignItems: "center",
    justifyContent: "center",
  },
  radioOuterSelected: { borderColor: colors.green },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.green,
  },
  outlineButton: {
    minHeight: 46,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.green,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 5,
  },
  outlineButtonText: { color: colors.green, fontSize: 12, fontWeight: "700" },
  helperText: {
    color: colors.muted,
    fontSize: 10,
    textAlign: "center",
    lineHeight: 15,
    marginTop: 12,
  },
  retryButton: {
    marginTop: 12,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: colors.green,
    borderRadius: 8,
  },
  preferenceError: {
    backgroundColor: "#FFF4F2",
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
    gap: 8,
  },
  preferenceRow: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
  },
  preferenceCopy: { flex: 1 },
  preferenceTitle: { color: colors.ink, fontSize: 12, fontWeight: "600" },
  preferenceDetail: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },
  chevron: { color: colors.ink, fontSize: 23, fontWeight: "300" },
  securityTip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.paleGreen,
    borderRadius: 10,
    padding: 13,
    marginTop: 18,
    gap: 11,
  },
  securityIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  securityCopy: { flex: 1 },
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
    borderColor: colors.muted,
    alignItems: "center",
    justifyContent: "center",
  },
  addButtonText: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: "300",
    lineHeight: 30,
  },
});
