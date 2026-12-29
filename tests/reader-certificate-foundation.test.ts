import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ issue: vi.fn(), guard: vi.fn() }));
vi.mock("@/lib/platform/reader-certificates", () => ({ issueReader: state.issue }));
vi.mock("@/lib/certificates/appreciation-admin", async original => {
  const actual = await original<typeof import("@/lib/certificates/appreciation-admin")>();
  return { ...actual, guardAppreciationAdmin: state.guard };
});
import { NextRequest } from "next/server";
import { readerDraft } from "@/lib/certificates/reader-fields";
import { generateReaderCode, normalizeReaderCode } from "@/lib/certificates/reader-verification";
import { readerBody } from "@/lib/certificates/reader-render";
import { readerArtworkReady } from "@/lib/certificates/reader-artwork";
import { POST } from "@/app/api/admin/certificates/reader/route";
const draft = {
  recipientFirstName: "QA_PERSON_401", recipientLastName: "QA_PERSON_402",
  bookTitle: "QA_BOOK_401", authorName: "QA_AUTHOR_401",
  readingMonth: "2026-12", awardDate: "2026-12-31",
};
describe("monthly book reader foundation", () => {
  it("validates only explicit manual award fields and calendar month/date", () => {
    expect(readerDraft.safeParse(draft).success).toBe(true);
    for (const readingMonth of ["2026-00", "2026-13", "2026-2", "2026-W50"])
      expect(readerDraft.safeParse({ ...draft, readingMonth }).success).toBe(false);
    expect(readerDraft.safeParse({ ...draft, awardDate: "2026-02-30" }).success).toBe(false);
    expect(readerDraft.safeParse({ ...draft, autoWinner: true }).success).toBe(false);
    expect(readerDraft.safeParse({ ...draft, bookTitle: " " }).success).toBe(false);
  });
  it("reserves a disjoint verification namespace without issuing an award", () => {
    const code = generateReaderCode(new Date("2026-12-01"));
    expect(code).toMatch(/^AS-READ-2026-/);
    expect(code.length).toBe(27);
    expect(normalizeReaderCode(code.toLowerCase())).toBe(code);
    expect(normalizeReaderCode("AS-APP-2026-AAAA-BBBB-CCCC")).toBeNull();
  });
  it("fails closed before issuance when exact private artwork is absent", async () => {
    vi.stubEnv("READER_V1_PATH","/does-not-exist/book-reader.png");
    expect(await readerArtworkReady()).toBe(false);
    state.guard.mockResolvedValue({ ok: true, access: { userId: "synthetic-admin" } });
    const response = await POST(new NextRequest("http://localhost/api/admin/certificates/reader", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true, submissionId: "c6d7c603-2fe0-4617-96ba-d145c59daee1", draft }),
    }));
    expect(response.status).toBe(503);
    expect(state.issue).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
  it("uses the exact month and award wording", () => {
    expect(readerBody(draft)).toContain("QA_BOOK_401 by QA_AUTHOR_401 during December, 2026");
    expect(readerBody(draft)).toContain("Best Book Reader of the Month!");
    expect(() => readerBody({...draft,readingMonth:"2026-13"})).toThrow();
  });
});
