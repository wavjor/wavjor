import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type {
  MemoryAccessLogEntry,
  MemoryConfidence,
  MemoryConflict,
  MemoryPayload,
  MemoryRecord,
  MemoryScope,
} from "@/features/memory-engine/types";
import type { MemoryRepository } from "@/features/memory-engine/in-memory-repository";

/**
 * The production `MemoryRepository` (see `in-memory-repository.ts` for the
 * interface itself, and `orchestrator.ts` for the only two callers of any
 * implementation of it). Nothing wires this into a request path yet —
 * Phase 3B ships persistence only, no Dashboard/Ask Wavjor/Brain/Research/
 * AI caller exists. This file is server-only (never importable from a
 * Client Component, enforced at build time by the `server-only` import
 * above) and is the only module in the Memory Engine allowed to import
 * `@supabase/supabase-js`.
 */

type MemoryRecordRow = Database["public"]["Tables"]["memory_records"]["Row"];
type MemoryRecordInsert = Database["public"]["Tables"]["memory_records"]["Insert"];
type MemoryRecordUpdate = Database["public"]["Tables"]["memory_records"]["Update"];
type MemoryLinkRow = Database["public"]["Tables"]["memory_links"]["Row"];
type ScopeColumnsRow = Pick<MemoryRecordRow, "scope_kind" | "user_id" | "portfolio_id" | "symbol">;

/**
 * Bounds every unbounded-by-the-caller read. `findByScope`/
 * `findBySubjectKey` have no `limit` parameter of their own (that's
 * `read-policy.ts`'s `maxResults`, applied *after* the repository already
 * returned candidates) — this is the repository's own hard ceiling so a
 * pathological scope with an unbounded number of rows can never turn into
 * an unbounded query. `read-policy.ts` truncates further from here, not
 * the other way around.
 */
const MAX_BOUNDED_ROWS = 500;

const SHARED_SCOPE_KINDS: ReadonlySet<MemoryScope["kind"]> = new Set([
  "asset-specific",
  "market-wide",
  "system-global",
]);

function isSharedScope(scope: MemoryScope): boolean {
  return SHARED_SCOPE_KINDS.has(scope.kind);
}

// Scope <-> columns -----------------------------------------------------------

function scopeToColumns(scope: MemoryScope): {
  scope_kind: MemoryScope["kind"];
  user_id: string | null;
  portfolio_id: string | null;
  symbol: string | null;
} {
  switch (scope.kind) {
    case "user-private":
      return {
        scope_kind: "user-private",
        user_id: scope.userId,
        portfolio_id: null,
        symbol: null,
      };
    case "portfolio-specific":
      return {
        scope_kind: "portfolio-specific",
        user_id: scope.userId,
        portfolio_id: scope.portfolioId,
        symbol: null,
      };
    case "asset-specific":
      return {
        scope_kind: "asset-specific",
        user_id: null,
        portfolio_id: null,
        symbol: scope.symbol,
      };
    case "market-wide":
      return { scope_kind: "market-wide", user_id: null, portfolio_id: null, symbol: null };
    case "system-global":
      return { scope_kind: "system-global", user_id: null, portfolio_id: null, symbol: null };
    default: {
      const exhaustive: never = scope;
      throw new Error(`Unknown memory scope: ${JSON.stringify(exhaustive)}`);
    }
  }
}

function rowToScope(row: ScopeColumnsRow): MemoryScope {
  switch (row.scope_kind) {
    case "user-private":
      if (!row.user_id)
        throw new Error(`memory_records row has scope_kind='user-private' but no user_id`);
      return { kind: "user-private", userId: row.user_id };
    case "portfolio-specific":
      if (!row.user_id || !row.portfolio_id) {
        throw new Error(
          `memory_records row has scope_kind='portfolio-specific' but missing user_id/portfolio_id`,
        );
      }
      return { kind: "portfolio-specific", userId: row.user_id, portfolioId: row.portfolio_id };
    case "asset-specific":
      if (!row.symbol)
        throw new Error(`memory_records row has scope_kind='asset-specific' but no symbol`);
      return { kind: "asset-specific", symbol: row.symbol };
    case "market-wide":
      return { kind: "market-wide" };
    case "system-global":
      return { kind: "system-global" };
    default: {
      const exhaustive: never = row.scope_kind;
      throw new Error(`Unknown memory_records.scope_kind: ${JSON.stringify(exhaustive)}`);
    }
  }
}

