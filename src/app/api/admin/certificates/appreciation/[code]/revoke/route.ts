import type { NextRequest } from "next/server";
import { z } from "zod";

import { appreciationJson, guardAppreciationAdmin, isAppreciationJson } from "@/lib/certificates/appreciation-admin";
import { revokeAppreciation } from "@/lib/platform/appreciation-certificates";
import { recordAudit } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";

const revoke = z.strictObject({ reason: z.string().trim().max(300).regex(/^[^\u0000]*$/u).nullish() });

export async function POST(request: NextRequest, { params }: { params: { code: string } }) {
  const guard = await guardAppreciationAdmin();
  if (!guard.ok) return guard.response;
  if (!isAppreciationJson(request)) return appreciationJson({ message: "JSON body required" }, 415);
  const parsed = revoke.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return appreciationJson({ message: "Invalid cancellation" }, 400);
  const result = await revokeAppreciation(params.code, parsed.data.reason ?? null);
  if (!result) return appreciationJson({ message: "Certificate not found" }, 404);
  if (result.changed) {
    await recordAudit({
      actorId: guard.access.userId, actorEmail: guard.access.email, action: "certificate.revoke",
      targetType: "AppreciationCertificate", targetId: result.code, ipAddress: getClientIp(request),
    });
  }
  return appreciationJson({ changed: result.changed });
}
