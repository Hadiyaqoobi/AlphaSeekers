"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAccessControl } from "@/lib/security/permissions";
import { canDelegateLibrary } from "@/lib/platform/library-delegation-access";
import { updateLibraryManager } from "@/lib/platform/library-delegation";

const input = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).email(),
  confirmation: z.string().trim().toLowerCase().max(254).email(),
  intent: z.enum(["grant", "revoke"]),
  confirmed: z.literal("yes"),
}).refine((v) => v.email === v.confirmation);

export async function manageLibraryDelegation(locale: string, form: FormData) {
  const path = `/${locale === "fa" ? "fa" : "en"}/library`;
  // Never reflect a target email or other personal data in a URL.
  const finish = (status: string): never => redirect(`${path}?delegationResult=${status}#library-delegation`);
  if (!canDelegateLibrary(await getAccessControl())) redirect(path);
  const fields = input.safeParse({
    email: form.get("email"), confirmation: form.get("confirmation"),
    intent: form.get("intent"), confirmed: form.get("confirmed"),
  });
  if (!fields.success) return finish("invalid");
  let result: string;
  try {
    result = await updateLibraryManager(fields.data.email, fields.data.intent);
  } catch {
    // No success display on an aborted transaction (including a failed audit).
    return finish("failed");
  }
  if (result === "granted" || result === "revoked") {
    revalidatePath("/en/library");
    revalidatePath("/fa/library");
  }
  return finish(result);
}
