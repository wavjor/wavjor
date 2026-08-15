import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin/guard", () => ({ requirePanelAdmin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/experiments/repository", () => ({
  createExperiment: vi.fn(),
  createVariant: vi.fn(),
  getExperiment: vi.fn(),
  listExperiments: vi.fn(() => Promise.resolve([])),
  listObservations: vi.fn(() => Promise.resolve([])),
  listVariants: vi.fn(() => Promise.resolve([])),
  setExperimentStatus: vi.fn(),
}));

import { requirePanelAdmin } from "@/lib/admin/guard";
import { createExperiment, createVariant, getExperiment, setExperimentStatus } from "@/features/experiments/repository";
import { createExperimentAdmin, createVariantAdmin, setExperimentStatusAdmin } from "@/features/experiments/actions";

const ADMIN = { userId: "admin-1", email: "a@wavjor.test", adminRole: "admin" as const };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requirePanelAdmin).mockResolvedValue(ADMIN);
});

describe("createExperimentAdmin — no auto-promote", () => {
  it("every created experiment starts DRAFT — the schema doesn't even accept a status override", () => {
    vi.mocked(createExperiment).mockResolvedValue({
      id: "11111111-1111-4111-a111-111111111111",
      name: "Test",
      hypothesis: "Hypothesis text",
      status: "DRAFT",
      ownerNote: null,
      createdBy: "admin-1",
      createdAt: "2026-08-15T00:00:00.000Z",
      startedAt: null,
      endedAt: null,
    });
    return createExperimentAdmin({ name: "Test", hypothesis: "Hypothesis text" }).then((result) => {
      expect(result).toEqual({ success: true, experimentId: "11111111-1111-4111-a111-111111111111" });
      expect(createExperiment).toHaveBeenCalledWith(expect.not.objectContaining({ status: expect.anything() }));
    });
  });
});

describe("createVariantAdmin — immutable experiment history", () => {
  it("rejects adding a variant once the experiment has left DRAFT", async () => {
    vi.mocked(getExperiment).mockResolvedValue({
      id: "11111111-1111-4111-a111-111111111111",
      name: "Test",
      hypothesis: "Hypothesis text",
      status: "RUNNING",
      ownerNote: null,
      createdBy: "admin-1",
      createdAt: "2026-08-15T00:00:00.000Z",
      startedAt: "2026-08-15T00:00:00.000Z",
      endedAt: null,
    });

    const result = await createVariantAdmin({
      experimentId: "11111111-1111-4111-a111-111111111111",
      kind: "CANDIDATE",
      label: "New variant",
      configSnapshot: {},
    });

    expect(result).toEqual({ error: expect.any(String) });
    expect(createVariant).not.toHaveBeenCalled();
  });

  it("allows adding a variant while the experiment is still DRAFT", async () => {
    vi.mocked(getExperiment).mockResolvedValue({
      id: "11111111-1111-4111-a111-111111111111",
      name: "Test",
      hypothesis: "Hypothesis text",
      status: "DRAFT",
      ownerNote: null,
      createdBy: "admin-1",
      createdAt: "2026-08-15T00:00:00.000Z",
      startedAt: null,
      endedAt: null,
    });
    vi.mocked(createVariant).mockResolvedValue({
      id: "var-1",
      experimentId: "11111111-1111-4111-a111-111111111111",
      kind: "CONTROL",
      label: "Control",
      description: null,
      configSnapshot: {},
      configHash: "abc",
      createdAt: "2026-08-15T00:00:00.000Z",
    });

    const result = await createVariantAdmin({ experimentId: "11111111-1111-4111-a111-111111111111", kind: "CONTROL", label: "Control", configSnapshot: {} });

    expect(result).toEqual({ success: true });
    expect(createVariant).toHaveBeenCalledWith(expect.objectContaining({ experimentId: "11111111-1111-4111-a111-111111111111", kind: "CONTROL" }));
  });
});

describe("setExperimentStatusAdmin — terminal states are immutable, no cherry-picking after the fact", () => {
  it("rejects any status change once COMPLETE", async () => {
    vi.mocked(getExperiment).mockResolvedValue({
      id: "11111111-1111-4111-a111-111111111111",
      name: "Test",
      hypothesis: "Hypothesis text",
      status: "COMPLETE",
      ownerNote: null,
      createdBy: "admin-1",
      createdAt: "2026-08-15T00:00:00.000Z",
      startedAt: "2026-08-15T00:00:00.000Z",
      endedAt: "2026-08-15T01:00:00.000Z",
    });

    const result = await setExperimentStatusAdmin({ experimentId: "11111111-1111-4111-a111-111111111111", status: "RUNNING" });

    expect(result).toEqual({ error: expect.any(String) });
    expect(setExperimentStatus).not.toHaveBeenCalled();
  });

  it("rejects any status change once CANCELLED", async () => {
    vi.mocked(getExperiment).mockResolvedValue({
      id: "11111111-1111-4111-a111-111111111111",
      name: "Test",
      hypothesis: "Hypothesis text",
      status: "CANCELLED",
      ownerNote: null,
      createdBy: "admin-1",
      createdAt: "2026-08-15T00:00:00.000Z",
      startedAt: null,
      endedAt: "2026-08-15T01:00:00.000Z",
    });

    const result = await setExperimentStatusAdmin({ experimentId: "11111111-1111-4111-a111-111111111111", status: "DRAFT" });

    expect(result).toEqual({ error: expect.any(String) });
    expect(setExperimentStatus).not.toHaveBeenCalled();
  });

  it("allows a legitimate transition from a non-terminal state", async () => {
    vi.mocked(getExperiment).mockResolvedValue({
      id: "11111111-1111-4111-a111-111111111111",
      name: "Test",
      hypothesis: "Hypothesis text",
      status: "READY",
      ownerNote: null,
      createdBy: "admin-1",
      createdAt: "2026-08-15T00:00:00.000Z",
      startedAt: null,
      endedAt: null,
    });

    const result = await setExperimentStatusAdmin({ experimentId: "11111111-1111-4111-a111-111111111111", status: "RUNNING" });

    expect(result).toEqual({ success: true });
    expect(setExperimentStatus).toHaveBeenCalledWith(expect.objectContaining({ experimentId: "11111111-1111-4111-a111-111111111111", status: "RUNNING" }));
  });
});
