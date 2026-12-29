import { NextRequest } from "next/server";
import { z } from "zod";
import { appreciationJson, guardAppreciationAdmin, isAppreciationJson } from "@/lib/certificates/appreciation-admin";
import { readerDraft } from "@/lib/certificates/reader-fields";
import { readerArtworkReady } from "@/lib/certificates/reader-artwork";
import { issueReader } from "@/lib/platform/reader-certificates";
const submission = z.strictObject({ confirmed: z.literal(true), submissionId: z.uuid(), draft: readerDraft });
export async function POST(request: NextRequest) {
  const guard = await guardAppreciationAdmin();
  if (!guard.ok) return guard.response;
  if (!isAppreciationJson(request)) return appreciationJson({ message: "JSON body required" }, 415);
  const input = submission.safeParse(await request.json().catch(() => null));
  if (!input.success) return appreciationJson({ message: "Invalid reader award details" }, 400);
  if (!(await readerArtworkReady())) return appreciationJson({ message: "Book Reader artwork unavailable" }, 503);
  const result = await issueReader(input.data.draft, guard.access.userId, input.data.submissionId);
  if (result.kind === "unavailable") return appreciationJson({ message: "Book Reader artwork unavailable" }, 503);
  if (result.kind === "conflict") return appreciationJson({ message: "Request already used for a different or cancelled award" }, 409);
  return appreciationJson({ code: result.code, replayed: result.kind === "replayed" }, result.kind === "issued" ? 201 : 200);
}
