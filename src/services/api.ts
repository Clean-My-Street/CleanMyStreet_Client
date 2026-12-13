
import axios from 'axios';
import { auth } from './firebase';

const api = axios.create({
  baseURL:
    process.env.EXPO_PUBLIC_API_URL ??
    'https://us-central1-cleanmystreetapp.cloudfunctions.net/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach the Firebase authentication token to API requests.
api.interceptors.request.use(async (config) => {
  const user = auth.currentUser;

  if (!user) {
    throw new Error('You must be signed in to submit this request.');
  }

  const idToken = await user.getIdToken();
  config.headers.set('Authorization', `Bearer ${idToken}`);

  return config;
});

export const CONTENT_REPORT_REASONS = [
  "Spam",
  "Harassment or bullying",
  "Hate speech",
  "Sexual content",
  "Violence or threats",
  "False information",
  "Something else",
] as const;

export type ContentReportReason =
  (typeof CONTENT_REPORT_REASONS)[number];

export type ReportableContent =
  | {
      contentType: "post";
      postId: string;
    }
  | {
      contentType: "comment";
      postId: string;
      commentId: string;
    };

// ---------------- REPORT TYPES ----------------

export type WasteType =
  | 'Household'
  | 'Construction'
  | 'Illegal Dumping';

export type CreateReportInput = {
  reportId: string;
  description: string;
  latitude: number;
  longitude: number;
  wasteType: WasteType;
  siteName?: string;

  // Existing single-image support.
  imageUrl?: string;

  // Multiple-image support.
  imageUrls?: string[];
  imageCount?: number;

  // Video support.
  videoUrl?: string | null;
  hasVideo?: boolean;
  videoExtension?: "mp4" | "webm";
};

export type Report = {
  id: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  imageUrl: string | null;
  imageUrls: string[];
  videoUrl: string | null;
  wasteType: WasteType | string | null;
  reporterId: string;
  status: string;
  createdAt: string | null;
};

// ---------------- COMMUNITY TYPES ----------------

export type CommunityPostCategory = 'Cleanup' | 'Tips' | 'Question';

export type CommunityPost = {
  id: string;
  body: string;
  category: CommunityPostCategory;
  authorId: string;
  authorName: string;
  likes: number;
  commentCount: number;
  createdAt: string;
};

export type CommunityComment = {
  id: string;
  postId: string;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string;
};

export type Contribution = {
  id: string;
  campaignId: string;
  amount: number;
  currency: 'ZAR';
  status: 'pledged';
  createdAt: string;
};

export type OzowPaymentSession = {
  id: string;
  campaignId: string;
  amount: number;
  currency: 'ZAR';
  status: 'pending';
  isTest: boolean;
  checkoutUrl: string;
  createdAt: string;
};

export const FEATURED_CAMPAIGN_ID = 'musgrave-road-cleanup';

// ---------------- ERROR HANDLING ----------------

export function getApiErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (axios.isAxiosError(error)) {
    const responseError = error.response?.data?.error;

    if (typeof responseError === 'string') {
      return responseError;
    }

    if (!error.response) {
      return 'Could not connect to the server. Check your connection and try again.';
    }
  }

  return error instanceof Error ? error.message : fallback;
}

// ---------------- REPORT FUNCTIONS ----------------

export async function createReport(input: CreateReportInput) {
  // The campaign is created when a moderator verifies the report.
  const response = await api.post<{
    id: string;
    campaignId?: string;
    status: string;
    createdAt: string;
    imageUrl?: string;
    imageUrls?: string[];
  }>('/reports', input);

  console.log('BACKEND REPORT RESPONSE:', response.data);

  return response.data;
}

export async function getReports(): Promise<Report[]> {
  const response = await api.get<Partial<Report>[]>('/reports');

  return response.data.map((report) => {
    const imageUrls =
      Array.isArray(report.imageUrls) && report.imageUrls.length > 0
        ? report.imageUrls
        : report.imageUrl
          ? [report.imageUrl]
          : [];

    return {
      id: report.id ?? '',
      description: report.description ?? '',
      latitude: report.latitude ?? null,
      longitude: report.longitude ?? null,
      imageUrl: report.imageUrl ?? imageUrls[0] ?? null,
      imageUrls,
      videoUrl: report.videoUrl ?? null,
      wasteType: report.wasteType ?? null,
      reporterId: report.reporterId ?? '',
      status: report.status ?? 'pending',
      createdAt: report.createdAt ?? null,
    };
  });
}

export async function requestAccountDeletion(): Promise<void> {
  await api.post('/account/delete');
}

// ---------------- COMMUNITY FUNCTIONS ----------------

export async function createCommunityPost(input: {
  body: string;
  category: CommunityPostCategory;
}) {
  const response = await api.post<CommunityPost>(
    '/community/posts',
    input,
  );

  return response.data;
}

export async function toggleCommunityPostLike(postId: string) {
  const response = await api.post<{
    postId: string;
    liked: boolean;
    likes: number;
  }>(`/community/posts/${encodeURIComponent(postId)}/likes`, {});

  return response.data;
}

export async function createCommunityComment(
  postId: string,
  body: string,
) {
  const response = await api.post<CommunityComment>(
    `/community/posts/${encodeURIComponent(postId)}/comments`,
    { body },
  );

  return response.data;
}

// ---------------- CAMPAIGN FUNCTIONS ----------------

export async function createCampaignContribution(
  campaignId: string,
  amount: number,
) {
  const response = await api.post<Contribution>(
    `/campaigns/${encodeURIComponent(campaignId)}/contributions`,
    { amount },
  );

  return response.data;
}

// Starts an Ozow payment.
export async function createOzowPayment(
  campaignId: string,
  amount: number,
  returnUrl: string,
) {
  const response = await api.post<OzowPaymentSession>(
    `/campaigns/${encodeURIComponent(campaignId)}/payments`,
    { amount, returnUrl },
  );

  return response.data;
}

// Checks a pending payment's status with Ozow.
export async function verifyPayment(paymentId: string) {
  const response = await api.post<{ id: string; status: string }>(
    `/payments/${encodeURIComponent(paymentId)}/verify`,
    {},
  );

  return response.data;
}

// Report a community post or comment.
export async function reportContent(
  content: ReportableContent,
  reason: ContentReportReason,
  details?: string,
): Promise<{ reported: boolean; alreadyReported: boolean }> {
  const response = await api.post("/moderation/reports", {
    ...content,
    reason,
    ...(details ? { details } : {}),
  });

  return response.data;
}

// Block or unblock another user.
export async function toggleBlockUser(
  userId: string,
  name: string,
): Promise<{ userId: string; blocked: boolean }> {
  const response = await api.post(
    `/moderation/blocks/${encodeURIComponent(userId)}`,
    { name },
  );

  return response.data;
}

// ---------------- ADMIN FUNCTIONS ----------------

export type AdminCampaignStatus =
  | "funding"
  | "funded"
  | "scheduled"
  | "completed"
  | "cancelled";

export async function verifyReport(
  reportId: string,
  input: { goalAmount?: number; title?: string } = {},
): Promise<{ reportId: string; campaignId: string; status: string }> {
  const response = await api.post(`/admin/reports/${encodeURIComponent(reportId)}/verify`, input);
  return response.data;
}

export async function rejectReport(
  reportId: string,
  reason: string,
): Promise<{ reportId: string; status: string }> {
  const response = await api.post(`/admin/reports/${encodeURIComponent(reportId)}/reject`, { reason });
  return response.data;
}

export async function setCampaignStatus(
  campaignId: string,
  input: {
    status: AdminCampaignStatus;
    note?: string;
    scheduledFor?: string;
  },
): Promise<{ campaignId: string; status: string }> {
  const response = await api.post(
    `/admin/campaigns/${encodeURIComponent(campaignId)}/status`,
    input,
  );
  return response.data;
}

export async function markPaymentRefunded(
  paymentId: string,
  reference?: string,
): Promise<{ paymentId: string; refundStatus: string }> {
  const response = await api.post(
    `/admin/payments/${encodeURIComponent(paymentId)}/refunded`,
    reference ? { reference } : {},
  );
  return response.data;
}

export async function moderateContent(
  content:
    | { contentType: "post"; postId: string }
    | { contentType: "comment"; postId: string; commentId: string },
  action: "hide" | "restore" | "dismiss",
): Promise<{ key: string; action: string }> {
  const response = await api.post("/admin/moderation/content", { ...content, action });
  return response.data;
}

export default api;
