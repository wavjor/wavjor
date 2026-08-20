/**
 * Master Brain — runtime guard for the GLOBAL STATE contract (§1.4).
 *
 * TypeScript's structural typing alone cannot stop a caller from passing an
 * object with extra fields into a global-state builder (excess-property
 * checks only catch object LITERALS, not a variable). This is the runtime
 * backstop: a global-state builder can call `assertNoPersonalFields()` on
 * its raw input before constructing a `MarketState`/`SectorState`/
 * `AssetState`/`SetupState`/`GlobalOpportunityState`, so accidentally
 * threading a personal field through is a thrown error in tests/dev, not a
 * silent leak.
 */

/** Field names that must never appear on a global-state builder's input, at any nesting depth of a plain object. */
export const FORBIDDEN_PERSONAL_FIELD_NAMES: ReadonlySet<string> = new Set([
  "userId",
  "user_id",
  "holdings",
  "holdingQuantity",
  "quantity",
  "costBasis",
  "portfolioWeight",
  "portfolioWeightPercent",
  "weightPercent",
  "cashBalance",
  "cash",
  "reservedCash",
  "reserve",
  "deployableCash",
  "riskProfile",
  "investmentHorizon",
  "personalProfile",
  "watchlistSymbols",
  "previousDecision",
  "previousHumanAction",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Throws if any key anywhere in `input` (recursively, plain objects and
 * arrays of them only — never descends into class instances/Dates/Maps) is
 * a forbidden personal field name. Returns `input` unchanged so it can be
 * used inline: `const facts = assertNoPersonalFields(rawInput);`.
 */
export function assertNoPersonalFields<T>(input: T, path = "$"): T {
  if (Array.isArray(input)) {
    input.forEach((item, index) => assertNoPersonalFields(item, `${path}[${index}]`));
    return input;
  }
  if (!isPlainObject(input)) return input;

  for (const key of Object.keys(input)) {
    if (FORBIDDEN_PERSONAL_FIELD_NAMES.has(key)) {
      throw new Error(
        `[master-brain/global-guard] forbidden personal field "${key}" found at ${path}.${key} — global state must never consume user-owned financial state.`,
      );
    }
    assertNoPersonalFields(input[key], `${path}.${key}`);
  }
  return input;
}
