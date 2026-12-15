import { NextResponse } from "next/server";

import { resolveLibraryInvite } from "@/lib/platform/library-private-invite";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", Vary: "Cookie" };

export async function GET() {
  const invite = await resolveLibraryInvite();
  if (!invite.signedIn) return NextResponse.json({ message: "Sign in required" }, { status: 401, headers });
  if (!invite.url) return NextResponse.json({ message: "No Library WhatsApp invite is available" }, { status: 404, headers });
  return NextResponse.redirect(invite.url, { status: 303, headers });
}
