import { NextResponse } from "next/server";
import { setupDemonstrativoAndCleanReal } from "@/actions/maintenance";
import { getSession } from "@/lib/session";

export async function GET() {
  try {
    const session = await getSession();
    const isAuthorized = Boolean(session?.isSuperAdmin) || session?.role === "SUPER_ADMIN";

    if (!isAuthorized) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
    }

    const result = await setupDemonstrativoAndCleanReal(session?.companyId);
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST() {
  return GET();
}

