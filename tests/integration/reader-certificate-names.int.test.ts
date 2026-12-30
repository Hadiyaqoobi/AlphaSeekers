import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/certificates/reader-artwork", () => ({ BOOK_READER_LAYOUT_V1: 1, readerArtworkReady: async () => true }));
import { readerDraft } from "@/lib/certificates/reader-fields";
import { findReaderForVerify, getReaderPrintForStaff, issueReader } from "@/lib/platform/reader-certificates";
import { prisma } from "@/lib/prisma";

const suite = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;
const actor = "test-reader-name-casing-fixture";
const draft = readerDraft.parse({ recipientFirstName:"synthetic", recipientLastName:"READER", bookTitle:"test book", authorName:"test author", readingMonth:"2026-12", awardDate:"2026-12-30" });
const cleanup = async () => {
  await prisma.bookReaderCertificate.deleteMany({where:{issuedById:actor}});
  await prisma.auditLog.deleteMany({where:{actorId:actor}});
};
suite("Reader certificate new and historical display names", () => {
  beforeEach(cleanup); afterAll(cleanup);
  it("persists the approved preview and exposes the same names to print, download, email and verification", async () => {
    const submissionId="123e4567-e89b-42d3-a456-426614174110";
    const result=await issueReader({...draft,recipientFirstName:"synthetic",recipientLastName:"READER"},actor,submissionId);
    expect(result.kind).toBe("issued");
    if(result.kind!=="issued") throw new Error("not issued");
    const expected={recipientFirstName:"Synthetic",recipientLastName:"Reader"};
    expect(await getReaderPrintForStaff(result.code)).toMatchObject(expected);
    expect(await findReaderForVerify(result.code)).toMatchObject(expected);
    expect(await issueReader(draft,actor,submissionId)).toMatchObject({kind:"replayed",code:result.code});
    expect(await issueReader({...draft,recipientLastName:"Different"},actor,submissionId)).toEqual({kind:"conflict"});
    expect(await prisma.bookReaderCertificate.count({where:{issuedById:actor}})).toBe(1);
  });
  it("preserves a pre-change lowercase award and QR on replay", async () => {
    const submissionId="123e4567-e89b-42d3-a456-426614174111";
    const id=createHash("sha256").update(JSON.stringify(["reader",actor,submissionId])).digest("hex");
    const code="AS-READ-2026-0000-0000-0001";
    await prisma.bookReaderCertificate.create({data:{...draft,id,code,issuedById:actor,layoutVersion:1,recipientFirstName:"synthetic",recipientLastName:"reader"}});
    const old=await getReaderPrintForStaff(code);
    expect(old).toMatchObject({recipientFirstName:"synthetic",recipientLastName:"reader",layoutVersion:1});
    expect(await issueReader(draft,actor,submissionId)).toMatchObject({kind:"replayed",code});
    expect(await getReaderPrintForStaff(code)).toEqual(old);
  });
});
