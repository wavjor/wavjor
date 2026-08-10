import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `triggerUserContextBootstrap` is the one call site every mutation action
 * uses. It calls `scheduleUserBootstrapEvaluation` DIRECTLY (a same-module
 * function reference, not through the module's exported binding), so
 * mocking `service.ts` itself can't isolate the forwarding behavior —
 * mocking `persistence.ts` instead (the same boundary
 * `background-orchestration`'s other tests already mock) lets the REAL
 * `scheduleUserBootstrapEvaluation`/`triggerUserContextBootstrap` run
 * against a real in-memory repository, so these tests verify genuine
 * end-to-end behavior: a real job actually lands with the right shape, and
 * a persistence failure is genuinely absorbed rather than merely mocked
 * away.
 */
vi.mock("@/features/background-orchestration/persistence", () => ({
  getOrchestrationRepository: vi.fn(),
  getAffinityProvider: vi.fn(),
  getBackgroundUserPipeline: vi.fn(),
  resolveBootstrapSymbolsForUser: vi.fn(),
}));

import {
  getOrchestrationRepository,
  resolveBootstrapSymbolsForUser,
} from "@/features/background-orchestration/persistence";
import { triggerUserContextBootstrap } from "@/features/background-orchestration/service";
import { createInMemoryOrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";

const mockedGetRepository = vi.mocked(getOrchestrationRepository);
const mockedResolveSymbols = vi.mocked(resolveBootstrapSymbolsForUser);

const USER_ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  mockedGetRepository.mockReset();
  mockedResolveSymbols.mockReset();
});

describe("triggerUserContextBootstrap", () => {
  it("enqueues a real BOOTSTRAP job carrying a prefixed, observable reason code", async () => {
    const repository = createInMemoryOrchestrationRepository();
    mockedGetRepository.mockResolvedValue(repository);
    mockedResolveSymbols.mockResolvedValue({ ok: true, symbols: ["AAPL"] });

    await triggerUserContextBootstrap({ userId: USER_ID, reasonCode: "holding-saved" });

    const jobs = await repository.listJobs({ status: "PENDING" });
    expect(jobs).toHaveLength(1);
    expect(jobs[0].triggerReason).toBe("BOOTSTRAP");
    expect(jobs[0].userId).toBe(USER_ID);
    expect(jobs[0].reasonCodes).toEqual(["schedule:user-bootstrap:holding-saved"]);
  });

  it("never throws when the repository is genuinely unavailable — a mutation's success is never undone", async () => {
    mockedGetRepository.mockRejectedValue(new Error("repository exploded"));
    mockedResolveSymbols.mockResolvedValue({ ok: true, symbols: [] });

    await expect(
      triggerUserContextBootstrap({ userId: USER_ID, reasonCode: "holding-saved" }),
    ).resolves.toBeUndefined();
  });

  it("never throws when symbol resolution fails outright", async () => {
    mockedGetRepository.mockResolvedValue(createInMemoryOrchestrationRepository());
    mockedResolveSymbols.mockRejectedValue(new Error("directory unavailable"));

    await expect(
      triggerUserContextBootstrap({ userId: USER_ID, reasonCode: "holding-saved" }),
    ).resolves.toBeUndefined();
  });

  it("a genuinely nonexistent user resolves quietly (never throws) instead of enqueueing anything", async () => {
    const repository = createInMemoryOrchestrationRepository();
    mockedGetRepository.mockResolvedValue(repository);
    mockedResolveSymbols.mockResolvedValue({ ok: false, reason: "user-not-found" });

    await expect(
      triggerUserContextBootstrap({ userId: USER_ID, reasonCode: "holding-saved" }),
    ).resolves.toBeUndefined();
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(0);
  });

  it("a duplicate rapid mutation within the same bucket dedupes to one job — no history-spam", async () => {
    const repository = createInMemoryOrchestrationRepository();
    mockedGetRepository.mockResolvedValue(repository);
    mockedResolveSymbols.mockResolvedValue({ ok: true, symbols: ["AAPL"] });

    await triggerUserContextBootstrap({ userId: USER_ID, reasonCode: "holding-saved" });
    await triggerUserContextBootstrap({ userId: USER_ID, reasonCode: "holding-saved" });

    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(1);
  });

  it("an empty tracked-symbol set still enqueues a valid bootstrap job — never skipped as an error", async () => {
    const repository = createInMemoryOrchestrationRepository();
    mockedGetRepository.mockResolvedValue(repository);
    mockedResolveSymbols.mockResolvedValue({ ok: true, symbols: [] });

    await triggerUserContextBootstrap({ userId: USER_ID, reasonCode: "watchlist-removed" });

    const jobs = await repository.listJobs({ status: "PENDING" });
    expect(jobs).toHaveLength(1);
    expect(jobs[0].symbols).toEqual([]);
  });
});
