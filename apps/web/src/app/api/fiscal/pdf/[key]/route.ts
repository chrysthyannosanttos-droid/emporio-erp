import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { generateDanfePdfByAccessKey } from "@/lib/danfeService";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ key: string }> }
) {
  try {
    const session = await getSession();
    if (!session?.companyId) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
    }

    const { key } = await params;
    const pdf = await generateDanfePdfByAccessKey(key, session.companyId);
    if (!pdf) {
      return NextResponse.json({ error: "DANFE não encontrada" }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(pdf.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${pdf.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao gerar PDF da DANFE" },
      { status: 500 }
    );
  }
}
