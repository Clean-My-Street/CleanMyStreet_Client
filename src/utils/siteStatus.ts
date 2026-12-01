// How a report's server status maps to what people see on Sites and Home.
// No imports, so it can be unit-tested in plain Node.

export type SiteStatus = "Reported" | "Funding" | "Scheduled" | "Cleaned";

export function isPendingReviewStatus(status: string): boolean {
  return status.toLowerCase().startsWith("pending");
}

// Rejected reports and cancelled campaigns are hidden from everyone except
// the person who reported the site.
export function isClosedStatus(status: string): boolean {
  const normalized = status.toLowerCase();
  return normalized === "rejected" || normalized === "cancelled";
}

// Groups the report statuses the server uses into the stages users see.
export function siteStatusOf(status: string): SiteStatus {
  const normalized = status.toLowerCase();
  if (normalized.startsWith("funding") || normalized === "funded") {
    return "Funding";
  }
  if (normalized.startsWith("scheduled")) return "Scheduled";
  if (normalized.startsWith("cleaned") || normalized.startsWith("completed")) {
    return "Cleaned";
  }
  return "Reported";
}

// The status label shown on a site card.
export function siteStatusText(site: { status: string; siteStatus: SiteStatus }): string {
  const normalized = site.status.toLowerCase();
  if (isPendingReviewStatus(normalized)) return "Awaiting review";
  if (normalized === "rejected") return "Not verified";
  if (normalized === "cancelled") return "Cancelled";
  if (normalized === "funded") return "Funded";
  return site.siteStatus;
}
