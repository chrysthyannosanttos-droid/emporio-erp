import { NextResponse } from "next/server";
import { validateActiveSession } from "@/actions/auth";
import { getSession, createSession } from "@/lib/session";
import { getUserEffectivePermissions } from "@/lib/permissions";
import { prisma } from "@emporio/database";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await validateActiveSession();
  if (!result.valid) {
    return NextResponse.json(result);
  }

  const session = await getSession();
  if (!session?.userId) {
    return NextResponse.json(result);
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, name: true, role: true, active: true },
  });

  if (!user || !user.active) {
    return NextResponse.json({ valid: false, reason: "USER_INACTIVE" });
  }

  // Se cargo ou nome mudou no banco, atualiza o cookie JWT em tempo real sem exigir novo login
  if (user.role !== session.role || user.name !== session.name) {
    await createSession({
      ...session,
      role: user.role,
      name: user.name,
    });
  }

  const effectivePermissions =
    user.role === "ADMIN" || Boolean(session.isSuperAdmin)
      ? ["*"]
      : await getUserEffectivePermissions(user.id).catch(() => []);

  const permissionsHash = `${user.role}:${[...effectivePermissions].sort().join(",")}`;

  return NextResponse.json({
    ...result,
    role: user.role,
    name: user.name,
    effectivePermissions,
    permissionsHash,
  });
}