// Row <-> domain mapping --------------------------------------------------------
//
// Every field here is read or written verbatim — nothing is defaulted,
// inferred, or fabricated. A row that doesn't shape into a valid
// MemoryRecord (e.g. a scope_kind/user_id mismatch that somehow bypassed
// the `memory_records_scope_shape` check constraint) throws rather than
// silently guessing, matching write-policy.ts's own "never invent a fact"
// discipline one layer down.

function rowToRecord(row: MemoryRecordRow): MemoryRecord {
  return {
    id: row.id,
    type: row.type,
    scope: rowToScope(row),
    source: row.source,
    status: row.status,
    confidence: {
      score: row.confidence_score,
      basis: row.confidence_basis,
      observationCount: row.observation_count,
    },
    subjectKey: row.subject_key,
    relatedEntities: (row.related_entities ?? []) as MemoryRecord["relatedEntities"],
    relatedFindingIds: row.related_finding_ids ?? [],
    relatedResearchIds: row.related_research_ids ?? [],
    relatedCacheFingerprint: row.related_cache_fingerprint,
    payload: row.payload as MemoryPayload,
    explicitExpiresAt: row.explicit_expires_at,
    createdAt: row.created_at,
    lastObservedAt: row.last_observed_at,
    lastAccessedAt: row.last_accessed_at,
    decayPolicy: {
      halfLifeDays: row.decay_half_life_days,
      floorConfidence: row.decay_floor_confidence,
      staleAfterDays: row.decay_stale_after_days,
      expireAfterDays: row.decay_expire_after_days,
    },
    supersedes: row.supersedes,
    writtenBy: { engine: row.written_by_engine, version: row.written_by_version },
  };
}

function recordToInsertRow(record: MemoryRecord): MemoryRecordInsert {
  const scopeCols = scopeToColumns(record.scope);
  return {
    id: record.id,
    type: record.type,
    scope_kind: scopeCols.scope_kind,
    user_id: scopeCols.user_id,
    portfolio_id: scopeCols.portfolio_id,
    symbol: scopeCols.symbol,
    source: record.source,
    status: record.status,
    confidence_score: record.confidence.score,
    confidence_basis: record.confidence.basis,
    observation_count: record.confidence.observationCount,
    subject_key: record.subjectKey,
    related_entities: record.relatedEntities,
    related_finding_ids: record.relatedFindingIds,
    related_research_ids: record.relatedResearchIds,
    related_cache_fingerprint: record.relatedCacheFingerprint,
    payload: record.payload,
    explicit_expires_at: record.explicitExpiresAt,
    created_at: record.createdAt,
    last_observed_at: record.lastObservedAt,
    last_accessed_at: record.lastAccessedAt,
    decay_half_life_days: record.decayPolicy.halfLifeDays,
    decay_floor_confidence: record.decayPolicy.floorConfidence,
    decay_stale_after_days: record.decayPolicy.staleAfterDays,
    decay_expire_after_days: record.decayPolicy.expireAfterDays,
    supersedes: record.supersedes,
    written_by_engine: record.writtenBy.engine,
    written_by_version: record.writtenBy.version,
  };
}

function rowToConflict(row: MemoryLinkRow): MemoryConflict {
  if (
    row.link_kind !== "conflicts-with" ||
    !row.conflict_kind ||
    !row.resolution_rule ||
    row.description === null
  ) {
    throw new Error(`memory_links row ${row.id} is not a well-formed conflict link`);
  }
  return {
    id: row.id,
    subjectKey: "", // see doc comment on findConflictsByScope below
    recordIds: [row.memory_record_id, row.linked_record_id],
    kind: row.conflict_kind,
    description: row.description,
    resolutionRule: row.resolution_rule,
    resolvedAt: row.resolved_at,
  };
}

export type SupabaseMemoryRepositoryClients = {
  /**
   * RLS-scoped, request-bound client (from `@/lib/supabase/server.ts`'s
   * `createClient()`, or an equivalent already-authenticated client in
   * tests) — used for every read and every user-owned-scope write.
   */
  client: SupabaseClient<Database>;
  /**
   * Service-role client. Required only for writes targeting
   * asset-specific/market-wide/system-global memory: the Phase 3B
   * migration deliberately grants no insert/update policy allowing the
   * anon/authenticated role to write those scopes at all (see
   * `memory_records_insert_own`/`memory_records_update_own`), so a shared-
   * scope write always needs the service-role client that bypasses RLS.
   * Omit it entirely for a caller that only ever touches user-owned
   * scopes; a shared-scope write without one throws immediately instead of
   * silently attempting (and being denied by) the RLS-scoped client.
   */
  adminClient?: SupabaseClient<Database>;
};

