import { NextResponse } from "next/server";
import { prisma } from "@emporio/database";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { terminalId, token, shift } = body;

    if (!terminalId || !shift) {
      return NextResponse.json({ error: "terminalId e shift são obrigatórios" }, { status: 400 });
    }

    const terminal = await prisma.pdvTerminal.findUnique({
      where: { id: terminalId },
    });

    if (!terminal || (terminal.token && terminal.token !== token)) {
      return NextResponse.json({ error: "Terminal inválido ou não autorizado" }, { status: 401 });
    }

    const companyId = terminal.companyId;
    if (!companyId) {
      return NextResponse.json({ error: "Terminal sem empresa vinculada" }, { status: 400 });
    }

    const defaultUser = await prisma.user.findFirst({
      where: { companyId },
    });
    const fallbackUserId = defaultUser?.id || terminalId;

    // Procura ou cria o CashRegister e movimentações em uma única transação
    const register = await prisma.$transaction(async (tx) => {
      let reg = await tx.cashRegister.findUnique({
        where: { id: shift.id },
      });

      if (!reg) {
        reg = await tx.cashRegister.create({
          data: {
            id: shift.id,
            companyId,
            operatorId: fallbackUserId,
            initialValue: shift.initialBalance || 0,
            openingTime: shift.openedAt ? new Date(shift.openedAt) : new Date(),
            closingTime: shift.closedAt ? new Date(shift.closedAt) : null,
            finalValue: shift.finalCounted?.total ? shift.finalCounted.total : null,
            expectedValue: shift.expectedCash || null,
            status: shift.status === "CLOSED" ? "CLOSED" : "OPEN",
          },
        });
      } else {
        if (reg.companyId !== companyId) {
          throw new Error("Caixa pertence a outra empresa");
        }
        reg = await tx.cashRegister.update({
          where: { id: shift.id },
          data: {
            closingTime: shift.closedAt ? new Date(shift.closedAt) : reg.closingTime,
            finalValue: shift.finalCounted?.total ? shift.finalCounted.total : reg.finalValue,
            expectedValue: shift.expectedCash || reg.expectedValue,
            status: shift.status === "CLOSED" ? "CLOSED" : reg.status,
          },
        });
      }

      if (Array.isArray(shift.movements)) {
        for (const mov of shift.movements) {
          const existingMov = await tx.cashMovement.findUnique({
            where: { id: mov.id },
          });

          if (!existingMov) {
            await tx.cashMovement.create({
              data: {
                id: mov.id,
                cashRegisterId: reg.id,
                userId: fallbackUserId,
                type: mov.type === "WITHDRAWAL" ? "SANGRIA" : "SUPRIMENTO",
                amount: mov.amount,
                description: mov.reason || mov.type,
                timestamp: mov.createdAt ? new Date(mov.createdAt) : new Date(),
              },
            });
          }
        }
      }

      return reg;
    }, { maxWait: 15000, timeout: 30000 });

    return NextResponse.json({ ok: true, shiftId: register.id });
  } catch (err: any) {
    console.error("[PDV Sync Shift] Erro:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

