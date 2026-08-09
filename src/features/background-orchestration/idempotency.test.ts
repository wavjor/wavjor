import { describe, expect, it } from "vitest";
import {
  buildIdempotencyKey,
  buildSharedChangeKey,
  changeFingerprint,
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
