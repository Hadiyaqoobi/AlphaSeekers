import { NextResponse } from "next/server";

import { AccessError, requirePermission } from "@/lib/security/permissions";

export const PRIVATE_APPRECIATION_HEADERS = { "Cache-Control": "private, no-store" };

export function appreciationJson(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: PRIVATE_APPRECIATION_HEADERS });
}

export function isAppreciationJson(request: Request) {
  return request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() === "application/json";
}

export async function guardAppreciationAdmin() {
  try {
    const access = await requirePermission("classes.edit");
    if (access.isAdmin) return { ok: true, access } as const;
    return { ok: false, response: appreciationJson({ message: "Admin access only" }, 403) } as const;
  } catch (error) {
    if (error instanceof AccessError) {
      return { ok: false, response: appreciationJson({ message: error.message }, error.status) } as const;
    }
    throw error;
  }
}
