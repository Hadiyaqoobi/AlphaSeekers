import { NextRequest } from "next/server";
import { z } from "zod";
import { appreciationJson, guardAppreciationAdmin, isAppreciationJson } from "@/lib/certificates/appreciation-admin";
import { revokeReader } from "@/lib/platform/reader-certificates";
const revoke = z.strictObject({ reason: z.string().trim().max(300).regex(/^[^\u0000]*$/u).nullish() });
export async function POST(request: NextRequest, { params }: { params: { code: string } }) {
  const guard = await guardAppreciationAdmin();
  if (!guard.ok) return guard.response;
  if (!isAppreciationJson(request)) return appreciationJson({ message: "JSON body required" }, 415);
  const input = revoke.safeParse(await request.json().catch(() => null));
  if (!input.success) return appreciationJson({ message: "Invalid cancellation" }, 400);
  const result = await revokeReader(params.code, guard.access.userId, input.data.reason ?? null);
  if (!result) return appreciationJson({ message: "Certificate not found" }, 404);
  return appreciationJson(result);
}
