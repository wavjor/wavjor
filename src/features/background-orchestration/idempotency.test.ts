import { describe, expect, it } from "vitest";
import {
  buildIdempotencyKey,
  buildPeriodicUserEvaluationJobId,
  buildSharedChangeKey,
  changeFingerprint,
  PERIODIC_USER_EVALUATION_BUCKET_MINUTES,
  snapshotScopeKey,
  timeBucket,
} from "@/features/background-orchestration/idempotency";
import { detectCheapWatchChange } from "@/features/background-orchestration/cheap-watch";
import {
  buildEntry,
  ORCH_FIXTURE_NEXT_BUCKET,
  ORCH_FIXTURE_NOW,
} from "@/features/background-orchestration/test-fixtures";

describe("idempotency", () => {
  it("identical job intent produces the same key — symbol order and case irrelevant", () => {
    const a = buildIdempotencyKey({
      jobType: "SHARED_CHEAP_WATCH",
      scopeKind: "shared",
      userId: null,
      symbols: ["AAPL", "msft"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    const b = buildIdempotencyKey({
      jobType: "SHARED_CHEAP_WATCH",
      scopeKind: "shared",
      userId: null,
      symbols: ["MSFT", "AAPL"],
      evaluatedAt: "2026-08-10T12:10:00.000Z", // same 15-minute bucket
    });
    expect(a).toBe(b);
  });

  it("a new evaluation bucket mints a new identity; different users/types never collide", () => {
    const base = {
      jobType: "SHARED_CHEAP_WATCH" as const,
      scopeKind: "shared" as const,
      userId: null,
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    };
    expect(buildIdempotencyKey(base)).not.toBe(
      buildIdempotencyKey({ ...base, evaluatedAt: ORCH_FIXTURE_NEXT_BUCKET }),
    );
    expect(
      buildIdempotencyKey({
        jobType: "USER_EVALUATION",
        scopeKind: "user",
        userId: "user-1",
        symbols: ["AAPL"],
        evaluatedAt: ORCH_FIXTURE_NOW,
      }),
    ).not.toBe(
      buildIdempotencyKey({
        jobType: "USER_EVALUATION",
        scopeKind: "user",
        userId: "user-2",
        symbols: ["AAPL"],
        evaluatedAt: ORCH_FIXTURE_NOW,
      }),
    );
  });

  it("fails closed on unparseable time — no key, no job", () => {
    expect(
      buildIdempotencyKey({
        jobType: "SHARED_CHEAP_WATCH",
        scopeKind: "shared",
        userId: null,
        symbols: ["AAPL"],
        evaluatedAt: "not-a-date",
      }),
    ).toBeNull();
    expect(timeBucket("garbage", 15)).toBeNull();
  });

  it("change fingerprints are stable for identical outcomes and rounded against sub-noise", () => {
    const outcome = () =>
      detectCheapWatchChange({
        scopeKey: snapshotScopeKey("shared", null, ["AAPL"]),
        previous: {
          scopeKey: "s",
          entries: [buildEntry({ price: 200 })],
          capturedAt: ORCH_FIXTURE_NOW,
        },
        entries: [buildEntry({ price: 206, observedAt: ORCH_FIXTURE_NEXT_BUCKET })],
        evaluatedAt: ORCH_FIXTURE_NEXT_BUCKET,
      });
    expect(changeFingerprint(outcome())).toBe(changeFingerprint(outcome()));
    const sharedKey = buildSharedChangeKey(outcome(), ORCH_FIXTURE_NEXT_BUCKET);
    expect(sharedKey).toBe(buildSharedChangeKey(outcome(), ORCH_FIXTURE_NEXT_BUCKET));
    expect(sharedKey).toMatch(/^chg:/);
  });

  it("snapshot scope keys are stable and scope-distinct", () => {
    expect(snapshotScopeKey("shared", null, ["aapl", "MSFT"])).toBe(
      snapshotScopeKey("shared", null, ["MSFT", "AAPL"]),
    );
    expect(snapshotScopeKey("user", "user-1", ["AAPL"])).not.toBe(
      snapshotScopeKey("shared", null, ["AAPL"]),
    );
  });
});

describe("buildPeriodicUserEvaluationJobId (Always-On Fix V1)", () => {
  it("is a 10-minute bucket, distinct from the 60-minute bootstrap bucket", () => {
    expect(PERIODIC_USER_EVALUATION_BUCKET_MINUTES).toBe(10);
  });

  it("two ticks within the same 10-minute window collapse to the same id", () => {
    const a = buildPeriodicUserEvaluationJobId("user-1", "2026-08-10T12:00:00.000Z");
    const b = buildPeriodicUserEvaluationJobId("user-1", "2026-08-10T12:09:59.000Z");
    expect(a).toBe(b);
  });

  it("crossing a 10-minute boundary mints a new id", () => {
    const a = buildPeriodicUserEvaluationJobId("user-1", "2026-08-10T12:00:00.000Z");
    const b = buildPeriodicUserEvaluationJobId("user-1", ORCH_FIXTURE_NEXT_BUCKET);
    expect(a).not.toBe(b);
  });

  it("never collides with a bootstrap or change-driven USER_EVALUATION id for the same user/bucket", () => {
    const periodic = buildPeriodicUserEvaluationJobId("user-1", ORCH_FIXTURE_NOW);
    const bootstrap = buildIdempotencyKey({
      jobType: "USER_EVALUATION",
      scopeKind: "user",
      userId: "user-1",
      symbols: [],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    expect(periodic).not.toBe(bootstrap);
  });

  it("different users in the same bucket never collide", () => {
    const a = buildPeriodicUserEvaluationJobId("user-1", ORCH_FIXTURE_NOW);
    const b = buildPeriodicUserEvaluationJobId("user-2", ORCH_FIXTURE_NOW);
    expect(a).not.toBe(b);
  });

  it("fails closed on unparseable time — no key, no job", () => {
    expect(buildPeriodicUserEvaluationJobId("user-1", "not-a-date")).toBeNull();
  });
});
