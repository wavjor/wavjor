import { describe, expect, it } from "vitest";
import { materializeBackgroundIntelligenceNotifications } from "@/features/background-intelligence/notification-materialization";
import { createInMemoryBackgroundNotificationRepository } from "@/features/background-intelligence/notification-store";
import {
  radarToBackgroundItem,
  signalToBackgroundItem,
} from "@/features/background-intelligence/presentation";
import {
  buildRadarSituationRecordFixture,
  buildSignalRecordFixture,
} from "@/features/background-intelligence/test-fixtures";
import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

/** A CRITICAL, new, fully-evidentiary item — eligible by construction. */
function buildEligibleItem(
  overrides: Partial<BackgroundIntelligenceItem> = {},
): BackgroundIntelligenceItem {
  return {
    ...signalToBackgroundItem(
      buildSignalRecordFixture({
        relevance: {
          tier: "HOLDING",
          positionWeightPercent: 30,
          portfolioConcentrationFlag: true,
          assetConcentrationFlag: true,
          reasons: [],
        },
      }),
    ),
    ...overrides,
  };
}

describe("materializeBackgroundIntelligenceNotifications", () => {
  it("creates a notification + rule for a newly-eligible item (#13/#14 CRITICAL/ATTENTION can notify)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const item = buildEligibleItem();
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item],
    });
    expect(result).toEqual({ notificationsCreated: 1, rulesReset: 0, skippedReason: null });
    expect(repository.getNotifications()).toHaveLength(1);
    expect(repository.getNotifications()[0]).toMatchObject({
      userId: USER_A,
      title: item.title,
      message: item.whyItMatters,
      symbol: item.symbol,
    });
    const rules = repository.getRules();
    expect(rules).toHaveLength(1);
    expect(rules[0].alertName).toBe(`background-intelligence:${item.id}`);
    expect(rules[0].conditionMet).toBe(true);
  });

  it("an ATTENTION-tier eligible item also notifies, not just CRITICAL (#13)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const attention = buildEligibleItem({ attentionClass: "ATTENTION" });
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [attention],
    });
    expect(result.notificationsCreated).toBe(1);
  });

  it("a duplicate identical event never creates a duplicate notification (#15 dedup)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const item = buildEligibleItem();
    await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item, item],
    });
    expect(repository.getNotifications()).toHaveLength(1);
    expect(repository.getRules()).toHaveLength(1);
  });

  it("the same event re-evaluated every 5 minutes (still eligible, unchanged) cannot spam a second notification (#16)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const item = buildEligibleItem();

    const first = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item],
    });
    const second = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item],
    });

    expect(first.notificationsCreated).toBe(1);
    expect(second.notificationsCreated).toBe(0);
    expect(repository.getNotifications()).toHaveLength(1);
  });

  it("escalation creates a new notification once justified: resolved (no longer eligible) resets condition_met, then re-eligibility fires again (#17/#18)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const item = buildEligibleItem();

    const firstPass = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item],
    });
    expect(firstPass.notificationsCreated).toBe(1);

    // The situation resolves/weakens — no longer in the eligible candidate set at all.
    const resolvedPass = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [],
    });
    expect(resolvedPass.rulesReset).toBe(1);
    expect(repository.getRules()[0].conditionMet).toBe(false);

    // It re-escalates back to eligible — this is a genuine new notification, not spam.
    const reescalatedPass = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item],
    });
    expect(reescalatedPass.notificationsCreated).toBe(1);
    expect(repository.getNotifications()).toHaveLength(2);
  });

  it("a resolved/invalidated situation can never remain urgent — it is BACKGROUND_ONLY and was never a candidate to begin with (#18)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const resolved = radarToBackgroundItem(
      buildRadarSituationRecordFixture({
        lifecycle: "RESOLVED",
        severity: { score: 95, band: "CRITICAL", components: [] },
        relevance: { tier: "OWNED", personalImpact: 95, reasons: [] },
      }),
    );
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [resolved],
    });
    expect(result.notificationsCreated).toBe(0);
    expect(repository.getNotifications()).toEqual([]);
  });

  it("simulated evidence can never notify (#9)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const simulated = buildEligibleItem({ isSimulated: true, provenance: "MOCK" });
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [simulated],
    });
    expect(result.notificationsCreated).toBe(0);
  });

  it("DATA_UNAVAILABLE-flavored evidence can never notify (#10)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const unavailable = buildEligibleItem({
      provenance: "UNAVAILABLE",
      trustCaveat: "Live data was unavailable for this check.",
    });
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [unavailable],
    });
    expect(result.notificationsCreated).toBe(0);
  });

  it("WATCHING-tier items can never notify (#11)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const watching = buildEligibleItem({ attentionClass: "WATCHING" });
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [watching],
    });
    expect(result.notificationsCreated).toBe(0);
  });

  it("NOTABLE-tier items do not notify by default (#12)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const notable = buildEligibleItem({ attentionClass: "NOTABLE" });
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [notable],
    });
    expect(result.notificationsCreated).toBe(0);
  });

  it("respects the user's ai-signal alert preference — disabled means zero notifications, even for an otherwise-eligible item", async () => {
    const repository = createInMemoryBackgroundNotificationRepository({
      aiSignalEnabled: { [USER_A]: false },
    });
    const item = buildEligibleItem();
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item],
    });
    expect(result).toEqual({
      notificationsCreated: 0,
      rulesReset: 0,
      skippedReason: "ai-signal-alerts-disabled",
    });
    expect(repository.getNotifications()).toEqual([]);
  });

  it("defaults to enabled when no preference has ever been set", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const item = buildEligibleItem();
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item],
    });
    expect(result.notificationsCreated).toBe(1);
  });

  it("user isolation: materializing for one user never reads or writes another user's rules/notifications (#19)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const itemA = buildEligibleItem();
    const itemB = buildEligibleItem({ id: "sig:asset:MSFT", symbol: "MSFT" });

    await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [itemA],
    });
    await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_B,
      items: [itemB],
    });

    const notificationsForA = repository.getNotifications().filter((n) => n.userId === USER_A);
    const notificationsForB = repository.getNotifications().filter((n) => n.userId === USER_B);
    expect(notificationsForA).toHaveLength(1);
    expect(notificationsForB).toHaveLength(1);
    expect(notificationsForA[0].symbol).toBe("AAPL");
    expect(notificationsForB[0].symbol).toBe("MSFT");
  });

  it("an empty item list is safe and produces no notifications (empty queue)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const result = await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [],
    });
    expect(result).toEqual({ notificationsCreated: 0, rulesReset: 0, skippedReason: null });
  });

  it("only ever writes category='background-intelligence' rows — never mixes with existing price/portfolio-risk alert rules (#20)", async () => {
    const repository = createInMemoryBackgroundNotificationRepository();
    const item = buildEligibleItem();
    await materializeBackgroundIntelligenceNotifications({
      repository,
      userId: USER_A,
      items: [item],
    });
    const rules = repository.getRules();
    expect(rules.every((rule) => rule.alertName.startsWith("background-intelligence:"))).toBe(true);
  });
});
