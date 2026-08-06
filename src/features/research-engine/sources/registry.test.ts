import { describe, expect, it } from "vitest";
import { SourceRegistry } from "@/features/research-engine/sources/registry";
import { buildFakeConnector } from "@/features/research-engine/test-fixtures";

describe("SourceRegistry", () => {
  it("registers a connector and lists it back in registration order", () => {
    const registry = new SourceRegistry();
    const a = buildFakeConnector({ descriptor: { sourceId: "a" } });
    const b = buildFakeConnector({ descriptor: { sourceId: "b" } });
    registry.register(a);
    registry.register(b);
    expect(registry.list().map((c) => c.descriptor.sourceId)).toEqual(["a", "b"]);
  });

  it("rejects a duplicate sourceId registration", () => {
    const registry = new SourceRegistry();
    registry.register(buildFakeConnector({ descriptor: { sourceId: "dup" } }));
    expect(() =>
      registry.register(buildFakeConnector({ descriptor: { sourceId: "dup" } })),
    ).toThrow(/already registered/);
  });

  it("describe() returns metadata only, never invoking a connector", () => {
    const registry = new SourceRegistry();
    let invoked = false;
    const connector = buildFakeConnector({ descriptor: { sourceId: "x" } });
    connector.fetch = async () => {
      invoked = true;
      return { sourceId: "x", candidates: [], failure: null, durationMs: 0 };
    };
    registry.register(connector);
    const described = registry.describe();
    expect(described).toHaveLength(1);
    expect(described[0].sourceId).toBe("x");
    expect(invoked).toBe(false);
  });

  it("resolve() matches connectors by supported entity type", () => {
    const registry = new SourceRegistry();
    const supportsHolding = buildFakeConnector({
      descriptor: { sourceId: "holding-only" },
      supports: (entity) => entity.type === "holding",
    });
    registry.register(supportsHolding);

    const holding = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    const category = { type: "category" as const, symbol: null, label: "US Stocks" };

    expect(
      registry.resolve({ sourceClasses: [], entity: holding, costCeiling: "LOW" }),
    ).toHaveLength(1);
    expect(
      registry.resolve({ sourceClasses: [], entity: category, costCeiling: "LOW" }),
    ).toHaveLength(0);
  });

  it("resolve() rejects an entity none of the registered connectors support, without throwing", () => {
    const registry = new SourceRegistry();
    registry.register(buildFakeConnector({ supports: () => false }));
    const entity = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    expect(registry.resolve({ sourceClasses: [], entity, costCeiling: "HIGH" })).toEqual([]);
  });

  it("resolve() filters by source class when the plan named a restriction", () => {
    const registry = new SourceRegistry();
    registry.register(
      buildFakeConnector({ descriptor: { sourceId: "news", sourceClass: "high-quality-news" } }),
    );
    registry.register(
      buildFakeConnector({ descriptor: { sourceId: "market", sourceClass: "market-data" } }),
    );
    const entity = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };

    const resolved = registry.resolve({
      sourceClasses: ["market-data"],
      entity,
      costCeiling: "HIGH",
    });
    expect(resolved.map((c) => c.descriptor.sourceId)).toEqual(["market"]);
  });

  it("resolve() applies no source-class restriction when the plan named none", () => {
    const registry = new SourceRegistry();
    registry.register(
      buildFakeConnector({ descriptor: { sourceId: "news", sourceClass: "high-quality-news" } }),
    );
    registry.register(
      buildFakeConnector({ descriptor: { sourceId: "market", sourceClass: "market-data" } }),
    );
    const entity = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };

    const resolved = registry.resolve({ sourceClasses: [], entity, costCeiling: "HIGH" });
    expect(resolved).toHaveLength(2);
  });

  it("resolve() filters out a connector whose cost class exceeds the ceiling", () => {
    const registry = new SourceRegistry();
    registry.register(
      buildFakeConnector({ descriptor: { sourceId: "expensive", costClass: "HIGH" } }),
    );
    const entity = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    expect(registry.resolve({ sourceClasses: [], entity, costCeiling: "LOW" })).toEqual([]);
    expect(registry.resolve({ sourceClasses: [], entity, costCeiling: "HIGH" })).toHaveLength(1);
  });

  it("resolve() filters out a connector that cannot produce evidentiary results at all", () => {
    const registry = new SourceRegistry();
    registry.register(buildFakeConnector({ descriptor: { canProduceEvidentiaryResults: false } }));
    const entity = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    expect(registry.resolve({ sourceClasses: [], entity, costCeiling: "HIGH" })).toEqual([]);
  });

  it("resolve() preserves deterministic (registration) order across multiple matches", () => {
    const registry = new SourceRegistry();
    registry.register(buildFakeConnector({ descriptor: { sourceId: "third" } }));
    registry.register(buildFakeConnector({ descriptor: { sourceId: "first" } }));
    registry.register(buildFakeConnector({ descriptor: { sourceId: "second" } }));
    const entity = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    const resolved = registry.resolve({ sourceClasses: [], entity, costCeiling: "HIGH" });
    expect(resolved.map((c) => c.descriptor.sourceId)).toEqual(["third", "first", "second"]);
  });
});
