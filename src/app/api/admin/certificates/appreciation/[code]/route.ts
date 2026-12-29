import type { NextRequest } from "next/server";

import { loadAppreciationArtwork } from "@/lib/certificates/appreciation-artwork";
import { appreciationJson, guardAppreciationAdmin } from "@/lib/certificates/appreciation-admin";
import { getAppreciationPrintForStaff } from "@/lib/platform/appreciation-certificates";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, { params }: { params: { code: string } }) {
  const guard = await guardAppreciationAdmin();
  if (!guard.ok) return guard.response;
  if (!(await loadAppreciationArtwork())) return appreciationJson({ message: "Appreciation artwork unavailable" }, 503);
  const content = await getAppreciationPrintForStaff(params.code);
  return content ? appreciationJson({ content }) : appreciationJson({ message: "No printable award" }, 404);
}
