import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";

// Moderators have Type: "admin" on their users/{uid} document, set in the
// Firebase console. The server and security rules check this too; the app
// only uses it to decide whether to show the Admin screen.
export function subscribeIsAdmin(
  userId: string,
  onIsAdmin: (isAdmin: boolean) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, "users", userId),
    (snapshot) => onIsAdmin(snapshot.get("Type") === "admin"),
    () => onIsAdmin(false),
  );
}

function dateOf(value: unknown): Date | null {
  return typeof value === "object" &&
    value !== null &&
    "toDate" in value &&
    typeof value.toDate === "function"
    ? (value.toDate() as Date)
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export type PendingReport = {
  id: string;
  siteName: string | null;
  description: string;
  wasteType: string;
  imageUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: Date | null;
};

// Reports awaiting verification, oldest first so none wait too long.
export function subscribePendingReports(
  onReports: (reports: PendingReport[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      collection(db, "reports"),
      where("status", "==", "pending_verification"),
      limit(100),
    ),
    (snapshot) => {
      const reports = snapshot.docs.map((report) => {
        const data = report.data();
        return {
          id: report.id,
          siteName: text(data.siteName) || null,
          description: text(data.description),
          wasteType: text(data.wasteType),
          imageUrl: text(data.imageUrl) || null,
          latitude:
            typeof data.location?.latitude === "number"
              ? data.location.latitude
              : null,
          longitude:
            typeof data.location?.longitude === "number"
              ? data.location.longitude
              : null,
          createdAt: dateOf(data.createdAt),
        };
      });
      reports.sort(
        (first, second) =>
          (first.createdAt?.getTime() ?? 0) - (second.createdAt?.getTime() ?? 0),
      );
      onReports(reports);
    },
    onError,
  );
}

export type OpenContentReport = {
  // One entry per reported post or comment, with every open report about it.
  key: string;
  contentType: "post" | "comment";
  postId: string;
  commentId: string | null;
  contentBody: string;
  reasons: string[];
  reportCount: number;
  firstReportedAt: Date | null;
};

export function subscribeOpenContentReports(
  onReports: (reports: OpenContentReport[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      collection(db, "contentReports"),
      where("status", "==", "open"),
      limit(200),
    ),
    (snapshot) => {
      const grouped = new Map<string, OpenContentReport>();
      for (const report of snapshot.docs) {
        const data = report.data();
        const contentType = data.contentType === "comment" ? "comment" : "post";
        const postId = text(data.postId);
        const commentId = text(data.commentId) || null;
        if (!postId) continue;
        const key = `${postId}/${commentId ?? ""}`;
        const createdAt = dateOf(data.createdAt);
        const existing = grouped.get(key);
        if (existing) {
          existing.reportCount += 1;
          if (!existing.reasons.includes(text(data.reason))) {
            existing.reasons.push(text(data.reason));
          }
          if (
            createdAt &&
            (!existing.firstReportedAt || createdAt < existing.firstReportedAt)
          ) {
            existing.firstReportedAt = createdAt;
          }
        } else {
          grouped.set(key, {
            key,
            contentType,
            postId,
            commentId,
            contentBody: data.contentDeleted
              ? "(The author deleted their account.)"
              : text(data.contentBody),
            reasons: [text(data.reason)],
            reportCount: 1,
            firstReportedAt: createdAt,
          });
        }
      }
      onReports(
        [...grouped.values()].sort(
          (first, second) =>
            (first.firstReportedAt?.getTime() ?? 0) -
            (second.firstReportedAt?.getTime() ?? 0),
        ),
      );
    },
    onError,
  );
}

export type RefundDue = {
  id: string;
  amount: number;
  campaignTitle: string;
  ozowTransactionId: string | null;
  paidAt: Date | null;
};

// Payments to cancelled campaigns that still need refunding in Ozow.
export function subscribeRefundsDue(
  onRefunds: (refunds: RefundDue[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "payments"), where("refundStatus", "==", "due"), limit(100)),
    (snapshot) =>
      onRefunds(
        snapshot.docs.map((payment) => {
          const data = payment.data();
          return {
            id: payment.id,
            amount: typeof data.amount === "number" ? data.amount : 0,
            campaignTitle: text(data.campaignTitle) || "Campaign",
            ozowTransactionId: text(data.ozowTransactionId) || null,
            paidAt: dateOf(data.paidAt),
          };
        }),
      ),
    onError,
  );
}
