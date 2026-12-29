import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fa from "../messages/fa.json";
const mocks = vi.hoisted(() => ({ access: vi.fn(), create: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), revalidate: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/permissions", async (original) => ({
  ...await original<typeof import("@/lib/security/permissions")>(), getAccessControl: mocks.access,
}));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/prisma", () => ({
  prisma: { libraryCompletedBook: { create: mocks.create, updateMany: mocks.updateMany, findMany: mocks.findMany, findFirst: mocks.findFirst } },
}));
import { completedBookInput, normaliseRecordingUrl, validateBookPhoto } from "@/lib/platform/library-book-fields";
import { saveCompletedBook, withdrawCompletedBook } from "@/app/[locale]/library/book-actions";
import { getManagedCompletedBooks, getPublishedCompletedBooks } from "@/lib/platform/library-completed-books";
import { sanitiseBookPhoto } from "@/lib/platform/library-book-photo";
import { GET } from "@/app/api/library/completed-books/[id]/photo/route";
import { resetPublicCacheForTests } from "@/lib/platform/public-cache";
const book = {
  readingMonth: "2025-02", bookTitle: "QA_BOOK_001", completionDate: "2025-02-28",
  guestFirstName: "QA_PERSON_301", guestLastName: "QA_PERSON_302", guestProfession: "QA_PROFESSION_001", recordingUrl: "",
};
const form = (fields: Record<string,string>) => {
  const data = new FormData();
  for (const [key,value] of Object.entries(fields)) data.set(key,value);
  return data;
};
beforeEach(() => {
  vi.resetAllMocks();
  resetPublicCacheForTests();
  mocks.access.mockResolvedValue({ isAdmin:true, permissions:new Set(["library.edit"]), mustChangePassword:false, deactivated:false });
});
describe("Library archive", () => {
  it("supports both locales", () => {
    expect(Object.keys(en.library.completedBooks)).toEqual(Object.keys(fa.library.completedBooks));
  });
  it("rejects impossible and mismatched dates and not-video links", () => {
    expect(completedBookInput.safeParse(book).success).toBe(true);
    expect(completedBookInput.safeParse({...book,completionDate:"2025-02-30"}).success).toBe(false);
    expect(completedBookInput.safeParse({...book,readingMonth:"2025-03"}).success).toBe(false);
    expect(completedBookInput.safeParse({...book,recordingUrl:"https://youtube.com.example.test/watch?v=ABCDEFGHIJK"}).success).toBe(false);
    expect(normaliseRecordingUrl("https://youtu.be/ABCDEFGHIJK?si=secret")).toBe("https://www.youtube.com/watch?v=ABCDEFGHIJK");
  });
  it("requires permission and consent", async () => {
    mocks.access.mockResolvedValueOnce(null);
    await expect(saveCompletedBook("en",form({...book,confirmPublic:"yes"}))).rejects.toThrow("/en/login");
    await expect(saveCompletedBook("en",form(book))).rejects.toThrow("needConsent");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("creates a separate record, normalizes link and refreshes both locales", async () => {
    await expect(saveCompletedBook("en",form({...book,recordingUrl:"https://youtu.be/ABCDEFGHIJK",confirmPublic:"yes"}))).rejects.toThrow("bookSaved");
    expect(mocks.create).toHaveBeenCalledWith({data:{...book,completionDate:new Date("2025-02-28T00:00:00Z"),recordingUrl:"https://www.youtube.com/watch?v=ABCDEFGHIJK",publishedAt:expect.any(Date)}});
    expect(mocks.revalidate.mock.calls).toEqual([["/en/library"],["/fa/library"]]);
  });
  it("gives a clear duplicate month result and saves corrections to same record", async () => {
    mocks.create.mockRejectedValueOnce({code:"P2002"});
    await expect(saveCompletedBook("en",form({...book,confirmPublic:"yes"}))).rejects.toThrow("monthExists");
    mocks.updateMany.mockResolvedValue({count:1});
    await expect(saveCompletedBook("fa",form({...book,id:"one-book",confirmPublic:"yes",removePhoto:"yes"}))).rejects.toThrow("bookSaved");
    expect(mocks.updateMany).toHaveBeenCalledWith({where:{id:"one-book"}, data:expect.objectContaining({photo:null,photoContentType:null})});
    await expect(withdrawCompletedBook("en",form({id:"one-book"}))).rejects.toThrow("bookWithdrawn");
    expect(mocks.updateMany).toHaveBeenLastCalledWith({where:{id:"one-book",publishedAt:{not:null}},data:{publishedAt:null}});
  });
  it("public projection only includes published newest-first records, not photo bytes", async () => {
    mocks.findMany.mockResolvedValue([]);
    await getPublishedCompletedBooks();
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{publishedAt:{not:null}},orderBy:[{completionDate:"desc"},{id:"desc"}]}));
    expect(mocks.findMany.mock.calls[0][0].select.photo).toBeUndefined();
    await getManagedCompletedBooks();
    expect(mocks.findMany.mock.calls[1][0].where).toBeUndefined();
  });
  it("accepts a tiny synthetic PNG and returns only a published record's photo", async () => {
    const png = require("pngjs").PNG.sync.write({width:1,height:1,data:Buffer.from([255,0,0,255])}) as Buffer;
    const clean = sanitiseBookPhoto(png,"image/png");
    expect(clean).toBeTruthy();
    const data = form({...book,confirmPublic:"yes"});
    data.set("photo", new Blob([new Uint8Array(png)], {type:"image/png"}), "synthetic.png");
    await expect(saveCompletedBook("en",data)).rejects.toThrow("bookSaved");
    expect(mocks.create).toHaveBeenCalledWith({data:expect.objectContaining({photo:clean,photoContentType:"image/png"})});
    mocks.findFirst.mockResolvedValue({photo:new Uint8Array(png), photoContentType:"image/png"});
    const response = await GET(new Request("https://example.test/api/library"), {params:{id:"book-one"}});
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(png));
  });
  it("strips metadata before storing guest photos", () => {
    const png = require("pngjs").PNG.sync.write({width:1,height:1,data:Buffer.from([1,2,3,255])}) as Buffer;
    const payload = Buffer.from("tEXtComment\0private-location-synthetic");
    const len = Buffer.alloc(4); len.writeUInt32BE(payload.length-4);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(require("node:zlib").crc32(payload));
    const tagged = Buffer.concat([png.subarray(0,33),len,payload,crc,png.subarray(33)]);
    const clean = sanitiseBookPhoto(tagged,"image/png");
    expect(clean).toBeTruthy();
    expect(Buffer.from(clean!).includes(Buffer.from("private-location-synthetic"))).toBe(false);
  });
  it("rejects SVG, spoofed and oversize photos; withdrawn photo URL fails closed", async () => {
    const valid = require("pngjs").PNG.sync.write({width:1,height:1,data:Buffer.from([1,2,3,255])}) as Buffer;
    const tooWide = Buffer.from(valid); tooWide.writeUInt32BE(4096,16);
    const corrupt = Buffer.from(valid); corrupt[corrupt.length-1] ^= 255;
    expect(sanitiseBookPhoto(valid,"image/jpeg")).toBeNull();
    expect(sanitiseBookPhoto(tooWide,"image/png")).toBeNull();
    expect(sanitiseBookPhoto(corrupt,"image/png")).toBeNull();
    expect(validateBookPhoto(new Uint8Array([1]),"image/jpeg")).toBe(false);
    expect(validateBookPhoto(new Uint8Array([1]),"image/svg+xml")).toBe(false);
    expect(validateBookPhoto(new Uint8Array(524289),"image/png")).toBe(false);
    mocks.findFirst.mockResolvedValue(null);
    const response = await GET(new Request("https://example.test/api/library"), {params:{id:"book-one"}});
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:"book-one",publishedAt:{not:null}}}));
  });
});
