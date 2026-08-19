import { test, expect, type Page } from "@playwright/test";
import { attachConsoleGuard, assertNoIssues } from "../helpers/console-guard";

/**
 * Production Release Gate — Money / Transaction lifecycle smoke test.
 *
 * Drives the real UI (not a direct RPC call) through open_position ->
 * add_to_position -> correct_position -> reduce_position -> close_position,
 * on a tiny ($1/share, 2 shares total) synthetic position, and asserts the
 * cash/realized-P&L invariants at every step:
 *   - OPEN and ADD each decrement cash_balance by exactly the trade's gross
 *     amount.
 *   - CORRECT changes NEITHER cash_balance NOR realized P&L — it's a data
 *     correction, never a transaction.
 *   - REDUCE and CLOSE each credit cash_balance by exactly the trade's
 *     proceeds, and surface a real realized P&L figure.
 *   - The position is gone from Holdings after CLOSE.
 *   - Net cash effect across the whole cycle is exactly $0 (open -$1, add
 *     -$1, correct $0, reduce +$1, close +$1) — a genuine full round trip,
 *     not just individually-plausible steps.
 *
 * The E2E account's real cash_balance is normally $0 (deployable cash is
 * capped by actual cash, not just by how much is reserved), which would
 * make open_position/add_to_position reject with INSUFFICIENT_DEPLOYABLE_CASH
 * regardless of price. This test temporarily sets cash to exactly $10 (via
 * the real Money Settings dialog, same as a real user funding their account
 * would) before the cycle and restores it to its original value in a
 * `finally`, regardless of whether the assertions above it passed —
 * mirroring this suite's existing "cleanup runs regardless of what the
 * assertions found" convention.
 *
 * Runs on the dedicated E2E production account. `portfolio_transactions` is
 * an immutable, append-only ledger — this test intentionally leaves 4 real
 * transaction rows (BUY/ADD/REDUCE/CLOSE) permanently on that account as the
 * accepted cost of a real production money smoke test (explicitly approved
 * before this spec was added; see WAVJOR-PRODUCTION-RELEASE-REPORT.md).
 */

const TEST_SYMBOL = "AMZN";
const UNIT_PRICE = "1";
const TEMP_DEPLOYABLE_HEADROOM = 10;

function parseCurrency(text: string): number {
  const match = text.match(/\$([\d,]+\.\d{2})/);
  if (!match) throw new Error(`Could not parse currency from: ${text}`);
  return Number(match[1].replace(/,/g, ""));
}

async function readStat(page: Page, label: string): Promise<number> {
  const summary = page.locator("section", {
    has: page.getByText("Portfolio Summary", { exact: true }),
  });
  const row = summary.locator("div", { has: page.getByText(label, { exact: true }) }).last();
  const text = (await row.textContent()) ?? "";
  return parseCurrency(text);
}

async function setMoneySettings(page: Page, cash: number, reservedCash: number): Promise<void> {
  await page.getByText("Edit money settings", { exact: true }).click();
  const cashInput = page.locator("#money-settings-cash");
  const reservedInput = page.locator("#money-settings-reserved");
  await expect(cashInput).toBeVisible({ timeout: 10_000 });
  await cashInput.fill(String(cash));
  await reservedInput.fill(String(reservedCash));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Money settings updated", { exact: true })).toBeVisible({
    timeout: 10_000,
  });
}

