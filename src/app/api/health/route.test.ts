import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/admin";
import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("returns 200 with status ok when the database check succeeds", async () => {
    vi.mocked(createAdminClient).mockReturnValue({
      from: () => ({
        select: () => ({
          limit: () => Promise.resolve({ error: null }),
        }),
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.database).toBe("ok");
    expect(typeof body.timestamp).toBe("string");
  });

  it("returns 503 with status error, no leaked detail, when the database check fails", async () => {
    vi.mocked(createAdminClient).mockReturnValue({
      from: () => ({
        select: () => ({
          limit: () => Promise.resolve({ error: { message: "connection refused" } }),
        }),
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("error");
    expect(body.database).toBe("error");
    expect(JSON.stringify(body)).not.toContain("connection refused");
  });

  it("returns 503 without throwing when the client itself throws", async () => {
    vi.mocked(createAdminClient).mockImplementation(() => {
      throw new Error("boom");
    });

    const response = await GET();

    expect(response.status).toBe(503);
  });
});
