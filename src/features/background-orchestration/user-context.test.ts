import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/market-data", () => ({
  getQuotes: vi.fn(
    async (symbols: string[]) => new Map(symbols.map((symbol) => [symbol, { symbol, price: 110 }])),
  ),
}));

import {
  loadBackgroundUserContext,
  resolveBootstrapSymbols,
} from "@/features/background-orchestration/user-context";
import {
  buildTwoUserTables,
  createFakeTrustedClient,
  UNKNOWN_USER,
  USER_A,
  USER_B,
} from "@/features/personal-intelligence/test-fixtures";

describe("loadBackgroundUserContext", () => {
  it("loads exactly the target user's context with trusted access attached", async () => {
    const client = createFakeTrustedClient({ tables: buildTwoUserTables() });
    const result = await loadBackgroundUserContext(USER_A, client);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.context.userId).toBe(USER_A);
      expect(result.context.personalInput.holdings.map((h) => h.symbol)).toEqual(["AAPL"]);
      expect(result.context.personalInput.watchlistSymbols).toEqual(["NVDA"]);
      expect(result.context.activeAlertRules.map((rule) => rule.id)).toEqual(["rule-a"]);
      expect(result.context.trustedAccess).toEqual({ userId: USER_A, client });
    }
  });

  it("fails closed on a malformed or missing userId", async () => {
    const client = createFakeTrustedClient({ tables: buildTwoUserTables() });
    for (const bad of [null, "", "not-a-uuid"]) {
      const result = await loadBackgroundUserContext(bad, client);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.failure).toEqual({
          classification: "NON_RETRYABLE",
          reasonCode: "invalid-input:user-id",
        });
      }
    }
  });

  it("a genuinely nonexistent user is NON_RETRYABLE; a directory outage is RETRYABLE — never confused", async () => {
    const client = createFakeTrustedClient({ tables: buildTwoUserTables() });
    const missing = await loadBackgroundUserContext(UNKNOWN_USER, client);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.failure).toEqual({
        classification: "NON_RETRYABLE",
        reasonCode: "invalid-input:user-not-found",
      });
    }

    const outage = await loadBackgroundUserContext(
      USER_A,
      createFakeTrustedClient({ tables: buildTwoUserTables(), failTables: ["profiles"] }),
    );
    expect(outage.ok).toBe(false);
    if (!outage.ok) {
      expect(outage.failure).toEqual({
        classification: "RETRYABLE",
        reasonCode: "upstream-unavailable:user-directory",
      });
    }
  });

  it("a temporarily unreadable context is RETRYABLE — never an empty portfolio", async () => {
    const result = await loadBackgroundUserContext(
      USER_A,
      createFakeTrustedClient({ tables: buildTwoUserTables(), failTables: ["portfolios"] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure).toEqual({
        classification: "RETRYABLE",
        reasonCode: "upstream-unavailable:user-context",
      });
    }
  });
});

describe("resolveBootstrapSymbols", () => {
  it("returns the tracked universe for a real user and typed reasons otherwise", async () => {
    const client = createFakeTrustedClient({ tables: buildTwoUserTables() });
    expect(await resolveBootstrapSymbols(USER_B, client)).toEqual({
      ok: true,
      symbols: ["BTC", "TSLA"],
    });
    expect(await resolveBootstrapSymbols("garbage", client)).toEqual({
      ok: false,
      reason: "invalid-user-id",
    });
    expect(await resolveBootstrapSymbols(UNKNOWN_USER, client)).toEqual({
      ok: false,
      reason: "user-not-found",
    });
    expect(
      await resolveBootstrapSymbols(
        USER_A,
        createFakeTrustedClient({ tables: buildTwoUserTables(), failTables: ["watchlist_items"] }),
      ),
    ).toEqual({ ok: false, reason: "user-directory-unavailable" });
  });
});
