// Unit tests for the app's pure helpers. Run with `npm test` (Node 22.18+,
// which loads the TypeScript sources directly).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { distanceKm, formatDistance } from "../src/utils/distance.ts";
import { formatRelativeTime } from "../src/utils/formatRelativeTime.ts";
import { matchesSearch, normalizeForSearch } from "../src/utils/search.ts";
import {
  isClosedStatus,
  isPendingReviewStatus,
  siteStatusOf,
  siteStatusText,
} from "../src/utils/siteStatus.ts";

describe("matchesSearch", () => {
  test("an empty query matches everything", () => {
    assert.equal(matchesSearch("   ", "anything"), true);
  });
  test("every word must appear in some field", () => {
    assert.equal(matchesSearch("rubble durban", "Durban Road", "Construction rubble"), true);
    assert.equal(matchesSearch("rubble cape", "Durban Road", "Construction rubble"), false);
  });
  test("ignores case and accents", () => {
    assert.equal(normalizeForSearch("  Café "), "cafe");
    assert.equal(matchesSearch("CAFE", "Café corner"), true);
  });
  test("skips missing fields", () => {
    assert.equal(matchesSearch("tips", null, undefined, "Tips"), true);
  });
});

describe("site status", () => {
  test("maps server statuses to the stages people see", () => {
    assert.equal(siteStatusOf("pending_verification"), "Reported");
    assert.equal(siteStatusOf("funding"), "Funding");
    assert.equal(siteStatusOf("funded"), "Funding");
    assert.equal(siteStatusOf("scheduled"), "Scheduled");
    assert.equal(siteStatusOf("completed"), "Cleaned");
  });
  test("labels", () => {
    assert.equal(siteStatusText({ status: "pending_verification", siteStatus: "Reported" }), "Awaiting review");
    assert.equal(siteStatusText({ status: "rejected", siteStatus: "Reported" }), "Not verified");
    assert.equal(siteStatusText({ status: "cancelled", siteStatus: "Reported" }), "Cancelled");
    assert.equal(siteStatusText({ status: "funded", siteStatus: "Funding" }), "Funded");
    assert.equal(siteStatusText({ status: "scheduled", siteStatus: "Scheduled" }), "Scheduled");
  });
  test("closed and pending", () => {
    assert.equal(isClosedStatus("Rejected"), true);
    assert.equal(isClosedStatus("cancelled"), true);
    assert.equal(isClosedStatus("funding"), false);
    assert.equal(isPendingReviewStatus("pending_verification"), true);
    assert.equal(isPendingReviewStatus("funding"), false);
  });
});

describe("distance", () => {
  test("is zero for the same point", () => {
    const point = { latitude: -29.86, longitude: 31.01 };
    assert.equal(distanceKm(point, point), 0);
  });
  test("Durban to Johannesburg is about 500 km", () => {
    const km = distanceKm(
      { latitude: -29.8587, longitude: 31.0218 },
      { latitude: -26.2041, longitude: 28.0473 },
    );
    assert.ok(km > 480 && km < 520, `got ${km}`);
  });
  test("formats", () => {
    assert.equal(typeof formatDistance(0.4), "string");
    assert.equal(typeof formatDistance(12.3), "string");
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const ago = (ms) => new Date(now.getTime() - ms);
  test("recent times", () => {
    assert.equal(formatRelativeTime(ago(10_000), now), "Just now");
    assert.equal(formatRelativeTime(ago(60_000), now), "1 minute ago");
    assert.equal(formatRelativeTime(ago(5 * 3_600_000), now), "5 hours ago");
    assert.equal(formatRelativeTime(ago(30 * 3_600_000), now), "Yesterday");
    assert.equal(formatRelativeTime(ago(3 * 86_400_000), now), "3 days ago");
  });
  test("future dates count as now", () => {
    assert.equal(formatRelativeTime(new Date(now.getTime() + 60_000), now), "Just now");
  });
});
