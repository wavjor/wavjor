import { describe, expect, it } from "vitest";
import {
  backoffDelayMinutes,
  classifyFailureReason,
  decideRetry,
  MAX_JOB_ATTEMPTS,
  RETRY_MAX_DELAY_MINUTES,
} from "@/features/background-orchestration/retry-policy";

describe("retry policy", () => {
  it("classifies known failure families deterministically", () => {
    expect(classifyFailureReason("provider-timeout:fmp")).toBe("RETRYABLE");
    expect(classifyFailureReason("network:reset")).toBe("RETRYABLE");
    expect(classifyFailureReason("unsupported-entity:XYZ")).toBe("NON_RETRYABLE");
    expect(classifyFailureReason("invalid-input:shape")).toBe("NON_RETRYABLE");
    expect(classifyFailureReason("something-novel")).toBe("UNKNOWN");
  });

  it("retryable failures schedule bounded backoff retries", () => {
    const decision = decideRetry(
      { classification: "RETRYABLE", reasonCode: "provider-timeout" },
      1,
    );
    expect(decision.retry).toBe(true);
    expect(decision.delayMinutes).toBe(5);
    expect(decideRetry({ classification: "UNKNOWN", reasonCode: "x" }, 2).delayMinutes).toBe(10);
  });

  it("non-retryable failures never retry", () => {
    const decision = decideRetry(
      { classification: "NON_RETRYABLE", reasonCode: "invalid-input" },
      1,
    );
    expect(decision.retry).toBe(false);
  });

  it("the attempt cap ends retries — never infinite", () => {
    const decision = decideRetry(
      { classification: "RETRYABLE", reasonCode: "provider-timeout" },
      MAX_JOB_ATTEMPTS,
    );
    expect(decision.retry).toBe(false);
    expect(decision.reasonCode).toBe("retry:attempt-cap-reached");
  });

  it("backoff grows exponentially and is capped — never per-second hammering", () => {
    expect(backoffDelayMinutes(1)).toBe(5);
    expect(backoffDelayMinutes(2)).toBe(10);
    expect(backoffDelayMinutes(3)).toBe(20);
    expect(backoffDelayMinutes(10)).toBe(RETRY_MAX_DELAY_MINUTES);
  });
});
