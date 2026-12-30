import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { appreciationDraft } from "@/lib/certificates/appreciation-fields";
import {
  APPRECIATION_VERIFY_SELECT,
  toAppreciationVerification,
} from "@/lib/certificates/appreciation-verification";
import {
  findAppreciationForVerify, getAppreciationPrintForStaff, issueAppreciation, revokeAppreciation,
} from "@/lib/platform/appreciation-certificates";
import { findCertificateForVerify } from "@/lib/platform/certificates";
import { prisma } from "@/lib/prisma";

const suite = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;
const base = {
  ...appreciationDraft.parse({
    recipientFirstName: "Test", recipientLastName: "Contributor", reason: "Synthetic private print text",
    awardDate: "2028-02-29", instructorName: "Synthetic optional instructor",
  }),
  layoutVersion: 1,
  issuedById: "test-appreciation-fixture",
};
const code = "AS-APP-2028-0000-0000-0001";

suite("Appreciation persistence against Postgres", () => {
  const cleanup = async () => {
    await prisma.appreciationCertificate.deleteMany({ where: { issuedById: base.issuedById } });
  };
  beforeEach(cleanup);
  afterAll(cleanup);

  it("stores a date-only award with no required account/course/instructor without using the legacy lookup", async () => {
    const created = await prisma.appreciationCertificate.create({
      data: { ...base, code, instructorName: null, issuedAt: new Date("2028-03-01T02:00:00.000Z") },
    });
    expect(created.awardDate.toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(created.issuedAt.toISOString()).toBe("2028-03-01T02:00:00.000Z");
    expect(created.instructorName).toBeNull();
    // Appreciation has an independent lookup; the legacy path stays unchanged.
    expect(await findCertificateForVerify(code)).toBeNull();
  });

  it("stores independently issued awards for the same named recipient, but keeps codes unique", async () => {
    await prisma.appreciationCertificate.create({ data: { ...base, code } });
    await expect(prisma.appreciationCertificate.create({ data: { ...base, code } })).rejects.toMatchObject({ code: "P2002" });
    const distinct = await prisma.appreciationCertificate.create({ data: { ...base, code: "AS-APP-2028-0000-0000-0002" } });
    expect(distinct.code).not.toBe(code);
    expect(await prisma.appreciationCertificate.count({ where: { issuedById: base.issuedById } })).toBe(2);
  });

  it("rejects class namespaces and requires a positive explicit layout version", async () => {
    await expect(prisma.appreciationCertificate.create({
      data: { ...base, code: "AS-2028-0000-0001" },
    })).rejects.toThrow("AppreciationCertificate_code_namespace");
    await expect(prisma.appreciationCertificate.create({
      data: { ...base, code, layoutVersion: 0 },
    })).rejects.toThrow("AppreciationCertificate_layout_version");
  });

  it("projects neither the reason nor instructor nor cancellation note from a stored record", async () => {
    const revokedAt = new Date("2028-03-02T00:00:00.000Z");
    await prisma.appreciationCertificate.create({
      data: { ...base, code, revokedAt, revokedReason: "Private cancellation note" },
    });
    const row = await prisma.appreciationCertificate.findUniqueOrThrow({
      where: { code }, select: APPRECIATION_VERIFY_SELECT,
    });
    expect(Object.keys(row).sort()).toEqual(Object.keys(APPRECIATION_VERIFY_SELECT).sort());
    expect(toAppreciationVerification(row)).toEqual({
      kind: "APPRECIATION", code, recipientName: "Test Contributor", awardDate: "2028-02-29",
      revokedAt: "2028-03-02T00:00:00.000Z",
    });
  });

  it("deduplicates concurrent retries, protects altered replays, and lets staff issue a distinct award", async () => {
    const { layoutVersion: _layout, issuedById, ...draft } = base;
    draft.recipientFirstName = "test";
    draft.recipientLastName = "contributor";
    const request = "123e4567-e89b-42d3-a456-426614174000";
    const results = await Promise.all([issueAppreciation(draft, issuedById, request), issueAppreciation(draft, issuedById, request)]);
    expect(results.map((item) => item.kind).sort()).toEqual(["issued", "replayed"]);
    const issued = results.find((item) => item.kind === "issued");
    expect(issued?.code).toMatch(/^AS-APP-/);
    expect(await getAppreciationPrintForStaff(issued!.code)).toMatchObject({ layoutVersion: 3, recipientFirstName: "Test", recipientLastName: "Contributor" });
    expect(await issueAppreciation({ ...draft, reason: "Changed reason" }, issuedById, request)).toEqual({ kind: "conflict" });
    const fresh = await issueAppreciation(draft, issuedById, "123e4567-e89b-42d3-a456-426614174001");
    expect(fresh.kind).toBe("issued");
    expect(await prisma.appreciationCertificate.count({ where: { issuedById } })).toBe(2);
  });

  it("replays an old lowercase award without changing its printed name or code", async () => {
    const {layoutVersion: _layout, issuedById, ...draft} = base;
    const submissionId = "123e4567-e89b-42d3-a456-426614174009";
    const id = createHash("sha256").update(JSON.stringify([issuedById, submissionId])).digest("hex");
    await prisma.appreciationCertificate.create({data:{...base,id,code,recipientFirstName:"test",recipientLastName:"contributor"}});
    const old = await getAppreciationPrintForStaff(code);
    expect(await issueAppreciation(draft,issuedById,submissionId)).toMatchObject({kind:"replayed",code});
    expect(await getAppreciationPrintForStaff(code)).toEqual(old);
    expect(old).toMatchObject({recipientFirstName:"test",recipientLastName:"contributor",layoutVersion:1});
    expect(await issueAppreciation({...draft,recipientLastName:"Different"},issuedById,submissionId)).toEqual({kind:"conflict"});
  });

  it("keeps version two printable with its original layout and QR code after v3 issuance", async () => {
    await prisma.appreciationCertificate.create({ data: { ...base, code, layoutVersion: 2 } });
    const original = await getAppreciationPrintForStaff(code);
    const { layoutVersion: _layout, issuedById, ...draft } = base;
    await issueAppreciation(draft, issuedById, "123e4567-e89b-42d3-a456-426614174002");
    expect(original?.layoutVersion).toBe(2);
    expect(await getAppreciationPrintForStaff(code)).toEqual(original);
  });

  it("keeps printable fields private and invalidates a cached verification as soon as staff cancel", async () => {
    await prisma.appreciationCertificate.create({ data: { ...base, code } });
    const publicView = await findAppreciationForVerify(code);
    expect(publicView).toEqual({
      kind: "APPRECIATION", code, recipientName: "Test Contributor", awardDate: "2028-02-29", revokedAt: null,
    });
    const print = await getAppreciationPrintForStaff(code);
    expect(print).toMatchObject({ code, instructorName: base.instructorName, reason: base.reason, layoutVersion: 1 });
    expect(print?.qr.length).toBeGreaterThan(20);
    expect(await revokeAppreciation(code, "Private cancellation")).toEqual({ code, changed: true });
    expect(await getAppreciationPrintForStaff(code)).toBeNull();
    expect(await findAppreciationForVerify(code)).toEqual({ ...publicView, revokedAt: expect.any(String) });
    expect(await revokeAppreciation(code, "Do not mutate existing cancellation")).toEqual({ code, changed: false });
    expect((await prisma.appreciationCertificate.findUniqueOrThrow({ where: { code } })).revokedReason).toBe("Private cancellation");
  });
});
