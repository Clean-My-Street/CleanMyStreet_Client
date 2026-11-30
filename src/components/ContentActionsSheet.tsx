import { JSX, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { feedColors as colors } from "../constants/feedColors";
import {
  CONTENT_REPORT_REASONS,
  getApiErrorMessage,
  reportContent,
  toggleBlockUser,
  type ContentReportReason,
  type ReportableContent,
} from "../services/api";

export type ContentActionsTarget = {
  content: ReportableContent;
  authorId: string;
  authorName: string;
};

// The ⋯ menu for someone else's post or comment: report it to the moderators,
// or block its author. Pass target=null to close.
export function ContentActionsSheet({
  target,
  isAuthorBlocked,
  onClose,
}: {
  target: ContentActionsTarget | null;
  isAuthorBlocked: boolean;
  onClose: () => void;
}): JSX.Element {
  const [step, setStep] = useState<"menu" | "reasons">("menu");
  const [isWorking, setIsWorking] = useState(false);
  const label = target?.content.contentType === "comment" ? "comment" : "post";

  const finish = () => {
    setStep("menu");
    onClose();
  };
  // Closing is blocked while a request is in flight.
  const close = () => {
    if (!isWorking) finish();
  };

  const submitReport = async (reason: ContentReportReason) => {
    if (!target || isWorking) return;
    setIsWorking(true);
    try {
      const result = await reportContent(target.content, reason);
      setIsWorking(false);
      finish();
      Alert.alert(
        result.alreadyReported ? "Already reported" : "Thanks for reporting",
        result.alreadyReported
          ? `You've already reported this ${label}. Our moderators will review it.`
          : `Our moderators will review this ${label} within 24 hours. You can also block ${target.authorName} so you no longer see their posts.`,
      );
    } catch (error) {
      setIsWorking(false);
      Alert.alert(
        "Report not sent",
        getApiErrorMessage(error, "Please try again."),
      );
    }
  };

  const toggleBlock = async () => {
    if (!target || isWorking) return;
    setIsWorking(true);
    try {
      const result = await toggleBlockUser(target.authorId, target.authorName);
      setIsWorking(false);
      finish();
      Alert.alert(
        result.blocked ? "User blocked" : "User unblocked",
        result.blocked
          ? `You won't see posts or comments from ${target.authorName}. You can unblock them in Privacy & Security.`
          : `You'll see posts and comments from ${target.authorName} again.`,
      );
    } catch (error) {
      setIsWorking(false);
      Alert.alert(
        "Could not update block",
        getApiErrorMessage(error, "Please try again."),
      );
    }
  };

  return (
    <Modal
      visible={target !== null}
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      <Pressable
        style={styles.backdrop}
        onPress={close}
        accessibilityLabel="Close menu"
      >
        {/* Stops taps inside the sheet from closing it. */}
        <Pressable style={styles.sheet} onPress={() => undefined}>
          {step === "menu" ? (
            <>
              <SheetButton
                title={`Report ${label}`}
                onPress={() => setStep("reasons")}
                disabled={isWorking}
              />
              <SheetButton
                title={`${isAuthorBlocked ? "Unblock" : "Block"} ${target?.authorName ?? "user"}`}
                onPress={() => void toggleBlock()}
                disabled={isWorking}
                destructive={!isAuthorBlocked}
              />
            </>
          ) : (
            <>
              <Text style={styles.title}>Why are you reporting this {label}?</Text>
              {CONTENT_REPORT_REASONS.map((reason) => (
                <SheetButton
                  key={reason}
                  title={reason}
                  onPress={() => void submitReport(reason)}
                  disabled={isWorking}
                />
              ))}
            </>
          )}
          {isWorking ? (
            <ActivityIndicator style={styles.spinner} color={colors.green} />
          ) : (
            <SheetButton title="Cancel" onPress={close} muted />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function SheetButton({
  title,
  onPress,
  disabled,
  destructive,
  muted,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
  muted?: boolean;
}): JSX.Element {
  return (
    <Pressable
      style={styles.button}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <Text
        style={[
          styles.buttonText,
          destructive && styles.destructiveText,
          muted && styles.mutedText,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.35)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 30,
  },
  title: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "700",
    paddingVertical: 10,
  },
  button: {
    minHeight: 48,
    justifyContent: "center",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  buttonText: { color: colors.ink, fontSize: 15 },
  destructiveText: { color: "#C0392B", fontWeight: "600" },
  mutedText: { color: colors.muted },
  spinner: { marginTop: 16 },
});
