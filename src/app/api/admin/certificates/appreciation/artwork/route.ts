import {
  appreciationJson, guardAppreciationAdmin, PRIVATE_APPRECIATION_HEADERS,
} from "@/lib/certificates/appreciation-admin";
import { loadAppreciationArtwork } from "@/lib/certificates/appreciation-artwork";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await guardAppreciationAdmin();
  if (!guard.ok) return guard.response;
  const background = await loadAppreciationArtwork();
  if (!background) return appreciationJson({ message: "Appreciation artwork unavailable" }, 503);
  return new Response(new Uint8Array(background), {
    headers: { ...PRIVATE_APPRECIATION_HEADERS, "Content-Type": "image/png", "X-Content-Type-Options": "nosniff" },
  });
}