test.describe("Money / Transaction lifecycle (production, authenticated)", () => {
  test("open -> add -> correct -> reduce -> close: cash and realized P&L invariants hold, net cash effect is $0", async ({
    page,
  }) => {
    // 7 real, sequential UI submissions against production (fund money
    // settings, open, add, correct, reduce, close, restore money settings) —
    // well beyond the suite's default 45s budget.
    test.setTimeout(150_000);
    const issues = attachConsoleGuard(page);

    await page.goto("/portfolio");
    await expect(page).toHaveURL(/\/portfolio/);
    await expect(page.getByText("Portfolio Summary", { exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // Guard: refuse if this symbol is already held — this test must never
    // assume a clean slate it didn't itself create.
    const alreadyHeld = await page
      .getByRole("row")
      .filter({ hasText: TEST_SYMBOL })
      .first()
      .isVisible()
      .catch(() => false);
    expect(alreadyHeld, `${TEST_SYMBOL} is already held — refusing to proceed`).toBe(false);

    const startingCash = await readStat(page, "Cash");
    const startingReserved = await readStat(page, "Reserved cash");

    // Fund just enough deployable cash for this test's $2 total spend
    // (open $1 + add $1), regardless of the account's normal cash/reserve
    // posture. Reserved cash is left at 0 for the duration so the full
    // temporary balance is deployable. All step-to-step deltas below are
    // measured against `cycleStartCash` (the balance right after funding),
    // not `startingCash` (the real original balance, used only to restore
    // at the end).
    await setMoneySettings(page, TEMP_DEPLOYABLE_HEADROOM, 0);
    const cycleStartCash = await readStat(page, "Cash");
    expect(cycleStartCash, "funding must land at exactly the temporary balance").toBeCloseTo(
      TEMP_DEPLOYABLE_HEADROOM,
      2,
    );

    try {
      // --- OPEN: brand-new 1-share position at $1.
      await page.getByRole("button", { name: "Add position", exact: true }).click();
      await page.locator("#add-position-asset").click();
      await page.getByPlaceholder("Search by symbol or name...").fill(TEST_SYMBOL);
      await page
        .getByText(new RegExp(`^${TEST_SYMBOL}\\b`))
        .first()
        .click();
      // The execution price field auto-fills from an async live-quote fetch
      // after the asset resolves — wait for that to land before overwriting
      // it, or this fill() races the fetch and loses.
      await expect(page.getByLabel(/Execution price/)).not.toHaveValue("", { timeout: 10_000 });
      await page.getByLabel(/Shares \/ quantity|Amount/).fill("1");
      await page.getByLabel(/Execution price/).fill(UNIT_PRICE);
      await page.getByRole("button", { name: "Open position" }).click();
      await expect(page.getByText(`${TEST_SYMBOL} position opened`)).toBeVisible({
        timeout: 10_000,
      });

      const afterOpen = await readStat(page, "Cash");
      expect(afterOpen, "OPEN must decrement cash by exactly the gross amount ($1)").toBeCloseTo(
        cycleStartCash - 1,
        2,
      );

      // --- ADD: +1 share at $1 (now 2 shares @ $1 avg).
      await page
        .getByRole("row")
        .filter({ hasText: TEST_SYMBOL })
        .getByLabel(`Add to ${TEST_SYMBOL}`)
        .click();
      await expect(page.getByLabel(/Execution price/)).not.toHaveValue("", { timeout: 10_000 });
      await page.getByLabel(/Shares to add/).fill("1");
      await page.getByLabel(/Execution price/).fill(UNIT_PRICE);
      await page.getByRole("button", { name: "Add to position" }).click();
      await expect(page.getByText(`Added to ${TEST_SYMBOL}`)).toBeVisible({ timeout: 10_000 });

      const afterAdd = await readStat(page, "Cash");
      expect(afterAdd, "ADD must decrement cash by exactly the gross amount ($1)").toBeCloseTo(
        afterOpen - 1,
        2,
      );

      // --- CORRECT: overwrite to the same values — cash must be untouched.
      await page
        .getByRole("row")
        .filter({ hasText: TEST_SYMBOL })
        .getByLabel(`Correct ${TEST_SYMBOL}`)
        .click();
      await page.getByLabel("Quantity").fill("2");
      await page.getByLabel(/Average purchase price/).fill(UNIT_PRICE);
      await page.getByRole("button", { name: "Save correction" }).click();
      await expect(page.getByText(`${TEST_SYMBOL} corrected`)).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText("Cash was not affected")).toBeVisible();

      const afterCorrect = await readStat(page, "Cash");
      expect(afterCorrect, "CORRECT must never change cash_balance").toBeCloseTo(afterAdd, 2);

      // --- REDUCE: sell 1 of 2 shares (50%) at $1 — avg cost was $1, so
      // realized P&L must be exactly $0.
      await page
        .getByRole("row")
        .filter({ hasText: TEST_SYMBOL })
        .getByLabel(`Reduce ${TEST_SYMBOL}`)
        .click();
      await page.getByRole("button", { name: "Percentage" }).click();
      await page.getByLabel(/% to reduce/).fill("50");
      await expect(page.getByLabel(/Execution price/)).not.toHaveValue("", { timeout: 10_000 });
      await page.getByLabel(/Execution price/).fill(UNIT_PRICE);
      await expect(page.getByText("Realized P&L", { exact: false })).toBeVisible();
      await page.getByRole("button", { name: "Reduce position" }).click();
      await expect(page.getByText(`Reduced ${TEST_SYMBOL}`)).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText("Realized +$0.00", { exact: false }).last()).toBeVisible();

      const afterReduce = await readStat(page, "Cash");
      expect(afterReduce, "REDUCE must credit cash by exactly the sale proceeds ($1)").toBeCloseTo(
        afterCorrect + 1,
        2,
      );

      // --- CLOSE: sell the remaining 1 share at $1 — realized P&L $0 again,
      // and the position must disappear from Holdings entirely.
      await page
        .getByRole("row")
        .filter({ hasText: TEST_SYMBOL })
        .getByLabel(`Close ${TEST_SYMBOL}`)
        .click();
      await expect(page.getByLabel(/Execution price/)).not.toHaveValue("", { timeout: 10_000 });
      await page.getByLabel(/Execution price/).fill(UNIT_PRICE);
      await page.getByRole("button", { name: "Close position" }).click();
      await expect(page.getByText(`Closed ${TEST_SYMBOL}`)).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText("Realized +$0.00", { exact: false }).last()).toBeVisible();

      const afterClose = await readStat(page, "Cash");
      expect(afterClose, "CLOSE must credit cash by exactly the sale proceeds ($1)").toBeCloseTo(
        afterReduce + 1,
        2,
      );
      await expect(page.getByRole("row").filter({ hasText: TEST_SYMBOL })).toHaveCount(0);

      // --- Net effect across the entire cycle: exactly $0.
      expect(
        afterClose,
        "the full open->add->correct->reduce->close cycle must be cash-neutral",
      ).toBeCloseTo(cycleStartCash, 2);
    } finally {
      // Cleanup — restore the original cash/reserve posture regardless of
      // what the assertions above found.
      await setMoneySettings(page, startingCash, startingReserved);
    }

    assertNoIssues(issues, "Money/Transaction lifecycle");
  });
});