/**
 * Builds a `MemoryRepository` backed by real Supabase persistence, behind
 * the exact same interface `orchestrator.ts` already depends on. No
 * `MemoryRepository` method here is ever called with a client the caller
 * didn't hand this factory — this module never constructs its own
 * connection (no `createClient()`/`createAdminClient()` call inside this
 * file), so it's fully testable against a mocked `SupabaseClient` and
 * never accidentally reaches for a different session than the one the
 * caller resolved.
 */
export function createSupabaseMemoryRepository(
  clients: SupabaseMemoryRepositoryClients,
): MemoryRepository {
  const { client, adminClient } = clients;

  function writeClientFor(scope: MemoryScope): SupabaseClient<Database> {
    if (!isSharedScope(scope)) return client;
    if (!adminClient) {
      throw new Error(
        `Writing a '${scope.kind}' memory record requires a service-role client — no RLS policy permits ` +
          `this scope's write via the request-scoped client, and no adminClient was provided to ` +
          `createSupabaseMemoryRepository().`,
      );
    }
    return adminClient;
  }

  async function fetchRecordRows(
    scope: MemoryScope,
    options: { subjectKey?: string; orderBy: "created_at" | "last_observed_at" },
  ): Promise<MemoryRecordRow[]> {
    const scopeCols = scopeToColumns(scope);
    let query = client.from("memory_records").select("*").eq("scope_kind", scopeCols.scope_kind);
    if (scopeCols.user_id !== null) query = query.eq("user_id", scopeCols.user_id);
    if (scopeCols.portfolio_id !== null) query = query.eq("portfolio_id", scopeCols.portfolio_id);
    if (scopeCols.symbol !== null) query = query.eq("symbol", scopeCols.symbol);
    if (options.subjectKey !== undefined) query = query.eq("subject_key", options.subjectKey);

    // Deterministic ordering: newest-observed first for findByScope (matches
    // the recency bias ranking.ts already applies on top), oldest-created
    // first for findBySubjectKey (so write-policy.ts's "first reinforceable
    // match wins" picks the longest-lived row, not an arbitrary one).
    const { data, error } = await query
      .order(options.orderBy, { ascending: options.orderBy === "created_at" })
      .order("id", { ascending: true })
      .limit(MAX_BOUNDED_ROWS);

    if (error) throw new Error(`memory_records query failed: ${error.message}`);
    return data ?? [];
  }

  async function fetchScopeForId(id: string): Promise<MemoryScope | null> {
    const { data, error } = await client
      .from("memory_records")
      .select("scope_kind,user_id,portfolio_id,symbol")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`memory_records scope lookup failed: ${error.message}`);
    return data ? rowToScope(data) : null;
  }

  return {
    async findBySubjectKey(scope, subjectKey) {
      const rows = await fetchRecordRows(scope, { subjectKey, orderBy: "created_at" });
      return rows.map(rowToRecord);
    },

    async findByScope(scope) {
      const rows = await fetchRecordRows(scope, { orderBy: "last_observed_at" });
      return rows.map(rowToRecord);
    },

    async findConflictsByScope(scope) {
      // Two steps, both RLS-scoped reads: first the visible record ids for
      // this scope, then the conflict links touching any of them. A
      // conflict's two sides always share a scope in practice (write-
      // policy.ts only ever classifies a conflict between records that
      // passed the same `sameScope` filter) — but the query itself doesn't
      // assume that, matching read-policy.ts's own "never trust a single
      // check" discipline.
      const scopedRecords = await fetchRecordRows(scope, { orderBy: "last_observed_at" });
      if (scopedRecords.length === 0) return [];
      const scopedIds = scopedRecords.map((row) => row.id);

      // Two `.in()` queries instead of one string-built `.or(...in.(...))`
      // filter — record ids are opaque caller-supplied strings (see the
      // migration's own comment on `memory_records.id`), so building a
      // PostgREST filter expression by string-interpolating them is exactly
      // the kind of injection-shaped pattern this codebase avoids
      // elsewhere; `.in()` lets supabase-js parameterize the values itself.
      const [byParent, byLinked] = await Promise.all([
        client
          .from("memory_links")
          .select("*")
          .eq("link_kind", "conflicts-with")
          .in("memory_record_id", scopedIds)
          .limit(MAX_BOUNDED_ROWS),
        client
          .from("memory_links")
          .select("*")
          .eq("link_kind", "conflicts-with")
          .in("linked_record_id", scopedIds)
          .limit(MAX_BOUNDED_ROWS),
      ]);
      if (byParent.error) throw new Error(`memory_links query failed: ${byParent.error.message}`);
      if (byLinked.error) throw new Error(`memory_links query failed: ${byLinked.error.message}`);

      const byId = new Map<string, MemoryLinkRow>();
      for (const row of [...(byParent.data ?? []), ...(byLinked.data ?? [])]) {
        byId.set(row.id, row);
      }
      const rows = Array.from(byId.values()).sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      );

      const subjectKeyById = new Map(scopedRecords.map((row) => [row.id, row.subject_key]));
      return rows.map((row) => ({
        ...rowToConflict(row),
        // subjectKey isn't stored on memory_links itself (both sides can in
        // principle carry different subject_key text even though they
        // share a scope) — reconstructed from whichever side is in this
        // scope's own result set, exactly mirroring what conflict.ts wrote
        // it as (`newRecord.subjectKey`) at insert time.
        subjectKey:
          subjectKeyById.get(row.memory_record_id) ??
          subjectKeyById.get(row.linked_record_id) ??
          "",
      }));
    },

    async insert(record) {
      const targetClient = writeClientFor(record.scope);
      const { error } = await targetClient.from("memory_records").insert(recordToInsertRow(record));
      if (error) throw new Error(`memory_records insert failed: ${error.message}`);
    },

    async updateStatus(id, status) {
      const scope = await fetchScopeForId(id);
      if (!scope) return;
      const targetClient = writeClientFor(scope);
      const patch: MemoryRecordUpdate = { status };
      const { error } = await targetClient.from("memory_records").update(patch).eq("id", id);
      if (error) throw new Error(`memory_records updateStatus failed: ${error.message}`);
    },

    async reinforce(id, confidence: MemoryConfidence, lastObservedAt, updatedPayload) {
      const scope = await fetchScopeForId(id);
      if (!scope) return;
      const targetClient = writeClientFor(scope);
      const patch: MemoryRecordUpdate = {
        confidence_score: confidence.score,
        confidence_basis: confidence.basis,
        observation_count: confidence.observationCount,
        last_observed_at: lastObservedAt,
      };
      if (updatedPayload !== undefined) patch.payload = updatedPayload;
      const { error } = await targetClient.from("memory_records").update(patch).eq("id", id);
      if (error) throw new Error(`memory_records reinforce failed: ${error.message}`);
    },

    async insertConflict(conflict: MemoryConflict) {
      const [firstId, secondId] = conflict.recordIds;
      const scope = await fetchScopeForId(firstId);
      if (!scope) {
        throw new Error(`insertConflict: parent memory record ${firstId} not found`);
      }
      const targetClient = writeClientFor(scope);
      const { error } = await targetClient.from("memory_links").insert({
        id: conflict.id,
        memory_record_id: firstId,
        linked_record_id: secondId,
        link_kind: "conflicts-with",
        conflict_kind: conflict.kind,
        resolution_rule: conflict.resolutionRule,
        description: conflict.description,
        resolved_at: conflict.resolvedAt,
      });
      if (error) throw new Error(`memory_links insert failed: ${error.message}`);
    },

    async getById(id) {
      const { data, error } = await client
        .from("memory_records")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`memory_records getById failed: ${error.message}`);
      return data ? rowToRecord(data) : null;
    },

    async logAccess(entry: MemoryAccessLogEntry) {
      // Best-effort by construction, not just by convention: every failure
      // path below resolves rather than rejects, so `orchestrator.ts`'s
      // `logAccessSafely` wrapper is a second, redundant safety net rather
      // than the only thing standing between a logging outage and a broken
      // memory write.
      try {
        const scopeCols = scopeToColumns(entry.scope);
        await client.from("memory_access_log").insert({
          action: entry.action,
          scope_kind: scopeCols.scope_kind,
          user_id: scopeCols.user_id,
          portfolio_id: scopeCols.portfolio_id,
          symbol: scopeCols.symbol,
          subject_key: entry.subjectKey,
          memory_record_id: entry.recordId,
          occurred_at: entry.occurredAt,
        });
      } catch {
        // Swallowed intentionally — see doc comment above.
      }
    },

    async clear() {
      throw new Error(
        "clear() is test-only (in-memory-repository.ts) and is not supported by the Supabase-backed repository.",
      );
    },
  };
}
