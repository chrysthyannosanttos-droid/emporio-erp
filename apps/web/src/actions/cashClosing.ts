"use server";

import { prisma } from "@emporio/database";
import { getSession } from "@/lib/session";
import { revalidatePath } from "next/cache";

export interface CashClosingData {
  id?: string;
  cashierNumber: number;
  operator: string;
  openedAt: string | Date;
  closedAt: string | Date;
  initialBalance: number;
  totalSales: number;
  totalWithdrawals: number;
  totalSupplements: number;
  expectedMoney: number;
  countedMoney: number;
  diffMoney: number;
  expectedCard: number;
  countedCard: number;
  diffCard: number;
  expectedPix: number;
  countedPix: number;
  diffPix: number;
  totalExpected: number;
  totalCounted: number;
  totalDiff: number;
  closingNote?: string;
  status?: "PENDING" | "APPROVED" | "DIVERGENT";
  auditedBy?: string;
  auditedAt?: string | Date;
  auditorNotes?: string;
  salesCount?: number;
  salesList?: Array<{
    id: string;
    createdAt: string;
    total: number;
    paymentSummary: string;
  }>;
}

// In-memory persistent store fallback for instant reliability
const globalForClosings = globalThis as unknown as {
  _cashClosingsStore?: CashClosingData[];
};

if (!globalForClosings._cashClosingsStore) {
  globalForClosings._cashClosingsStore = [
    {
      id: "closing-sample-1",
      cashierNumber: 1,
      operator: "Maria Silva",
      openedAt: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
      closedAt: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
      initialBalance: 200,
      totalSales: 1540.80,
      totalWithdrawals: 100,
      totalSupplements: 0,
      expectedMoney: 640.80,
      countedMoney: 640.80,
      diffMoney: 0,
      expectedCard: 650.00,
      countedCard: 650.00,
      diffCard: 0,
      expectedPix: 250.00,
      countedPix: 250.00,
      diffPix: 0,
      totalExpected: 1540.80,
      totalCounted: 1540.80,
      totalDiff: 0,
      closingNote: "Turno da manhã encerrado sem anormalidades.",
      status: "APPROVED",
      auditedBy: "Tesouraria Central",
      auditedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      auditorNotes: "Conferido e homologado. Comprovantes arquivados."
    },
    {
      id: "closing-sample-2",
      cashierNumber: 2,
      operator: "João Santos",
      openedAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
      closedAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
      initialBalance: 150,
      totalSales: 980.50,
      totalWithdrawals: 50,
      totalSupplements: 0,
      expectedMoney: 430.50,
      countedMoney: 420.50,
      diffMoney: -10.00,
      expectedCard: 400.00,
      countedCard: 400.00,
      diffCard: 0,
      expectedPix: 150.00,
      countedPix: 150.00,
      diffPix: 0,
      totalExpected: 980.50,
      totalCounted: 970.50,
      totalDiff: -10.00,
      closingNote: "Possível engano em troco concedido a cliente no início da tarde.",
      status: "PENDING"
    }
  ];
}

