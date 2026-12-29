import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { invalidatePublicCache } from "@/lib/platform/public-cache";
import { AccessError, requirePermission } from "@/lib/security/permissions";
import { getClientIp } from "@/lib/security/rate-limit";

const schema = z.object({
  teacherId: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(100).refine((name) => !/[\u0000-\u001f\u007f]/u.test(name)),
}).strict();

// Name correction is a constrained class-management action, not role management
// or teacher reassignment. Retain IDs, emails, certificates and all relations.
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  let access;
  try {
    access = await requirePermission("classes.edit");
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ message: error.message }, { status: error.status });
    throw error;
  }
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ message: "Invalid teacher name." }, { status: 400 });
  const { teacherId, name } = body.data;
  const result = await prisma.$transaction(async (tx) => {
    const teacher = await tx.user.findFirst({
      where: { id: teacherId, role: "TEACHER", teachingClasses: { some: { id: params.id } } },
      select: { name: true },
    });
    if (!teacher) return null;
    if (teacher.name === name) return { name, changed: false };
    const updated = await tx.user.updateMany({
      where: { id: teacherId, role: "TEACHER", name: teacher.name, teachingClasses: { some: { id: params.id } } },
      data: { name },
    });
    if (updated.count !== 1) return null;
    await tx.auditLog.create({
      data: { actorId: access.userId, actorEmail: access.email, action: "teacher.name.correct", targetType: "User",
        targetId: teacherId, details: JSON.stringify({ classId: params.id, previousName: teacher.name, name }),
        ipAddress: getClientIp(request) },
    });
    return { name, changed: true };
  });
  if (!result) return NextResponse.json({ message: "Teacher assignment or name changed; refresh the class and try again." }, { status: 409 });
  // User writes ordinarily do not invalidate this cache; a teacher name correction must.
  if (result.changed) invalidatePublicCache("landing");
  return NextResponse.json({ name: result.name });
}
