import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { APPRECIATION_ARTWORK_V1_BYTES, loadAppreciationArtwork } from "@/lib/certificates/appreciation-artwork";

let temporaryDir: string | undefined;
afterEach(async () => {
  vi.unstubAllEnvs();
  if (temporaryDir) await rm(temporaryDir, { recursive: true, force: true });
  temporaryDir = undefined;
});

async function fixtureFile(bytes?: Buffer | string) {
  temporaryDir = await mkdtemp(join(tmpdir(), "appreciation-artwork-test-"));
  const file = join(temporaryDir, "synthetic");
  if (bytes !== undefined) await writeFile(file, bytes);
  vi.stubEnv("APPRECIATION_V1_PATH", file);
}

describe("Appreciation private runtime artwork", () => {
  it("does not fall back to bundled art when private configuration is missing", async () => {
    await fixtureFile();
    expect(await loadAppreciationArtwork()).toBeNull();
  });

  it("rejects misconfigured size and wrong digest without returning bytes", async () => {
    const png = Buffer.alloc(APPRECIATION_ARTWORK_V1_BYTES);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
    png.writeUInt32BE(2000, 16);
    png.writeUInt32BE(1414, 20);
    await fixtureFile(png.toString("base64"));
    expect(await loadAppreciationArtwork()).toBeNull();
    await writeFile(join(temporaryDir!, "synthetic"), Buffer.alloc(510_000));
    expect(await loadAppreciationArtwork()).toBeNull();
  });
});
