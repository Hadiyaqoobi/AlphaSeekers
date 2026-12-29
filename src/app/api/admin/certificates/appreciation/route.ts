import type { NextRequest } from "next/server";
import { z } from "zod";

import { loadAppreciationArtwork } from "@/lib/certificates/appreciation-artwork";
import { appreciationJson, guardAppreciationAdmin, isAppreciationJson } from "@/lib/certificates/appreciation-admin";
import { appreciationDraft } from "@/lib/certificates/appreciation-fields";
import { issueAppreciation } from "@/lib/platform/appreciation-certificates";
import { recordAudit } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";

import { emailStandaloneCertificate } from "@/lib/platform/standalone-certificate-email";

const submission = z.strictObject({ confirmed: z.literal(true), submissionId: z.uuid(), draft: appreciationDraft });

export async function POST(request: NextRequest) {
  const guard = await guardAppreciationAdmin();
  if (!guard.ok) return guard.response;
  if (!isAppreciationJson(request)) return appreciationJson({ message: "JSON body required" }, 415);
  const input = submission.safeParse(await request.json().catch(() => null));
  if (!input.success) return appreciationJson({ message: "Invalid award details" }, 400);
  if (!(await loadAppreciationArtwork())) return appreciationJson({ message: "Appreciation artwork unavailable" }, 503);
  const { access } = guard;
  const result = await issueAppreciation(input.data.draft, access.userId, input.data.submissionId);
  if (result.kind === "conflict") return appreciationJson({ message: "This request was already used for a different or cancelled award" }, 409);
  if (result.kind === "issued") {
    await recordAudit({
      actorId: access.userId, actorEmail: access.email, action: "certificate.issue",
      targetType: "AppreciationCertificate", targetId: result.code, ipAddress: getClientIp(request),
    });
  }
  const emailDeliveryState = result.kind === "replayed" ? result.emailDeliveryState :
    input.data.draft.recipientEmail ? await emailStandaloneCertificate("appreciation",result.code).catch(() => "UNCONFIRMED") : null;
  return appreciationJson({ code: result.code, replayed: result.kind === "replayed", emailDeliveryState }, result.kind === "issued" ? 201 : 200);
}
