// The life of a reported dumping site and its cleanup campaign.
//
//   report: pending_verification ─┬─ verify ─▶ funding ─▶ funded ─▶ scheduled ─▶ completed
//                                 └─ reject ─▶ rejected            (any open stage) ─▶ cancelled
//
// A report gets its campaign only when a moderator verifies it. The campaign
// and its report always carry the same status from then on, so Sites and Home
// agree. "funded" is reached automatically when pledges and payments meet the
// goal; every other step is taken by a moderator.

export type CampaignStatus =
  | "funding"
  | "funded"
  | "scheduled"
  | "completed"
  | "cancelled";

export const CAMPAIGN_STATUSES: readonly CampaignStatus[] = [
  "funding",
  "funded",
  "scheduled",
  "completed",
  "cancelled",
];

const ALLOWED_TRANSITIONS: Record<CampaignStatus, readonly CampaignStatus[]> = {
  funding: ["funded", "scheduled", "cancelled"],
  funded: ["funding", "scheduled", "cancelled"],
  scheduled: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function isCampaignStatus(value: unknown): value is CampaignStatus {
  return (
    typeof value === "string" &&
    (CAMPAIGN_STATUSES as readonly string[]).includes(value)
  );
}

export function canTransition(from: string, to: CampaignStatus): boolean {
  return isCampaignStatus(from) && ALLOWED_TRANSITIONS[from].includes(to);
}

// Whether a pledge or payment of `amount` takes an open campaign to its goal.
export function reachesGoal(
  pledgedAmount: number,
  amount: number,
  goalAmount: number,
): boolean {
  return goalAmount > 0 && pledgedAmount + amount >= goalAmount;
}

// What supporters and the reporter are told when a campaign changes status.
export function statusChangeMessage(
  status: CampaignStatus,
  title: string,
  note?: string,
): string {
  const suffix = note ? ` ${note}` : "";
  switch (status) {
    case "funding":
      return `${title} is open for pledges again.${suffix}`;
    case "funded":
      return `${title} reached its funding goal. Thank you!${suffix}`;
    case "scheduled":
      return `The cleanup of ${title} has been scheduled.${suffix}`;
    case "completed":
      return `${title} has been cleaned up. Thank you for your support!${suffix}`;
    case "cancelled":
      return `${title} was cancelled. Any payment you made will be refunded.${suffix}`;
  }
}
