import "server-only";

import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

export const APPRECIATION_ARTWORK_V1_BYTES = 379_646;
const BASE64_BYTES = 4 * Math.ceil(APPRECIATION_ARTWORK_V1_BYTES / 3);
const ASSET_SHA256 = "8dead3d3d64b5b871d77a3f63fd4426efc0fe190b3860fe404d96274f0341b90";
const DEFAULT_RENDER_FILE = "/etc/secrets/alphaseekers-appreciation-v1.png.b64";
const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Read private runtime configuration only. Do not embed artwork or signatures
 * in this public repo, or pass configured paths to a client, logger, or build. */
export async function loadAppreciationArtwork() {
  const file = process.env.APPRECIATION_V1_PATH || DEFAULT_RENDER_FILE;
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size <= 0 || info.size > BASE64_BYTES + 2) return null;
    const source = await readFile(file);
    if (source.length > BASE64_BYTES + 2) return null;
    const isPng = source.subarray(0, header.length).equals(header);
    const encoded = isPng ? null : source.toString("ascii").trim();
    if (encoded !== null && (encoded.length !== BASE64_BYTES || !/^[A-Za-z0-9+/]+={1,2}$/.test(encoded))) return null;
    const png = encoded === null ? source : Buffer.from(encoded, "base64");
    if (png.length !== APPRECIATION_ARTWORK_V1_BYTES || !png.subarray(0, header.length).equals(header) ||
        png.readUInt32BE(16) !== 2000 || png.readUInt32BE(20) !== 1414 ||
        createHash("sha256").update(png).digest("hex") !== ASSET_SHA256) return null;
    return png;
  } catch {
    // Missing, inaccessible or corrupt runtime configuration fails closed.
    return null;
  }
}
