import { costClassFits } from "@/features/research-engine/cost-controller";
import type { CostBudgetClass } from "@/features/intelligence-engine/brain/types";
import type { SignalEntity } from "@/features/intelligence-engine/types";
import type { SourceClass } from "@/features/research-engine/types";
import type { SourceConnector, SourceDescriptor } from "@/features/research-engine/sources/types";

export type ConnectorResolutionInput = {
  /** Empty means "no source-class restriction" — every registered connector's class is eligible. */
  sourceClasses: SourceClass[];
  entity: SignalEntity;
  costCeiling: CostBudgetClass;
};

/**
 * The Source Registry (Phase 2B) — a provider-agnostic connector directory.
 * Never invokes a connector itself; it only registers, describes, and
 * resolves them. The Collector/Orchestrator hold a `SourceRegistry`
 * instance, never a concrete connector import — this is what keeps them
 * from being hard-coded around specific connector names (adding a
 * connector later is one `register()` call, nothing else changes).
 */
export class SourceRegistry {
  private readonly connectors: SourceConnector[] = [];

  /** Throws on a duplicate `sourceId` — two connectors claiming the same identity is always a configuration bug, never a valid state to silently allow. */
  register(connector: SourceConnector): void {
    if (
      this.connectors.some(
        (existing) => existing.descriptor.sourceId === connector.descriptor.sourceId,
      )
    ) {
      throw new Error(
        `A connector with sourceId "${connector.descriptor.sourceId}" is already registered.`,
      );
    }
    this.connectors.push(connector);
  }

  /** Registration order, always — never re-sorted by any runtime heuristic (popularity, recency, cost). Deterministic by construction. */
  list(): readonly SourceConnector[] {
    return this.connectors;
  }

  /** Metadata only — never invokes `connector.fetch()`. Safe to call for admin/diagnostic surfaces without any research cost. */
  describe(): SourceDescriptor[] {
    return this.connectors.map((connector) => connector.descriptor);
  }

  /**
   * Resolves the connectors eligible for one `(entity, sourceClasses, costCeiling)`
   * combination, in registration order. A connector is eligible only when
   * it can structurally produce evidentiary output, its class matches (or
   * the plan named no class restriction), it declares support for the
   * entity, and its own cost class fits the ceiling. An entity none of the
   * registered connectors support simply resolves to `[]` — never an
   * error; the Collector treats that the same as "nothing to query."
   */
  resolve(input: ConnectorResolutionInput): SourceConnector[] {
    return this.connectors.filter((connector) => {
      if (!connector.descriptor.canProduceEvidentiaryResults) return false;
      if (
        input.sourceClasses.length > 0 &&
        !input.sourceClasses.includes(connector.descriptor.sourceClass)
      ) {
        return false;
      }
      if (!connector.supports(input.entity)) return false;
      if (!costClassFits(connector.descriptor.costClass, input.costCeiling)) return false;
      return true;
    });
  }
}
