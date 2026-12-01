import { useRouter } from "expo-router";
import { JSX, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  getApiErrorMessage,
  markPaymentRefunded,
  moderateContent,
  rejectReport,
  setCampaignStatus,
  verifyReport,
  type AdminCampaignStatus,
} from "../services/api";
import {
  subscribeIsAdmin,
  subscribeOpenContentReports,
  subscribePendingReports,
  subscribeRefundsDue,
  type OpenContentReport,
  type PendingReport,
  type RefundDue,
} from "../services/adminService";
import {
  campaignStatusLabel,
  fundedPercent,
  subscribeCampaigns,
  type Campaign,
} from "../services/campaignService";
import { auth } from "../services/firebase";
import { formatRelativeTime } from "../utils/formatRelativeTime";

const colors = {
  green: "#36B86B",
  darkGreen: "#124A2A",
  text: "#17201A",
  muted: "#68706A",
  border: "#E3E7E4",
  surface: "#F5F8F5",
  danger: "#B3261E",
};

type Tab = "reports" | "campaigns" | "content" | "refunds";

const TABS: { id: Tab; label: string }[] = [
  { id: "reports", label: "Reports" },
  { id: "campaigns", label: "Campaigns" },
  { id: "content", label: "Content" },
  { id: "refunds", label: "Refunds" },
];

