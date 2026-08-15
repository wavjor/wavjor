import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));

import { resolveSession } from "@/lib/session";
import { requireProxySession } from "@/lib/api-auth";

describe("requireProxySession", () => {
  it("returns null (proceed) for a real authenticated user", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(resolveSession).mockResolvedValue({ user: { id: "u1" } as any, isPreview: false, supabase: {} as any });

    expect(await requireProxySession()).toBeNull();
  });

  it("returns null (proceed) for dev-preview with no real user", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(resolveSession).mockResolvedValue({ user: null, isPreview: true, supabase: {} as any });

    expect(await requireProxySession()).toBeNull();
  });

  it("returns a 401 response when there is no real user and no preview", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(resolveSession).mockResolvedValue({ user: null, isPreview: false, supabase: {} as any });

    const result = await requireProxySession();

    expect(result).not.toBeNull();
    expect(result?.status).toBe(401);
  });
});
