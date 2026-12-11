import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@emporio/database";
import { adjustProductStockWithParent } from "@/lib/stockDeduction";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { terminalId, token, sales } = body;

    if (!terminalId || !Array.isArray(sales)) {
      return NextResponse.json({ error: "terminalId e lista de sales são obrigatórios" }, { status: 400 });
    }

    const terminal = await prisma.pdvTerminal.findUnique({
      where: { id: terminalId },
    });

    if (!terminal || (terminal.token && terminal.token !== token)) {
      return NextResponse.json({ error: "Terminal inválido ou não autorizado" }, { status: 401 });
    }

    const companyId = terminal.companyId;
    if (!companyId) {
      return NextResponse.json({ error: "Terminal não vinculado a uma empresa" }, { status: 400 });
    }

    const syncedIds: string[] = [];

    // Busca um usuário padrão da empresa e caixa aberto atual
    const [defaultUser, openRegister] = await Promise.all([
      prisma.user.findFirst({ where: { companyId } }),
      prisma.cashRegister.findFirst({
        where: { companyId, status: "OPEN" },
        orderBy: { openingTime: "desc" },
        select: { id: true },
      }),
    ]);
    const fallbackUserId = defaultUser?.id || terminalId;

    for (const sale of sales) {
      try {
        // Verifica se a venda já foi importada anteriormente para evitar duplicidade
        const existing = await prisma.sale.findUnique({
          where: { id: sale.localId },
        });

        if (existing) {
          syncedIds.push(sale.localId);
          continue;
        }

        // Cria a venda e baixa estoque atomicamente na mesma transação
        await prisma.$transaction(async (tx) => {
          const itemIds: string[] = Array.from(new Set((sale.items || []).map((it: any) => String(it.productId))));
          const validProducts = await tx.product.findMany({
            where: { id: { in: itemIds }, companyId },
            select: { id: true },
          });
          if (validProducts.length !== itemIds.length) {
            throw new Error("Um ou mais produtos não pertencem à empresa do terminal");
          }

          await tx.sale.create({
            data: {
              id: sale.localId,
              companyId,
              userId: fallbackUserId,
              cashRegisterId: openRegister?.id || null,
              subtotal: sale.subtotal,
              discount: sale.discount || 0,
              total: sale.total,
              status: "COMPLETED",
              createdAt: sale.createdAt ? new Date(sale.createdAt) : new Date(),
              items: {
                create: (sale.items || []).map((it: any) => ({
                  productId: it.productId,
                  quantity: it.quantity,
                  unitPrice: it.unitPrice,
                  total: it.total,
                })),
              },
              payments: {
                create: (sale.payments || []).map((pm: any) => ({
                  amount: pm.amount,
                  paymentMethod: pm.method,
                })),
              },
            },
          });

          await adjustProductStockWithParent(
            tx,
            (sale.items || []).map((it: any) => ({
              productId: it.productId,
              quantity: Number(it.quantity || 0),
            })),
            "DECREMENT"
          );
        }, { maxWait: 15000, timeout: 30000 });

        syncedIds.push(sale.localId);
      } catch (saleErr) {
        console.error(`[PDV Sync Sales] Erro ao sincronizar venda ${sale.localId}:`, saleErr);
      }
    }

    if (syncedIds.length > 0) {
      revalidatePath("/");
      revalidatePath("/sales");
    }

    return NextResponse.json({ ok: true, syncedIds });
  } catch (err: any) {
    console.error("[PDV Sync Sales] Erro geral:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

