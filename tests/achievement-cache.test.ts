import { afterEach, describe, expect, it, vi } from "vitest";

import { invalidatePublicCache, readThroughPublicCache, refreshPublicCache, resetPublicCacheForTests } from "@/lib/platform/public-cache";

const list = (loader: () => Promise<string[]>) =>
  readThroughPublicCache("achievements", "public", loader, { failClosed: true });

afterEach(() => {
  resetPublicCacheForTests();
  vi.useRealTimers();
});

describe("Public achievements publication cache", () => {
  it("limits the gallery to 30 seconds without changing unrelated public scopes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const before = Date.now();
    const featured = (load: () => Promise<string[]>) =>
      readThroughPublicCache("achievements", "limited", load, { failClosed: true, maxTtlMs: 30_000 });
    await featured(async () => ["old public list"]);
    await readThroughPublicCache("landing", "normal", async () => ["old class list"]);
    vi.setSystemTime(before + 29_999);
    await expect(featured(async () => [])).resolves.toEqual(["old public list"]);
    vi.setSystemTime(before + 30_000);
    await expect(featured(async () => [])).resolves.toEqual([]);
    await expect(readThroughPublicCache("landing", "normal", async () => [])).resolves.toEqual(["old class list"]);
  });

  it("does not serve a revoked result when the database cannot reload", async () => {
    await expect(list(async () => ["prior listing"])).resolves.toEqual(["prior listing"]);
    invalidatePublicCache("achievements");
    await expect(list(async () => { throw new Error("unavailable"); })).rejects.toThrow("unavailable");
  });

  it("does not serve an in-flight result when invalidated during the read", async () => {
    let finish!: (rows: string[]) => void;
    const delay = new Promise<string[]>((resolve) => { finish = resolve; });
    const request = list(() => delay);
    const error = expect(request).rejects.toThrow("invalidated during refresh");
    invalidatePublicCache("achievements");
    finish(["no longer approved"]);
    await error;
    await expect(list(async () => [])).resolves.toEqual([]);
  });

  it("never returns stale data joined during a scheduled refresh", async () => {
    let finish: ((rows: string[]) => void) | undefined;
    const load = () => finish === undefined ? Promise.resolve(["formerly approved"]) :
      new Promise<string[]>((resolve) => { finish = resolve; });
    await list(load);
    finish = () => undefined;
    const scheduled = refreshPublicCache();
    invalidatePublicCache("achievements");
    const request = list(async () => []);
    const error = expect(request).rejects.toThrow("invalidated during refresh");
    finish(["no longer approved"]);
    await error;
    await expect(scheduled).resolves.toEqual({ refreshed: 0, failed: 1 });
    await expect(list(async () => [])).resolves.toEqual([]);
  });
});