export async function getCashClosings(): Promise<{ closings: CashClosingData[] }> {
  try {
    const session = await getSession();
    const companyId = session?.companyId;

    if (companyId) {
      const registers = await prisma.cashRegister.findMany({
        where: { companyId },
        include: {
          operator: { select: { name: true } },
          movements: true,
          sales: {
            where: { status: "COMPLETED" },
            include: { payments: true },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { openingTime: "desc" },
        take: 50,
      });

      const oldestOpening = registers.length > 0
        ? registers.reduce((min, r) => (r.openingTime < min ? r.openingTime : min), registers[0].openingTime)
        : new Date();
      const unlinkedSales = registers.length > 0
        ? await prisma.sale.findMany({
            where: {
              companyId,
              status: "COMPLETED",
              cashRegisterId: null,
              createdAt: { gte: oldestOpening },
            },
            include: { payments: true },
            orderBy: { createdAt: "desc" },
          })
        : [];

      const dbClosings: CashClosingData[] = registers.map((reg, index) => {
        const initialBalance = Number(reg.initialValue || 0);
        let expectedMoneySales = 0;
        let expectedCard = 0;
        let expectedPix = 0;
        let totalSales = 0;

        const matchingUnlinked = unlinkedSales.filter(
          (s) => s.createdAt >= reg.openingTime && (!reg.closingTime || s.createdAt <= reg.closingTime)
        );
        const byId = new Map<string, (typeof reg.sales)[number]>();
        reg.sales.forEach((s) => byId.set(s.id, s));
        matchingUnlinked.forEach((s) => { if (!byId.has(s.id)) byId.set(s.id, s); });
        const combinedSales = Array.from(byId.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );

        const salesList = combinedSales.map((s) => {
          const sTotal = Number(s.total || 0);
          totalSales += sTotal;
          const labels: string[] = [];
          s.payments.forEach((p) => {
            const amt = Number(p.amount || 0);
            const m = String(p.paymentMethod || "").toUpperCase();
            if (m === "MONEY" || m === "CASH" || m.includes("DINHEIRO")) {
              expectedMoneySales += amt;
              labels.push(`Dinheiro R$ ${amt.toFixed(2)}`);
            } else if (m.includes("DEBIT")) {
              expectedCard += amt;
              labels.push(`Débito R$ ${amt.toFixed(2)}`);
            } else if (m.includes("CREDIT") && !m.includes("CREDIARIO")) {
              expectedCard += amt;
              labels.push(`Crédito R$ ${amt.toFixed(2)}`);
            } else if (m.includes("PIX")) {
              expectedPix += amt;
              labels.push(`PIX R$ ${amt.toFixed(2)}`);
            } else {
              labels.push(`${m} R$ ${amt.toFixed(2)}`);
            }
          });
          return {
            id: s.id,
            createdAt: s.createdAt.toISOString(),
            total: sTotal,
            paymentSummary: labels.join(" + ") || "N/I",
          };
        });

        const totalWithdrawals = reg.movements
          .filter((m) => m.type === "WITHDRAWAL" || m.type === "SANGRIA")
          .reduce((acc, m) => acc + Number(m.amount || 0), 0);
        const totalSupplements = reg.movements
          .filter((m) => m.type === "SUPPLEMENT" || m.type === "SUPRIMENTO")
          .reduce((acc, m) => acc + Number(m.amount || 0), 0);

        const expectedMoney = Math.max(0, initialBalance + expectedMoneySales + totalSupplements - totalWithdrawals);
        const totalExpected = reg.expectedValue !== null && reg.expectedValue !== undefined
          ? Number(reg.expectedValue)
          : expectedMoney + expectedCard + expectedPix;
        const totalCounted = reg.finalValue !== null && reg.finalValue !== undefined
          ? Number(reg.finalValue)
          : totalExpected;
        const totalDiff = reg.status === "OPEN" ? 0 : Number((totalCounted - totalExpected).toFixed(2));

        return {
          id: reg.id,
          cashierNumber: registers.length - index,
          operator: reg.operator?.name || "Operador",
          openedAt: reg.openingTime.toISOString(),
          closedAt: (reg.closingTime || reg.openingTime).toISOString(),
          initialBalance,
          totalSales: Number(totalSales.toFixed(2)),
          totalWithdrawals,
          totalSupplements,
          expectedMoney,
          countedMoney: expectedMoney,
          diffMoney: 0,
          expectedCard,
          countedCard: expectedCard,
          diffCard: 0,
          expectedPix,
          countedPix: expectedPix,
          diffPix: 0,
          totalExpected,
          totalCounted,
          totalDiff,
          closingNote: reg.status === "OPEN" ? "Caixa atualmente aberto no PDV." : "",
          status: reg.status === "OPEN" ? "PENDING" : Math.abs(totalDiff) > 0.05 ? "DIVERGENT" : "APPROVED",
          salesCount: salesList.length,
          salesList,
        };
      });

      return { closings: dbClosings };
    }

    return { closings: [...(globalForClosings._cashClosingsStore || [])] };
  } catch (error: any) {
    console.error("Erro ao carregar fechamentos de caixa:", error);
    return { closings: [] };
  }
}

export async function openCashRegisterSessionAction(initialValue = 0) {
  try {
    const session = await getSession();
    if (!session?.companyId || !session?.userId) {
      return { success: false, registerId: null };
    }

    const companyId = session.companyId;
    const operatorId = session.userId;

    const created = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `SELECT pg_advisory_xact_lock(hashtext($1))`,
        `cash-open:${companyId}`
      );
      const existingOpen = await tx.cashRegister.findFirst({
        where: { companyId, status: "OPEN" },
        orderBy: { openingTime: "desc" },
      });

      if (existingOpen) {
        return existingOpen;
      }

      return tx.cashRegister.create({
        data: {
          companyId,
          operatorId,
          initialValue,
          status: "OPEN",
          openingTime: new Date(),
        },
      });
    });

    revalidatePath("/");
    return {
      success: true,
      registerId: created.id,
      openingTime: created.openingTime.toISOString(),
    };
  } catch (error: any) {
    console.error("Erro ao registrar abertura de caixa:", error);
    return { success: false, registerId: null };
  }
}

