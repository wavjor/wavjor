/**
 * Profile Avatar Upload V1 — pure validation core, zero I/O. Never trusts a
 * `File`'s declared `type` (a client can set any MIME on any bytes) or its
 * filename extension alone — the real magic-byte signature of the uploaded
 * content is what determines the actual image type and, from it, the
 * storage path extension. `actions.ts` is the only caller; this module has
 * no Supabase/Next dependency so it's fully unit-testable.
 */

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const AVATAR_MIME_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Sniffs the real image type from its magic-byte signature — the same
 * three formats `AVATAR_MIME_EXTENSION` supports, checked in the same
 * order a browser's own content-type sniffing would use. Returns `null`
 * for anything else (including a non-image file wearing an image
 * extension/MIME).
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export type AvatarValidationResult =
  | { ok: true; extension: string; mimeType: string }
  | { ok: false; error: string };

/**
 * The one gate every avatar upload passes through, real bytes only — size,
 * emptiness, and real (sniffed, not declared) image type. `size`/`bytes`
 * come from the actual uploaded `File`, never a client-asserted value used
 * on its own.
 */
export function validateAvatarUpload(params: { size: number; bytes: Uint8Array }): AvatarValidationResult {
  if (params.size === 0) {
    return { ok: false, error: "File is empty." };
  }
  if (params.size > AVATAR_MAX_BYTES) {
    return { ok: false, error: "Image must be 2 MB or smaller." };
  }

  const sniffed = detectImageMimeFromBytes(params.bytes);
  if (!sniffed) {
    return { ok: false, error: "File content doesn't match a supported image type (JPEG, PNG, or WEBP)." };
  }

  return { ok: true, extension: AVATAR_MIME_EXTENSION[sniffed], mimeType: sniffed };
}

/**
 * Cache-busts the public URL so a replaced photo doesn't keep showing the
 * old cached image at the same URL (the storage path is stable per user —
 * `avatars/{userId}/avatar.<ext>` — re-upload overwrites it in place).
 */
export function withCacheBust(publicUrl: string, at: number = Date.now()): string {
  return `${publicUrl}?v=${at}`;
}
