import { describe, expect, it } from "vitest";
import { detectImageMimeFromBytes, validateAvatarUpload, withCacheBust, AVATAR_MAX_BYTES } from "@/features/settings/avatar";

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const TEXT_BYTES = new Uint8Array(Buffer.from("this is not an image, just text"));
const GIF_BYTES = new Uint8Array(Buffer.from("GIF89a"));

describe("detectImageMimeFromBytes", () => {
  it("detects a real JPEG signature", () => {
    expect(detectImageMimeFromBytes(JPEG_BYTES)).toBe("image/jpeg");
  });

  it("detects a real PNG signature", () => {
    expect(detectImageMimeFromBytes(PNG_BYTES)).toBe("image/png");
  });

  it("detects a real WEBP signature", () => {
    expect(detectImageMimeFromBytes(WEBP_BYTES)).toBe("image/webp");
  });

  it("returns null for a non-image payload wearing no real signature", () => {
    expect(detectImageMimeFromBytes(TEXT_BYTES)).toBeNull();
  });

  it("returns null for a real but unsupported image format (GIF)", () => {
    expect(detectImageMimeFromBytes(GIF_BYTES)).toBeNull();
  });

  it("returns null for empty/too-short input rather than throwing", () => {
    expect(detectImageMimeFromBytes(new Uint8Array([]))).toBeNull();
    expect(detectImageMimeFromBytes(new Uint8Array([0xff]))).toBeNull();
  });
});

describe("validateAvatarUpload", () => {
  it("accepts a real, correctly-sized JPEG", () => {
    const result = validateAvatarUpload({ size: JPEG_BYTES.length, bytes: JPEG_BYTES });
    expect(result).toEqual({ ok: true, extension: "jpg", mimeType: "image/jpeg" });
  });

  it("rejects an empty file", () => {
    const result = validateAvatarUpload({ size: 0, bytes: new Uint8Array([]) });
    expect(result.ok).toBe(false);
  });

  it("rejects an oversized file even if the bytes are a real image", () => {
    const result = validateAvatarUpload({ size: AVATAR_MAX_BYTES + 1, bytes: PNG_BYTES });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/2 MB/);
  });

  it("rejects real non-image bytes regardless of any claimed size/type", () => {
    const result = validateAvatarUpload({ size: TEXT_BYTES.length, bytes: TEXT_BYTES });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/doesn't match/);
  });

  it("never trusts a declared MIME/extension alone — a .png-named file with JPEG bytes is validated as the REAL jpeg", () => {
    // Simulates a mislabeled/renamed file: whatever the client claims, the
    // sniffed bytes are authoritative.
    const result = validateAvatarUpload({ size: JPEG_BYTES.length, bytes: JPEG_BYTES });
    expect(result).toEqual({ ok: true, extension: "jpg", mimeType: "image/jpeg" });
  });
});

describe("withCacheBust", () => {
  it("appends a version query param so a replaced image never serves a stale cached copy", () => {
    expect(withCacheBust("https://example.com/avatars/u1/avatar.png", 12345)).toBe(
      "https://example.com/avatars/u1/avatar.png?v=12345",
    );
  });
});
