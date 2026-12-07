import assert from "node:assert/strict";
import test from "node:test";
import { assertDailyReviewBudget } from "./review-cost.mjs";

const run = {
  id: 12, run_attempt: 1, status: "completed", conclusion: "success",
  path: ".github/workflows/docs-maintenance.yml", event: "pull_request",
  head_sha: "a".repeat(40), created_at: "2026-10-29T00:01:00Z",
  run_started_at: "2026-10-29T00:01:00Z",
  pull_requests: [{ number: 35 }],
};
test("one conservative daily start includes failures, cancellations and rerun attempts", () => {
  const options = { prNumber: 35, now: new Date("2026-10-29T18:00:00Z"), currentRunId: 99, currentAttempt: 1 };
  assert.equal(assertDailyReviewBudget([], options), 0);
  assert.throws(() => assertDailyReviewBudget([{ ...run, conclusion: "failure" }], options), /cap reached/);
  assert.equal(assertDailyReviewBudget([{ ...run, id: 99 }], options), 0);
  assert.throws(() => assertDailyReviewBudget([{ ...run, id: 99, run_attempt: 2 }],
    { ...options, currentAttempt: 2 }), /cap reached/);
  assert.throws(() => assertDailyReviewBudget([{ ...run, run_attempt: 3 }], options), /cap reached/);
  assert.throws(() => assertDailyReviewBudget([
    run, { ...run, id: 13, conclusion: "cancelled" }, { ...run, id: 14, conclusion: "failure" },
  ], options), /cap reached/);
  assert.equal(assertDailyReviewBudget([{ ...run, run_started_at: "2026-10-28T23:59:59Z" }], options), 0);
  assert.throws(() => assertDailyReviewBudget([{
    ...run, created_at: "2026-10-01T00:00:00Z", run_attempt: 3,
  }], options), /cap reached/);
  assert.equal(assertDailyReviewBudget([{ ...run, pull_requests: [{ number: 36 }] }], options), 0);
  assert.throws(() => assertDailyReviewBudget(Array(1000).fill(run), options), /bounded/);
  assert.throws(() => assertDailyReviewBudget([], { ...options, currentAttempt: NaN }), /bounded/);
  assert.throws(() => assertDailyReviewBudget([{ ...run, run_attempt: undefined }], options), /bounded/);
});