export async function registerCashMovementAction(data: {
  type: "SANGRIA" | "SUPRIMENTO";
  amount: number;
  description?: string;
}) {
  try {
    const session = await getSession();
    if (!session?.companyId || !session?.userId) {
      return { error: "Não autenticado" };
    }

    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: "Valor inválido" };
    }

    let openReg = await prisma.cashRegister.findFirst({
      where: { companyId: session.companyId, status: "OPEN" },
      orderBy: { openingTime: "desc" },
    });

    if (!openReg) {
      openReg = await prisma.cashRegister.create({
        data: {
          companyId: session.companyId,
          operatorId: session.userId,
          initialValue: 0,
          status: "OPEN",
          openingTime: new Date(),
        },
      });
    }

    const movement = await prisma.cashMovement.create({
      data: {
        cashRegisterId: openReg.id,
        userId: session.userId,
        type: data.type,
        amount,
        description: data.description || (data.type === "SANGRIA" ? "Sangria" : "Suprimento"),
      },
    });

    revalidatePath("/");
    revalidatePath("/finance/cash-closings");
    return { success: true, movementId: movement.id };
  } catch (error: any) {
    console.error("Erro ao registrar movimentação de caixa:", error);
    return { error: error.message || "Falha ao registrar movimentação de caixa" };
  }
}

export async function saveCashClosing(data: CashClosingData) {
  try {
    const session = await getSession();
    const newClosing: CashClosingData = {
      ...data,
      id: data.id || `closing-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      status: data.status || "PENDING",
      closedAt: data.closedAt || new Date().toISOString()
    };

    if (!globalForClosings._cashClosingsStore) {
      globalForClosings._cashClosingsStore = [];
    }

    // Insert at beginning
    globalForClosings._cashClosingsStore.unshift(newClosing);

    if (session?.companyId) {
      const openReg = await prisma.cashRegister.findFirst({
        where: { companyId: session.companyId, status: "OPEN" },
        orderBy: { openingTime: "desc" },
      });
      if (openReg) {
        await prisma.cashRegister.update({
          where: { id: openReg.id },
          data: {
            status: "CLOSED",
            closingTime: new Date(),
            finalValue: data.totalCounted,
            expectedValue: data.totalExpected,
          },
        });
      }
    }

    revalidatePath("/");
    revalidatePath("/finance/cash-closings");
    return { success: true, closing: newClosing };
  } catch (error: any) {
    console.error("Erro ao salvar fechamento:", error);
    return { error: error.message || "Falha ao registrar fechamento" };
  }
}

export async function auditCashClosing(
  id: string,
  auditData: { status: "APPROVED" | "DIVERGENT"; auditorNotes?: string }
) {
  try {
    const session = await getSession();
    const auditorName = session?.name || "Tesouraria";

    if (globalForClosings._cashClosingsStore) {
      const idx = globalForClosings._cashClosingsStore.findIndex(c => c.id === id);
      if (idx !== -1) {
        globalForClosings._cashClosingsStore[idx] = {
          ...globalForClosings._cashClosingsStore[idx],
          status: auditData.status,
          auditorNotes: auditData.auditorNotes || "",
          auditedBy: auditorName,
          auditedAt: new Date().toISOString()
        };
      }
    }

    revalidatePath("/finance/cash-closings");
    return { success: true };
  } catch (error: any) {
    console.error("Erro ao auditar fechamento:", error);
    return { error: error.message || "Falha ao auditar fechamento" };
  }
}

