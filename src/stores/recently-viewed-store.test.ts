import { beforeEach, describe, expect, it } from "vitest";
import { useRecentlyViewedStore } from "@/stores/recently-viewed-store";

describe("useRecentlyViewedStore", () => {
  beforeEach(() => {
    useRecentlyViewedStore.setState({ symbols: [] });
  });

  it("adds a symbol to the front", () => {
    useRecentlyViewedStore.getState().addSymbol("AAPL");
    expect(useRecentlyViewedStore.getState().symbols).toEqual(["AAPL"]);
  });

  it("moves a re-viewed symbol back to the front instead of duplicating it", () => {
    const { addSymbol } = useRecentlyViewedStore.getState();
    addSymbol("AAPL");
    addSymbol("MSFT");
    addSymbol("AAPL");

    expect(useRecentlyViewedStore.getState().symbols).toEqual(["AAPL", "MSFT"]);
  });

  it("caps the list at 10 most-recent symbols", () => {
    const { addSymbol } = useRecentlyViewedStore.getState();
    for (let i = 0; i < 12; i += 1) addSymbol(`SYM${i}`);

    const { symbols } = useRecentlyViewedStore.getState();
    expect(symbols).toHaveLength(10);
    expect(symbols[0]).toBe("SYM11");
    expect(symbols).not.toContain("SYM0");
    expect(symbols).not.toContain("SYM1");
  });
});
