import "server-only";

export type AllowedUploadMime =
  | "application/pdf"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

/**
 * Checks the file signature, not the browser-supplied content type. A file
 * renamed to .png with HTML inside must not be accepted as an image.
 */
export function detectAllowedMime(bytes: Uint8Array): AllowedUploadMime | null {
  const starts = (signature: readonly number[], offset = 0): boolean =>
    signature.every((value, index) => bytes[offset + index] === value);

  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}

export function matchesDeclaredType(bytes: Uint8Array, declared: string): boolean {
  const detected = detectAllowedMime(bytes);
  return detected !== null && detected === declared;
}
