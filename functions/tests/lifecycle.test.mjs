// Unit tests for the campaign lifecycle and push helpers. Run with
// `npm test` in functions/ (Node 22.18+).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  canTransition,
  isCampaignStatus,
  reachesGoal,
  statusChangeMessage,
} from "../src/lifecycle.ts";
import { chunk, isExpoPushToken, sendPushMessages } from "../src/push.ts";

describe("campaign transitions", () => {
  test("the normal path", () => {
    assert.equal(canTransition("funding", "funded"), true);
    assert.equal(canTransition("funded", "scheduled"), true);
    assert.equal(canTransition("funding", "scheduled"), true);
    assert.equal(canTransition("scheduled", "completed"), true);
  });
  test("a funded campaign can reopen for pledges", () => {
    assert.equal(canTransition("funded", "funding"), true);
  });
  test("open campaigns can be cancelled", () => {
    for (const status of ["funding", "funded", "scheduled"]) {
      assert.equal(canTransition(status, "cancelled"), true, status);
    }
  });
  test("finished campaigns don't move", () => {
    assert.equal(canTransition("completed", "funding"), false);
    assert.equal(canTransition("cancelled", "funding"), false);
    assert.equal(canTransition("completed", "cancelled"), false);
  });
  test("skipping ahead or unknown statuses are refused", () => {
    assert.equal(canTransition("funding", "completed"), false);
    assert.equal(canTransition("pending_verification", "funding"), false);
    assert.equal(isCampaignStatus("open"), false);
  });
});

describe("reachesGoal", () => {
  test("meets or passes the goal", () => {
    assert.equal(reachesGoal(4_900, 100, 5_000), true);
    assert.equal(reachesGoal(4_900, 200, 5_000), true);
    assert.equal(reachesGoal(4_800, 100, 5_000), false);
  });
  test("a zero goal never completes", () => {
    assert.equal(reachesGoal(100, 100, 0), false);
  });
});

test("status messages name the campaign and include the note", () => {
  const message = statusChangeMessage("scheduled", "Musgrave Road Cleanup", "Saturday 8am.");
  assert.match(message, /Musgrave Road Cleanup/);
  assert.match(message, /Saturday 8am\./);
  assert.match(statusChangeMessage("cancelled", "X"), /refunded/);
});

describe("push", () => {
  test("recognises Expo push tokens", () => {
    assert.equal(isExpoPushToken("ExponentPushToken[abc123]"), true);
    assert.equal(isExpoPushToken("ExpoPushToken[abc123]"), true);
    assert.equal(isExpoPushToken("not-a-token"), false);
    assert.equal(isExpoPushToken(42), false);
  });
  test("chunks into batches", () => {
    assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  });
  test("sends in batches of 100 and returns unregistered tokens", async () => {
    const messages = Array.from({ length: 150 }, (_, index) => ({
      to: `ExponentPushToken[${index}]`,
      title: "t",
      body: "b",
    }));
    const batchSizes = [];
    const fakeFetch = async (_url, init) => {
      const batch = JSON.parse(init.body);
      batchSizes.push(batch.length);
      return {
        ok: true,
        json: async () => ({
          data: batch.map((message) =>
            message.to === "ExponentPushToken[120]"
              ? { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } }
              : { status: "ok", id: "x" },
          ),
        }),
      };
    };
    const unregistered = await sendPushMessages(messages, fakeFetch);
    assert.deepEqual(batchSizes, [100, 50]);
    assert.deepEqual(unregistered, ["ExponentPushToken[120]"]);
  });
  test("fails loudly when Expo is unavailable", async () => {
    const fakeFetch = async () => ({ ok: false, status: 503 });
    await assert.rejects(
      sendPushMessages([{ to: "ExponentPushToken[a]", title: "t", body: "b" }], fakeFetch),
      /503/,
    );
  });
});
