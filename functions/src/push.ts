// Sends push notifications through Expo's push service, which delivers to
// both APNs and FCM using the Expo push tokens the app registers.
// https://docs.expo.dev/push-notifications/sending-notifications/

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
// Expo accepts at most 100 messages per request.
const CHUNK_SIZE = 100;

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  channelId?: string;
  sound?: "default" | null;
};

type PushTicket =
  | { status: "ok"; id: string }
  | {
      status: "error";
      message: string;
      details?: { error?: string };
    };

export function isExpoPushToken(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 200 &&
    /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(value)
  );
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

// Sends the messages and returns the tokens Expo says are no longer
// registered, so the caller can forget them.
export async function sendPushMessages(
  messages: readonly PushMessage[],
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const unregistered: string[] = [];
  for (const batch of chunk(messages, CHUNK_SIZE)) {
    const response = await fetchImpl(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(process.env.EXPO_ACCESS_TOKEN
          ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` }
          : {}),
      },
      body: JSON.stringify(batch),
    });
    if (!response.ok) {
      throw new Error(`Expo push service returned ${response.status}.`);
    }
    const result = (await response.json()) as { data?: PushTicket[] };
    (result.data ?? []).forEach((ticket, index) => {
      if (
        ticket.status === "error" &&
        ticket.details?.error === "DeviceNotRegistered"
      ) {
        unregistered.push(batch[index].to);
      }
    });
  }
  return unregistered;
}