// Moderator tools: verify reports, move campaigns through their stages,
// act on reported community content and record refunds.
export default function Admin(): JSX.Element {
  const router = useRouter();
  const userId = auth.currentUser?.uid;
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("reports");

  useEffect(() => {
    if (!userId) return;
    return subscribeIsAdmin(userId, setIsAdmin);
  }, [userId]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backIcon}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Moderator tools</Text>
      </View>

      {isAdmin === null ? (
        <ActivityIndicator color={colors.green} style={styles.loading} />
      ) : !isAdmin ? (
        <Text style={styles.emptyText}>
          This area is for CleanMyStreet moderators.
        </Text>
      ) : (
        <>
          <View style={styles.tabs} accessibilityRole="tablist">
            {TABS.map((item) => (
              <Pressable
                key={item.id}
                style={[styles.tab, tab === item.id && styles.tabActive]}
                onPress={() => setTab(item.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === item.id }}
              >
                <Text
                  style={[styles.tabText, tab === item.id && styles.tabTextActive]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            {tab === "reports" && <ReportsTab />}
            {tab === "campaigns" && <CampaignsTab />}
            {tab === "content" && <ContentTab />}
            {tab === "refunds" && <RefundsTab />}
          </ScrollView>
        </>
      )}
    </SafeAreaView>
  );
}

function useLive<T>(
  subscribe: (
    onData: (data: T[]) => void,
    onError: (error: Error) => void,
  ) => () => void,
): { items: T[]; isLoading: boolean; error: string | null } {
  const [state, setState] = useState<{
    items: T[];
    isLoading: boolean;
    error: string | null;
  }>({ items: [], isLoading: true, error: null });
  useEffect(
    () =>
      subscribe(
        (items) => setState({ items, isLoading: false, error: null }),
        (error) => setState({ items: [], isLoading: false, error: error.message }),
      ),
    [subscribe],
  );
  return state;
}

function ListState({
  isLoading,
  error,
  isEmpty,
  emptyText,
}: {
  isLoading: boolean;
  error: string | null;
  isEmpty: boolean;
  emptyText: string;
}): JSX.Element | null {
  if (isLoading) return <ActivityIndicator color={colors.green} style={styles.loading} />;
  if (error) return <Text style={styles.errorText}>{error}</Text>;
  if (isEmpty) return <Text style={styles.emptyText}>{emptyText}</Text>;
  return null;
}

// Runs a moderator action, keeping the button busy and reporting failures.
function useAction(): [string | null, (key: string, action: () => Promise<unknown>) => void] {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const run = (key: string, action: () => Promise<unknown>) => {
    if (busyKey) return;
    setBusyKey(key);
    action()
      .catch((error) =>
        Alert.alert("Action failed", getApiErrorMessage(error, "Please try again.")),
      )
      .finally(() => setBusyKey(null));
  };
  return [busyKey, run];
}

function ReportsTab(): JSX.Element {
  const { items, isLoading, error } = useLive<PendingReport>(subscribePendingReports);
  return (
    <>
      <Text style={styles.sectionHint}>
        Verifying a report opens its cleanup campaign for pledges. Rejected reports
        stay hidden from everyone but the reporter.
      </Text>
      <ListState
        isLoading={isLoading}
        error={error}
        isEmpty={items.length === 0}
        emptyText="No reports are waiting for review."
      />
      {items.map((report) => (
        <PendingReportCard key={report.id} report={report} />
      ))}
    </>
  );
}

function PendingReportCard({ report }: { report: PendingReport }): JSX.Element {
  const [busyKey, run] = useAction();
  const [goal, setGoal] = useState("5000");
  const [reason, setReason] = useState("");
  const goalAmount = Number(goal);
  const isGoalValid = Number.isSafeInteger(goalAmount) && goalAmount > 0;

  return (
    <View style={styles.card}>
      {report.imageUrl && (
        <Image
          source={{ uri: report.imageUrl }}
          style={styles.reportImage}
          accessibilityLabel="Photo of the reported site"
        />
      )}
      <Text style={styles.cardTitle}>
        {report.siteName ?? `${report.wasteType} site`}
      </Text>
      <Text style={styles.cardMeta}>
        {report.wasteType}
        {report.createdAt ? ` · ${formatRelativeTime(report.createdAt)}` : ""}
        {report.latitude !== null && report.longitude !== null
          ? ` · ${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)}`
          : ""}
      </Text>
      <Text style={styles.cardBody}>{report.description}</Text>

      <Text style={styles.fieldLabel}>Funding goal (R)</Text>
      <TextInput
        style={styles.input}
        value={goal}
        onChangeText={setGoal}
        keyboardType="number-pad"
        accessibilityLabel="Funding goal in rand"
      />
      <ActionButton
        label="Verify and open campaign"
        busy={busyKey === "verify"}
        disabled={!isGoalValid}
        onPress={() => run("verify", () => verifyReport(report.id, { goalAmount }))}
      />

      <Text style={styles.fieldLabel}>Reason for rejecting</Text>
      <TextInput
        style={styles.input}
        value={reason}
        onChangeText={setReason}
        placeholder="e.g. Duplicate of an existing site"
        maxLength={300}
        accessibilityLabel="Reason for rejecting"
      />
      <ActionButton
        label="Reject report"
        tone="danger"
        busy={busyKey === "reject"}
        disabled={!reason.trim()}
        onPress={() => run("reject", () => rejectReport(report.id, reason.trim()))}
      />
    </View>
  );
}

const OPEN_STATUSES = ["funding", "funded", "scheduled"];

function CampaignsTab(): JSX.Element {
  const { items, isLoading, error } = useLive<Campaign>(subscribeCampaigns);
  const open = items.filter((campaign) => OPEN_STATUSES.includes(campaign.status));
  return (
    <>
      <Text style={styles.sectionHint}>
        Campaigns become fully funded on their own when pledges meet the goal.
        Schedule the cleanup once a contractor or volunteer group is booked, and
        mark it cleaned when it is done. Supporters are notified at each step.
      </Text>
      <ListState
        isLoading={isLoading}
        error={error}
        isEmpty={open.length === 0}
        emptyText="No open campaigns."
      />
      {open.map((campaign) => (
        <CampaignCard key={campaign.id} campaign={campaign} />
      ))}
    </>
  );
}

function CampaignCard({ campaign }: { campaign: Campaign }): JSX.Element {
  const [busyKey, run] = useAction();
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const scheduledFor = /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T08:00:00`)
    : null;

  const move = (status: AdminCampaignStatus, extra: { scheduledFor?: string } = {}) =>
    run(status, () =>
      setCampaignStatus(campaign.id, {
        status,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...extra,
      }),
    );

  const confirmCancel = () =>
    Alert.alert(
      "Cancel campaign?",
      "Supporters are told it was cancelled, and completed payments are listed under Refunds for you to refund in Ozow.",
      [
        { text: "Keep it", style: "cancel" },
        { text: "Cancel campaign", style: "destructive", onPress: () => move("cancelled") },
      ],
    );

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{campaign.title}</Text>
      <Text style={styles.cardMeta}>
        {campaignStatusLabel(campaign.status)} · R
        {campaign.pledgedAmount.toLocaleString("en-ZA")} of R
        {campaign.goalAmount.toLocaleString("en-ZA")} ({fundedPercent(campaign)}%) ·{" "}
        {campaign.pledgeCount} supporters
      </Text>

      <Text style={styles.fieldLabel}>Note for supporters (optional)</Text>
      <TextInput
        style={styles.input}
        value={note}
        onChangeText={setNote}
        placeholder="e.g. Durban Solid Waste will collect on Saturday"
        maxLength={300}
        accessibilityLabel="Note for supporters"
      />

      {campaign.status === "funding" && (
        <ActionButton
          label="Mark fully funded"
          busy={busyKey === "funded"}
          onPress={() => move("funded")}
        />
      )}
      {campaign.status === "funded" && (
        <ActionButton
          label="Reopen for pledges"
          busy={busyKey === "funding"}
          onPress={() => move("funding")}
        />
      )}
      {(campaign.status === "funding" || campaign.status === "funded") && (
        <>
          <Text style={styles.fieldLabel}>Cleanup date (YYYY-MM-DD)</Text>
          <TextInput
            style={styles.input}
            value={date}
            onChangeText={setDate}
            placeholder="2026-12-12"
            maxLength={10}
            accessibilityLabel="Cleanup date"
          />
          <ActionButton
            label="Schedule cleanup"
            busy={busyKey === "scheduled"}
            disabled={!scheduledFor || Number.isNaN(scheduledFor.getTime())}
            onPress={() =>
              scheduledFor &&
              move("scheduled", { scheduledFor: scheduledFor.toISOString() })
            }
          />
        </>
      )}
      {campaign.status === "scheduled" && (
        <ActionButton
          label="Mark site cleaned"
          busy={busyKey === "completed"}
          onPress={() => move("completed")}
        />
      )}
      <ActionButton
        label="Cancel campaign"
        tone="danger"
        busy={busyKey === "cancelled"}
        onPress={confirmCancel}
      />
    </View>
  );
}

function ContentTab(): JSX.Element {
  const { items, isLoading, error } = useLive<OpenContentReport>(
    subscribeOpenContentReports,
  );
  return (
    <>
      <Text style={styles.sectionHint}>
        The Terms promise a review within 24 hours. Content reported by three
        people is already hidden until you decide.
      </Text>
      <ListState
        isLoading={isLoading}
        error={error}
        isEmpty={items.length === 0}
        emptyText="No open reports about community content."
      />
      {items.map((report) => (
        <ContentReportCard key={report.key} report={report} />
      ))}
    </>
  );
}

function ContentReportCard({ report }: { report: OpenContentReport }): JSX.Element {
  const [busyKey, run] = useAction();
  const content =
    report.contentType === "comment" && report.commentId
      ? { contentType: "comment" as const, postId: report.postId, commentId: report.commentId }
      : { contentType: "post" as const, postId: report.postId };
  return (
    <View style={styles.card}>
      <Text style={styles.cardMeta}>
        {report.contentType === "comment" ? "Comment" : "Post"} · reported{" "}
        {report.reportCount} {report.reportCount === 1 ? "time" : "times"}
        {report.firstReportedAt ? ` · ${formatRelativeTime(report.firstReportedAt)}` : ""}
      </Text>
      <Text style={styles.cardBody}>{report.contentBody || "(No text)"}</Text>
      <Text style={styles.cardMeta}>Reasons: {report.reasons.join(", ")}</Text>
      <View style={styles.buttonRow}>
        <ActionButton
          label="Hide"
          tone="danger"
          busy={busyKey === "hide"}
          onPress={() => run("hide", () => moderateContent(content, "hide"))}
        />
        <ActionButton
          label="Keep visible"
          busy={busyKey === "restore"}
          onPress={() => run("restore", () => moderateContent(content, "restore"))}
        />
        <ActionButton
          label="Dismiss"
          tone="plain"
          busy={busyKey === "dismiss"}
          onPress={() => run("dismiss", () => moderateContent(content, "dismiss"))}
        />
      </View>
    </View>
  );
}

function RefundsTab(): JSX.Element {
  const { items, isLoading, error } = useLive<RefundDue>(subscribeRefundsDue);
  return (
    <>
      <Text style={styles.sectionHint}>
        Payments to cancelled campaigns. Refund each one in the Ozow merchant
        dashboard, then record it here so the supporter is told.
      </Text>
      <ListState
        isLoading={isLoading}
        error={error}
        isEmpty={items.length === 0}
        emptyText="No refunds are due."
      />
      {items.map((refund) => (
        <RefundCard key={refund.id} refund={refund} />
      ))}
    </>
  );
}

function RefundCard({ refund }: { refund: RefundDue }): JSX.Element {
  const [busyKey, run] = useAction();
  const [reference, setReference] = useState("");
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>
        R{refund.amount.toLocaleString("en-ZA")} · {refund.campaignTitle}
      </Text>
      <Text style={styles.cardMeta}>
        Payment {refund.id}
        {refund.ozowTransactionId ? ` · Ozow ${refund.ozowTransactionId}` : ""}
        {refund.paidAt ? ` · paid ${formatRelativeTime(refund.paidAt)}` : ""}
      </Text>
      <Text style={styles.fieldLabel}>Refund reference (optional)</Text>
      <TextInput
        style={styles.input}
        value={reference}
        onChangeText={setReference}
        maxLength={100}
        accessibilityLabel="Refund reference"
      />
      <ActionButton
        label="Mark refunded"
        busy={busyKey === "refund"}
        onPress={() =>
          run("refund", () =>
            markPaymentRefunded(refund.id, reference.trim() || undefined),
          )
        }
      />
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  busy,
  disabled,
  tone = "primary",
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  tone?: "primary" | "danger" | "plain";
}): JSX.Element {
  return (
    <Pressable
      style={[
        styles.button,
        tone === "danger" && styles.buttonDanger,
        tone === "plain" && styles.buttonPlain,
        (disabled || busy) && styles.buttonDisabled,
      ]}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
    >
      {busy ? (
        <ActivityIndicator color={tone === "plain" ? colors.text : "#FFFFFF"} />
      ) : (
        <Text style={[styles.buttonText, tone === "plain" && styles.buttonTextPlain]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  backIcon: { color: colors.text, fontSize: 32, lineHeight: 32, marginRight: 12 },
  headerTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  tabs: {
    flexDirection: "row",
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 3,
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center" },
  tabActive: { backgroundColor: "#FFFFFF" },
  tabText: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  tabTextActive: { color: colors.darkGreen },
  content: { padding: 16, paddingBottom: 40 },
  sectionHint: { color: colors.muted, fontSize: 12, lineHeight: 17, marginBottom: 12 },
  loading: { marginTop: 24 },
  emptyText: { color: colors.muted, fontSize: 13, textAlign: "center", marginTop: 24 },
  errorText: { color: colors.danger, fontSize: 13, marginTop: 12 },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  reportImage: { width: "100%", height: 160, borderRadius: 8, marginBottom: 10 },
  cardTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  cardMeta: { color: colors.muted, fontSize: 11, marginTop: 4 },
  cardBody: { color: colors.text, fontSize: 13, lineHeight: 18, marginTop: 8 },
  fieldLabel: { color: colors.text, fontSize: 11, fontWeight: "600", marginTop: 12 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
    fontSize: 13,
    color: colors.text,
  },
  buttonRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  button: {
    backgroundColor: colors.green,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: "center",
    marginTop: 10,
  },
  buttonDanger: { backgroundColor: colors.danger },
  buttonPlain: { backgroundColor: colors.surface },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  buttonTextPlain: { color: colors.text },
});
