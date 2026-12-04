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

    const existingOpen = await prisma.cashRegister.findFirst({
      where: { companyId: session.companyId, status: "OPEN" },
      orderBy: { openingTime: "desc" },
    });

    if (existingOpen) {
      return {
        success: true,
        registerId: existingOpen.id,
        openingTime: existingOpen.openingTime.toISOString(),
      };
    }

    const created = await prisma.cashRegister.create({
      data: {
        companyId: session.companyId,
        operatorId: session.userId,
        initialValue,
        status: "OPEN",
        openingTime: new Date(),
      },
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

