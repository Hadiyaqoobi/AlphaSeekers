import "server-only";
import { MAX_BOOK_PHOTO_BYTES, validateBookPhoto } from "./library-book-fields";

// pngjs is already locked in the project for QR rendering. Declare it directly
// so sanitisation does not rely on a transitive dependency remaining installed.
const { PNG } = require("pngjs") as {
  PNG: { sync: {
    read: (bytes: Buffer, options: { checkCRC: boolean }) => { width: number; height: number; data: Buffer };
    write: (image: { width: number; height: number; data: Buffer }) => Buffer;
  } };
};

export function sanitiseBookPhoto(bytes: Uint8Array, type: string): Uint8Array<ArrayBuffer> | null {
  if (!validateBookPhoto(bytes, type)) return null;
  try {
    const decoded = PNG.sync.read(Buffer.from(bytes), { checkCRC: true });
    // Re-encode pixels only: no text, EXIF, location, arbitrary chunks or
    // original file bytes are retained. Keep output within the storage bound.
    const clean = PNG.sync.write({ width: decoded.width, height: decoded.height, data: decoded.data });
    if (clean.length > MAX_BOOK_PHOTO_BYTES || !validateBookPhoto(clean, "image/png")) return null;
    return new Uint8Array(clean);
  } catch {
    return null;
  }
}
