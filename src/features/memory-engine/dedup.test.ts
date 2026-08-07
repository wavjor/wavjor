import { describe, expect, it } from "vitest";
import {
  findExactDuplicate,
  fingerprint,
  isReinforceable,
  payloadsEqual,
} from "@/features/memory-engine/dedup";
import {
  buildAssetScope,
  buildInferredPreferencePayload,
  buildMemoryRecord,
  buildMemoryWriteCandidate,
  buildUserPrivateScope,
} from "@/features/memory-engine/test-fixtures";

describe("fingerprint", () => {
  it("is stable for identical (type, scope, subjectKey, payload) input", () => {
    const candidate = buildMemoryWriteCandidate();
    expect(fingerprint(candidate)).toBe(fingerprint(buildMemoryWriteCandidate()));
  });

  it("differs when the payload differs", () => {
    const a = buildMemoryWriteCandidate({
      payload: buildInferredPreferencePayload({ value: "low" }),
    });
    const b = buildMemoryWriteCandidate({
      payload: buildInferredPreferencePayload({ value: "high" }),
    });
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });

  it("differs across scopes even with everything else identical (scope isolation)", () => {
    const a = buildMemoryWriteCandidate({ scope: buildUserPrivateScope({ userId: "user-1" }) });
    const b = buildMemoryWriteCandidate({ scope: buildUserPrivateScope({ userId: "user-2" }) });
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });

  it("differs across scope kinds (asset-specific vs user-private) even with a matching string", () => {
    const a = buildMemoryWriteCandidate({ scope: buildUserPrivateScope({ userId: "AAPL" }) });
    const b = buildMemoryWriteCandidate({ scope: buildAssetScope("AAPL") });
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });
});

describe("payloadsEqual", () => {
  it("is true for structurally identical payloads of the same type", () => {
    expect(payloadsEqual(buildInferredPreferencePayload(), buildInferredPreferencePayload())).toBe(
      true,
    );
  });

  it("is false when values differ", () => {
    expect(
      payloadsEqual(
        buildInferredPreferencePayload({ value: "low" }),
        buildInferredPreferencePayload({ value: "high" }),
      ),
    ).toBe(false);
  });
});

describe("isReinforceable", () => {
  it("is true for ACTIVE and STALE, false for terminal statuses", () => {
    expect(isReinforceable(buildMemoryRecord({ status: "ACTIVE" }))).toBe(true);
    expect(isReinforceable(buildMemoryRecord({ status: "STALE" }))).toBe(true);
    expect(isReinforceable(buildMemoryRecord({ status: "SUPERSEDED" }))).toBe(false);
    expect(isReinforceable(buildMemoryRecord({ status: "CONFLICTED" }))).toBe(false);
    expect(isReinforceable(buildMemoryRecord({ status: "EXPIRED" }))).toBe(false);
    expect(isReinforceable(buildMemoryRecord({ status: "ARCHIVED" }))).toBe(false);
    expect(isReinforceable(buildMemoryRecord({ status: "DELETED" }))).toBe(false);
  });
});

describe("findExactDuplicate", () => {
  it("finds an ACTIVE record with an identical fingerprint", () => {
    const candidate = buildMemoryWriteCandidate();
    const existing = buildMemoryRecord({ id: "existing-1", status: "ACTIVE" });
    expect(findExactDuplicate(candidate, [existing])?.id).toBe("existing-1");
  });

  it("does not treat a non-identical payload as a duplicate (no duplicate rows only for genuinely identical claims)", () => {
    const candidate = buildMemoryWriteCandidate({
      payload: buildInferredPreferencePayload({ value: "low" }),
    });
    const existing = buildMemoryRecord({
      status: "ACTIVE",
      payload: buildInferredPreferencePayload({ value: "high" }),
    });
    expect(findExactDuplicate(candidate, [existing])).toBeNull();
  });

  it("ignores a matching record outside the reinforcement window (SUPERSEDED)", () => {
    const candidate = buildMemoryWriteCandidate();
    const existing = buildMemoryRecord({ status: "SUPERSEDED" });
    expect(findExactDuplicate(candidate, [existing])).toBeNull();
  });

  it("never matches across scopes, even with an identical subjectKey/payload", () => {
    const candidate = buildMemoryWriteCandidate({
      scope: buildUserPrivateScope({ userId: "user-1" }),
    });
    const otherUserRecord = buildMemoryRecord({
      status: "ACTIVE",
      scope: buildUserPrivateScope({ userId: "user-2" }),
    });
    expect(findExactDuplicate(candidate, [otherUserRecord])).toBeNull();
  });
});
