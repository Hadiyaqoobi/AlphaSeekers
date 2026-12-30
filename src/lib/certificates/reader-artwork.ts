import "server-only";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

import { CURRENT_BOOK_READER_LAYOUT, isBookReaderLayout } from "./reader-types";
export const READER_ARTWORK_V1_BYTES = 224526;
const BASE64_BYTES = 4 * Math.ceil(READER_ARTWORK_V1_BYTES / 3);
const SHA256 = "65ecdbb8df8c9745d43e869fdf97a988d26b729dc0d417c88ea597f1003011e2";
const DEFAULT_FILE = "/etc/secrets/alphaseekers-reader-v1.png.b64";
const PNG_HEADER = Buffer.from([137,80,78,71,13,10,26,10]);

// Exact, private derivative of the owner-uploaded PDF. Only the placeholder
// text and its separate shadow object were removed; all other pixels matched.
export async function loadReaderArtwork(layoutVersion = CURRENT_BOOK_READER_LAYOUT) {
  // Both layout versions use the identical signed artwork; only name placement differs.
  if (!isBookReaderLayout(layoutVersion)) return null;
  try {
    const path = process.env.READER_V1_PATH || DEFAULT_FILE;
    const info = await stat(path);
    if (!info.isFile() || info.size <= 0 || info.size > BASE64_BYTES + 2) return null;
    const source = await readFile(path);
    if (source.length > BASE64_BYTES + 2) return null;
    const encoded = source.subarray(0,8).equals(PNG_HEADER) ? null : source.toString("ascii").trim();
    if (encoded !== null && (encoded.length !== BASE64_BYTES || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))) return null;
    const png = encoded === null ? source : Buffer.from(encoded, "base64");
    if (png.length !== READER_ARTWORK_V1_BYTES || !png.subarray(0,8).equals(PNG_HEADER) ||
        png.readUInt32BE(16) !== 2000 || png.readUInt32BE(20) !== 1415 ||
        createHash("sha256").update(png).digest("hex") !== SHA256) return null;
    return png;
  } catch { return null; }
}
export async function readerArtworkReady(): Promise<boolean> {
  return Boolean(await loadReaderArtwork());
}
