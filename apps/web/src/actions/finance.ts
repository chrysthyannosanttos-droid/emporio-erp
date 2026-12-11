"use server";

import { prisma } from "@emporio/database";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { resolveActiveCompany } from "@/lib/tenant";
import { logAudit } from "./audit";
import { acquireAdvisoryLock, normalizeText } from "@/lib/dedup";

function addDays(offset: number): Date {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toBrDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${day}/${m}/${y}`;
}

async function ensureCompany() {
  let company = await resolveActiveCompany();
  if (!company) {
    company = await prisma.company.create({
      data: {
        name: "EMPORIO AGROBELEM LTDA",
        document: "65.522.409/0001-13",
      },
    });
  }
  return company;
}

export async function getFinanceData() {
  try {
    const company = await ensureCompany();

    const [allTx, recentSales, cashRegisters] = await Promise.all([
      prisma.transaction.findMany({
        where: { companyId: company.id },
        orderBy: { dueDate: "asc" },
      }),
      prisma.sale.findMany({
        where: { companyId: company.id, status: "COMPLETED" },
        include: { payments: true },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.cashRegister.findMany({
        where: { companyId: company.id },
        include: { operator: true, movements: true },
        orderBy: { openingTime: "desc" },
        take: 20,
      }),
    ]);

    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);

    const payables = allTx
      .filter((t) => t.type === "PAYABLE")
      .map((t) => {
        const d = new Date(t.dueDate);
        const daysLeft = Math.ceil((d.getTime() - todayMidnight.getTime()) / 86400000);
        return {
          id: t.id,
          desc: t.description,
          supplier: t.provider || "Fornecedor",
          due: toBrDate(d),
          dueDate: toIsoDate(d),
          paymentDate: t.paymentDate ? toBrDate(new Date(t.paymentDate)) : "",
          paymentDateIso: t.paymentDate ? toIsoDate(new Date(t.paymentDate)) : "",
          amount: Math.abs(Number(t.amount)),
          status: (t.status as "PENDING" | "PAID" | "OVERDUE") || "PENDING",
          reconciled: Boolean(t.reconciled),
          reconciledAt: t.reconciledAt ? toBrDate(new Date(t.reconciledAt)) : "",
          category: t.category || "Fornecedores",
          paymentMethod: t.paymentMethod || "",
          daysLeft,
        };
      });

    const receivables = allTx
      .filter((t) => t.type === "RECEIVABLE")
      .map((t) => {
        const d = new Date(t.dueDate);
        const daysLeft = Math.ceil((d.getTime() - todayMidnight.getTime()) / 86400000);
        return {
          id: t.id,
          desc: t.description,
          customer: t.provider || "Cliente / Adquirente",
          due: toBrDate(d),
          dueDate: toIsoDate(d),
          paymentDate: t.paymentDate ? toBrDate(new Date(t.paymentDate)) : "",
          paymentDateIso: t.paymentDate ? toIsoDate(new Date(t.paymentDate)) : "",
          amount: Math.abs(Number(t.amount)),
          status: (t.status as "PENDING" | "RECEIVED" | "OVERDUE") || "PENDING",
          reconciled: Boolean(t.reconciled),
          reconciledAt: t.reconciledAt ? toBrDate(new Date(t.reconciledAt)) : "",
          category: t.category || "Vendas",
          paymentMethod: t.paymentMethod || "",
          daysLeft,
        };
      });

    // Fluxo de caixa: une transações realizadas/lançadas + vendas reais do PDV
    const cashflowFromTx = allTx
      .filter(
        (t) =>
          t.type === "INFLOW" ||
          t.type === "OUTFLOW" ||
          (t.type === "PAYABLE" && t.status === "PAID") ||
          (t.type === "RECEIVABLE" && t.status === "RECEIVED")
      )
      .map((t) => {
        const d = new Date(t.paymentDate || t.dueDate);
        const isOut = t.type === "OUTFLOW" || t.type === "PAYABLE";
        const val = Math.abs(Number(t.amount)) * (isOut ? -1 : 1);
        return {
          id: t.id,
          date: toBrDate(d),
          isoDate: toIsoDate(d),
          dueDateIso: toIsoDate(new Date(t.dueDate)),
          desc: t.description,
          cat: t.category || (isOut ? "Despesas" : "Vendas"),
          status: (t.status === "RECEIVED" ? "PAID" : t.status) as "PAID" | "PENDING" | "OVERDUE",
          rawStatus: t.status,
          rawType: t.type as "INFLOW" | "OUTFLOW" | "PAYABLE" | "RECEIVABLE",
          provider: t.provider || "",
          amount: val,
          method: t.paymentMethod || "Banco / Caixa",
          reconciled: Boolean(t.reconciled),
          reconciledAt: t.reconciledAt ? toBrDate(new Date(t.reconciledAt)) : "",
          isSale: false,
          saleId: undefined as string | undefined,
        };
      });

    const cashflowFromSales = recentSales
      .filter((s: any) => {
        const pays = s.payments || [];
        return !(pays.length > 0 && pays.every((p: any) => p.paymentMethod === "CREDIARIO"));
      })
      .map((s) => {
      const d = new Date(s.createdAt);
      const sAny = s as any;
      const method = sAny.payments?.[0]?.paymentMethod || sAny.paymentMethod || "PDV";
      const amountVal = Math.abs(Number(sAny.finalAmount ?? sAny.total ?? 0));
      return {
        id: `sale-${s.id}`,
        date: toBrDate(d),
        isoDate: toIsoDate(d),
        dueDateIso: toIsoDate(d),
        desc: `Venda PDV #${s.id.slice(0, 6).toUpperCase()} (${method})`,
        cat: "Vendas PDV",
        status: "PAID" as const,
        rawStatus: "PAID",
        rawType: "INFLOW" as const,
        provider: "",
        amount: amountVal,
        method,
        isSale: true,
        saleId: s.id,
      };
    });

    const transactions = [...cashflowFromSales, ...cashflowFromTx].sort((a, b) =>
      b.isoDate.localeCompare(a.isoDate)
    );

    const closings = cashRegisters.map((cr, idx) => {
      const crAny = cr as any;
      const d = new Date(crAny.closingTime || crAny.closedAt || crAny.openingTime || crAny.openedAt || new Date());
      const expected = Number(crAny.expectedValue || crAny.systemBalance || crAny.initialValue || 0);
      const counted = Number(crAny.finalValue ?? crAny.closingBalance ?? expected);
      return {
        id: cr.id,
        date: d.toLocaleDateString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        cashier: idx + 1,
        operator: crAny.operator?.name || crAny.openedBy?.name || "Operador PDV",
        totalSales: expected,
        money: expected * 0.3,
        pix: expected * 0.35,
        credit: expected * 0.2,
        debit: expected * 0.15,
        withdrawals: 0,
        initialValue: Number(crAny.initialValue || 0),
        expected,
        counted,
        rawStatus: cr.status as "OPEN" | "CLOSED",
        status: Math.abs(counted - expected) < 0.05 ? ("OK" as const) : ("DIFF" as const),
      };
    });

    return {
      success: true,
      transactions,
      payables,
      receivables,
      closings,
    };
  } catch (err: any) {
    console.error("Erro em getFinanceData:", err);
    return {
      success: false,
      error: err.message,
      transactions: [],
      payables: [],
      receivables: [],
      closings: [],
    };
  }
}

export async function createFinanceTransaction(input: {
  type: "INFLOW" | "OUTFLOW" | "PAYABLE" | "RECEIVABLE";
  description: string;
  category: string;
  amount: number;
  dueDate?: string;
  provider?: string;
  paymentMethod?: string;
  recurrenceMode?: "SINGLE" | "FIXED" | "INSTALLMENTS";
  recurrenceCount?: number;
}) {
  try {
    const [company, session] = await Promise.all([ensureCompany(), getSession()]);
    const baseDue = input.dueDate ? new Date(`${input.dueDate}T12:00:00`) : new Date();
    const isImmediate = input.type === "INFLOW" || input.type === "OUTFLOW";
    const mode = input.recurrenceMode || "SINGLE";
    const count =
      !isImmediate && mode !== "SINGLE"
        ? Math.min(24, Math.max(2, Math.floor(Number(input.recurrenceCount || 1))))
        : 1;

    const unitAmount =
      mode === "INSTALLMENTS" && count > 1
        ? Number((Math.abs(Number(input.amount)) / count).toFixed(2))
        : Math.abs(Number(input.amount));

    const records = Array.from({ length: count }, (_, idx) => {
      const d = new Date(baseDue);
      const targetMonth = baseDue.getMonth() + idx;
      d.setMonth(targetMonth);
      // Evita pular de mês quando o dia é 29/30/31 (ex.: 31/01 -> 28/02)
      if (d.getDate() !== baseDue.getDate()) {
        d.setDate(0);
      }

      const monthLabel = `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
      const suffix =
        count > 1
          ? mode === "FIXED"
            ? ` (${monthLabel})`
            : ` (${idx + 1}/${count})`
          : "";

      return {
        companyId: company.id,
        type: input.type,
        description: `${input.description.trim()}${suffix}`,
        category: input.category,
        amount: unitAmount,
        provider: input.provider?.trim() || (input.type === "PAYABLE" ? "Fornecedor" : "Cliente"),
        paymentMethod: isImmediate ? input.paymentMethod || "Caixa" : input.paymentMethod || null,
        dueDate: d,
        paymentDate: isImmediate ? d : null,
        status: isImmediate ? "PAID" : "PENDING",
        installment: idx + 1,
        totalInstallments: count,
      };
    });

    const cleanDesc = input.description.trim();
    const normDesc = normalizeText(cleanDesc);
    const lockKey = `finance:${company.id}:${input.type}:${normDesc}:${unitAmount.toFixed(2)}:${toIsoDate(baseDue)}`;
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);

    const txOutcome = await prisma.$transaction(async (tx) => {
      await acquireAdvisoryLock(tx, lockKey);

      const recentSame = await tx.transaction.findFirst({
        where: {
          companyId: company.id,
          type: input.type,
          amount: unitAmount,
          createdAt: { gte: twoMinutesAgo },
          description: { startsWith: cleanDesc, mode: "insensitive" },
        },
        select: { id: true },
      });

      if (recentSame) {
        return {
          duplicateError:
            "Este lançamento financeiro já foi registrado há instantes. Duplicidade por clique duplo ou falha de rede evitada.",
        };
      }

      await tx.transaction.createMany({ data: records });
      return { ok: true };
    });

    if ("duplicateError" in txOutcome && txOutcome.duplicateError) {
      return { success: false, error: txOutcome.duplicateError };
    }

    await logAudit({
      operation: "FINANCE_CREATE",
      action: "CREATE",
      entity: "Transaction",
      entityId: company.id,
      newValue: `${input.description.trim()} | ${input.type} | ${count}x R$ ${unitAmount.toFixed(2)}`,
      companyId: company.id,
      userId: session?.userId,
    });

    revalidatePath("/finance");
    revalidatePath("/");
    return { success: true, createdCount: records.length };
  } catch (err: any) {
    console.error("Erro em createFinanceTransaction:", err);
    return { success: false, error: err.message };
  }
}

export async function updateFinanceTransactionStatus(input: {
  id: string;
  status: "PAID" | "RECEIVED";
  paymentMethod?: string;
  paymentDate?: string;
  interestOrFine?: number;
  discount?: number;
}) {
  try {
    const [company, session] = await Promise.all([ensureCompany(), getSession()]);
    const existing = await prisma.transaction.findFirst({
      where: { id: input.id, companyId: company.id },
    });
    if (!existing) {
      return { success: false, error: "Lançamento não encontrado." };
    }

    const baseAmount = Math.abs(Number(existing.amount || 0));
    const addition = Math.max(0, Number(input.interestOrFine || 0));
    const discount = Math.max(0, Number(input.discount || 0));
    const finalAmount = Math.max(0.01, Number((baseAmount + addition - discount).toFixed(2)));
    const paidAt = input.paymentDate ? new Date(`${input.paymentDate}T12:00:00`) : new Date();

    await prisma.transaction.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        amount: finalAmount,
        paymentDate: paidAt,
        paymentMethod: input.paymentMethod?.trim() || existing.paymentMethod || "PIX",
      },
    });

    await logAudit({
      operation: "FINANCE_SETTLE",
      action: "UPDATE",
      entity: "Transaction",
      entityId: existing.id,
      oldValue: `${existing.description} | R$ ${baseAmount.toFixed(2)} | ${existing.status}`,
      newValue: `${existing.description} | R$ ${finalAmount.toFixed(2)} | ${input.status} (${input.paymentMethod || existing.paymentMethod || "PIX"})`,
      companyId: company.id,
      userId: session?.userId,
    });

    revalidatePath("/finance");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    console.error("Erro em updateFinanceTransactionStatus:", err);
    return { success: false, error: err.message };
  }
}

export async function batchSettleFinanceTransactions(input: {
  ids: string[];
  status: "PAID" | "RECEIVED";
  paymentMethod?: string;
  paymentDate?: string;
}) {
  try {
    const company = await ensureCompany();
    if (!input.ids.length) return { success: true, count: 0 };
    const paidAt = input.paymentDate ? new Date(`${input.paymentDate}T12:00:00`) : new Date();

    const res = await prisma.transaction.updateMany({
      where: { id: { in: input.ids }, companyId: company.id },
      data: {
        status: input.status,
        paymentDate: paidAt,
        ...(input.paymentMethod ? { paymentMethod: input.paymentMethod.trim() } : {}),
      },
    });

    revalidatePath("/finance");
    revalidatePath("/");
    return { success: true, count: res.count };
  } catch (err: any) {
    console.error("Erro em batchSettleFinanceTransactions:", err);
    return { success: false, error: err.message };
  }
}

export async function updateFinanceTransaction(input: {
  id: string;
  type: "INFLOW" | "OUTFLOW" | "PAYABLE" | "RECEIVABLE";
  description: string;
  category: string;
  amount: number;
  dueDate: string;
  provider?: string;
  paymentMethod?: string;
  status?: "PENDING" | "PAID" | "RECEIVED" | "OVERDUE";
}) {
  try {
    const [company, session] = await Promise.all([ensureCompany(), getSession()]);
    const existing = await prisma.transaction.findFirst({
      where: { id: input.id, companyId: company.id },
    });
    if (!existing) {
      return { success: false, error: "Lançamento não encontrado nesta empresa." };
    }

    const cleanAmount = Math.abs(Number(input.amount || 0));
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return { success: false, error: "Informe um valor maior que zero." };
    }

    const due = input.dueDate ? new Date(`${input.dueDate}T12:00:00`) : existing.dueDate;
    const isImmediate = input.type === "INFLOW" || input.type === "OUTFLOW";
    const nextStatus =
      input.status || (isImmediate ? "PAID" : (existing.status as any) || "PENDING");
    const isSettled = nextStatus === "PAID" || nextStatus === "RECEIVED";

    await prisma.$transaction(async (tx) => {
      await tx.transaction.update({
        where: { id: existing.id },
        data: {
          type: input.type,
          description: input.description.trim(),
          category: input.category || existing.category,
          amount: cleanAmount,
          provider: input.provider?.trim() || null,
          paymentMethod: input.paymentMethod?.trim() || existing.paymentMethod || null,
          dueDate: due,
          status: nextStatus,
          paymentDate: isSettled ? existing.paymentDate || new Date() : null,
        },
      });

      // Ajustar creditUsed de funcionário caso seja título de Crediário Funcionários
      if (existing.category === "Crediário Funcionários" && existing.provider) {
        const oldOpen = existing.status !== "RECEIVED" ? Math.abs(Number(existing.amount || 0)) : 0;
        const newOpen = nextStatus !== "RECEIVED" ? cleanAmount : 0;
        const delta = newOpen - oldOpen;
        if (Math.abs(delta) > 0.005) {
          const emp = await tx.customer.findFirst({
            where: {
              companyId: company.id,
              taxRegime: "FUNCIONARIO",
              name: { equals: existing.provider.trim(), mode: "insensitive" },
            },
          });
          if (emp) {
            const nextUsed = Math.max(0, Number(emp.creditUsed || 0) + delta);
            await tx.customer.update({
              where: { id: emp.id },
              data: { creditUsed: nextUsed },
            });
          }
        }
      }
    });

    await logAudit({
      operation: "FINANCE_EDIT",
      action: "UPDATE",
      entity: "Transaction",
      entityId: existing.id,
      oldValue: `${existing.description} | R$ ${Number(existing.amount).toFixed(2)} | ${existing.status}`,
      newValue: `${input.description.trim()} | R$ ${cleanAmount.toFixed(2)} | ${nextStatus}`,
      companyId: company.id,
      userId: session?.userId,
    });

    revalidatePath("/finance");
    revalidatePath("/");
    revalidatePath("/reports");
    revalidatePath("/customers");
    return { success: true };
  } catch (err: any) {
    console.error("Erro em updateFinanceTransaction:", err);
    return { success: false, error: err.message || "Erro ao editar lançamento." };
  }
}

export async function toggleReconcileTransactionsAction(input: {
  ids: string[];
  reconciled: boolean;
  adjustedAmount?: number;
}) {
  try {
    const [company, session] = await Promise.all([ensureCompany(), getSession()]);
    if (!input.ids.length) return { success: true, count: 0 };

    if (input.ids.length === 1 && input.adjustedAmount !== undefined) {
      const cleanAmount = Math.max(0.01, Math.abs(Number(input.adjustedAmount)));
      await prisma.transaction.updateMany({
        where: { id: input.ids[0], companyId: company.id },
        data: {
          reconciled: input.reconciled,
          reconciledAt: input.reconciled ? new Date() : null,
          amount: cleanAmount,
        },
      });
    } else {
      await prisma.transaction.updateMany({
        where: { id: { in: input.ids }, companyId: company.id },
        data: {
          reconciled: input.reconciled,
          reconciledAt: input.reconciled ? new Date() : null,
        },
      });
    }

    await logAudit({
      operation: input.reconciled ? "FINANCE_RECONCILE" : "FINANCE_UNRECONCILE",
      action: "UPDATE",
      entity: "Transaction",
      entityId: input.ids[0],
      newValue: `${input.ids.length} lançamento(s) | reconciled=${input.reconciled}`,
      companyId: company.id,
      userId: session?.userId,
    });

    revalidatePath("/finance");
    return { success: true, count: input.ids.length };
  } catch (err: any) {
    console.error("Erro em toggleReconcileTransactionsAction:", err);
    return { success: false, error: err.message };
  }
}

export async function reopenFinanceTransaction(id: string) {
  try {
    const [company, session] = await Promise.all([ensureCompany(), getSession()]);
    const existing = await prisma.transaction.findFirst({
      where: { id, companyId: company.id },
    });
    if (!existing) {
      return { success: false, error: "Lançamento não encontrado." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.transaction.update({
        where: { id: existing.id },
        data: {
          status: "PENDING",
          paymentDate: null,
          reconciled: false,
          reconciledAt: null,
        },
      });

      if (existing.category === "Crediário Funcionários" && existing.status === "RECEIVED" && existing.provider) {
        const emp = await tx.customer.findFirst({
          where: {
            companyId: company.id,
            taxRegime: "FUNCIONARIO",
            name: { equals: existing.provider.trim(), mode: "insensitive" },
          },
        });
        if (emp) {
          await tx.customer.update({
            where: { id: emp.id },
            data: { creditUsed: { increment: Math.abs(Number(existing.amount || 0)) } },
          });
        }
      }
    });

    await logAudit({
      operation: "FINANCE_REOPEN",
      action: "UPDATE",
      entity: "Transaction",
      entityId: existing.id,
      oldValue: `${existing.description} | ${existing.status}`,
      newValue: "PENDING",
      companyId: company.id,
      userId: session?.userId,
    });

    revalidatePath("/finance");
    revalidatePath("/");
    revalidatePath("/customers");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao estornar baixa." };
  }
}

export async function deleteFinanceTransaction(id: string) {
  try {
    const [company, session] = await Promise.all([ensureCompany(), getSession()]);
    const existing = await prisma.transaction.findFirst({
      where: { id, companyId: company.id },
    });
    if (!existing) {
      return { success: false, error: "Lançamento não encontrado." };
    }

    await prisma.$transaction(async (tx) => {
      if (existing.category === "Crediário Funcionários" && existing.status !== "RECEIVED" && existing.provider) {
        const emp = await tx.customer.findFirst({
          where: {
            companyId: company.id,
            taxRegime: "FUNCIONARIO",
            name: { equals: existing.provider.trim(), mode: "insensitive" },
          },
        });
        if (emp) {
          const nextUsed = Math.max(0, Number(emp.creditUsed || 0) - Math.abs(Number(existing.amount || 0)));
          await tx.customer.update({
            where: { id: emp.id },
            data: { creditUsed: nextUsed },
          });
        }
      }
      await tx.transaction.delete({ where: { id: existing.id } });
    });

    await logAudit({
      operation: "FINANCE_DELETE",
      action: "DELETE",
      entity: "Transaction",
      entityId: existing.id,
      oldValue: `${existing.description} | R$ ${Number(existing.amount).toFixed(2)} | ${existing.type}`,
      newValue: "DELETED",
      companyId: company.id,
      userId: session?.userId,
    });

    revalidatePath("/finance");
    revalidatePath("/");
    revalidatePath("/reports");
    revalidatePath("/customers");
    return { success: true };
  } catch (err: any) {
    console.error("Erro em deleteFinanceTransaction:", err);
    return { success: false, error: err.message || "Erro ao excluir lançamento." };
  }
}

export async function updateCashRegisterClosing(input: {
  id: string;
  initialValue: number;
  expectedValue: number;
  finalValue: number;
  status: "OPEN" | "CLOSED";
}) {
  try {
    const [company, session] = await Promise.all([ensureCompany(), getSession()]);
    const existing = await prisma.cashRegister.findFirst({
      where: { id: input.id, companyId: company.id },
    });
    if (!existing) {
      return { success: false, error: "Fechamento de caixa não encontrado." };
    }

    await prisma.cashRegister.update({
      where: { id: existing.id },
      data: {
        initialValue: Number(input.initialValue || 0),
        expectedValue: Number(input.expectedValue || 0),
        finalValue: Number(input.finalValue || 0),
        status: input.status,
        closingTime: input.status === "CLOSED" ? existing.closingTime || new Date() : null,
      },
    });

    await logAudit({
      operation: "CASH_REGISTER_EDIT",
      action: "UPDATE",
      entity: "CashRegister",
      entityId: existing.id,
      oldValue: `Esperado: ${Number(existing.expectedValue || 0).toFixed(2)} | Contado: ${Number(existing.finalValue || 0).toFixed(2)}`,
      newValue: `Esperado: ${Number(input.expectedValue || 0).toFixed(2)} | Contado: ${Number(input.finalValue || 0).toFixed(2)} | ${input.status}`,
      companyId: company.id,
      userId: session?.userId,
    });

    revalidatePath("/finance");
    revalidatePath("/finance/cash-closings");
    revalidatePath("/pdv");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao editar fechamento." };
  }
}

export async function deleteCashRegisterClosing(id: string) {
  try {
    const [company, session] = await Promise.all([ensureCompany(), getSession()]);
    const existing = await prisma.cashRegister.findFirst({
      where: { id, companyId: company.id },
    });
    if (!existing) {
      return { success: false, error: "Caixa não encontrado." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.sale.updateMany({
        where: { cashRegisterId: existing.id },
        data: { cashRegisterId: null },
      });
      await tx.cashRegister.delete({ where: { id: existing.id } });
    });

    await logAudit({
      operation: "CASH_REGISTER_DELETE",
      action: "DELETE",
      entity: "CashRegister",
      entityId: existing.id,
      oldValue: `Caixa #${existing.id.slice(0, 8)} | Abertura: ${existing.openingTime.toISOString()}`,
      newValue: "DELETED",
      companyId: company.id,
      userId: session?.userId,
    });

    revalidatePath("/finance");
    revalidatePath("/finance/cash-closings");
    revalidatePath("/pdv");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao excluir fechamento de caixa." };
  }
}

export async function getChartOfAccountsData() {
  try {
    const company = await ensureCompany();

    const [products, assets, sales, transactions, losses, cashRegisters] = await Promise.all([
      prisma.product.findMany({
        where: { companyId: company.id, stock: { gt: 0 } },
        include: { category: true },
      }),
      prisma.asset.findMany({
        where: { companyId: company.id, status: "ACTIVE" },
      }),
      prisma.sale.findMany({
        where: { companyId: company.id, status: "COMPLETED" },
        include: {
          items: { include: { product: true } },
          payments: true,
          customer: true,
        },
      }),
      prisma.transaction.findMany({
        where: { companyId: company.id },
      }),
      prisma.loss.findMany({
        where: { companyId: company.id },
        include: { product: true },
      }),
      prisma.cashRegister.findMany({
        where: { companyId: company.id },
        orderBy: { openingTime: "desc" },
        take: 10,
      }),
    ]);

    // 1.1.1 Disponibilidades (Caixas PDV + Entradas menos Saídas realizadas)
    const openCashBalance = cashRegisters
      .filter((cr) => cr.status === "OPEN")
      .reduce((acc, cr) => acc + Number(cr.initialValue || 0), 0);

    const salesCash = sales.reduce((acc, s) => {
      const cashAmt = (s.payments || [])
        .filter((p) => p.paymentMethod === "CASH" || p.paymentMethod === "MONEY")
        .reduce((a, p) => a + Number(p.amount || 0), 0);
      return acc + cashAmt;
    }, 0);

    const salesPix = sales.reduce((acc, s) => {
      const pixAmt = (s.payments || [])
        .filter((p) => p.paymentMethod === "PIX")
        .reduce((a, p) => a + Number(p.amount || 0), 0);
      return acc + pixAmt;
    }, 0);

    const salesDebit = sales.reduce((acc, s) => {
      const amt = (s.payments || [])
        .filter((p) => p.paymentMethod === "DEBIT")
        .reduce((a, p) => a + Number(p.amount || 0), 0);
      return acc + amt;
    }, 0);

    const salesCredit = sales.reduce((acc, s) => {
      const amt = (s.payments || [])
        .filter((p) => p.paymentMethod === "CREDIT")
        .reduce((a, p) => a + Number(p.amount || 0), 0);
      return acc + amt;
    }, 0);

    // 1.1.2 Contas a Receber
    const openReceivables = transactions
      .filter((t) => t.type === "RECEIVABLE" && t.status !== "RECEIVED")
      .reduce((acc, t) => acc + Math.abs(Number(t.amount || 0)), 0);

    // 1.1.3 Estoques Reais (calculados a preço de custo de reposição)
    let stockRevenda = 0;
    let stockInsumos = 0;
    let stockBebidas = 0;
    let stockEmbalagens = 0;

    for (const p of products) {
      const val = Number(p.stock || 0) * Number(p.cost || 0);
      const cat = (p.category?.name || "").toLowerCase();
      if (p.isPackaging || cat.includes("embalag")) {
        stockEmbalagens += val;
      } else if (p.isRawMaterial || cat.includes("insumo") || cat.includes("matéria")) {
        stockInsumos += val;
      } else if (cat.includes("bebida") || cat.includes("adega")) {
        stockBebidas += val;
      } else {
        stockRevenda += val;
      }
    }

    // 1.2 Imobilizado Próprio (exclui equipamentos de terceiros em COMODATO)
    let imobMaquinas = 0;
    let imobInstalacoes = 0;
    let comodatosRecebidos = 0;
    for (const a of assets) {
      const val = Number(a.currentValue || a.acquisitionValue || 0);
      if (a.category === "COMODATO") {
        comodatosRecebidos += val;
      } else if (a.category === "FURNITURE" || a.category === "FACILITY") {
        imobInstalacoes += val;
      } else {
        imobMaquinas += val;
      }
    }

    // 2.1 Passivo (Fornecedores / A Pagar em aberto)
    const openPayables = transactions
      .filter((t) => t.type === "PAYABLE" && t.status !== "PAID")
      .reduce((acc, t) => acc + Math.abs(Number(t.amount || 0)), 0);

    // 3. Receitas Operacionais (Vendas Reais)
    const revRevenda = sales
      .filter((s) => s.customer?.taxRegime === "REVENDA")
      .reduce((acc, s) => acc + Number(s.total || 0), 0);
    const revPdv = sales
      .filter((s) => s.customer?.taxRegime !== "REVENDA")
      .reduce((acc, s) => acc + Number(s.total || 0), 0);

    // 4. Custos Reais (CMV de vendas + Perdas)
    let cmvVendas = 0;
    for (const s of sales) {
      for (const it of s.items || []) {
        cmvVendas += Number(it.quantity || 0) * Number(it.product?.cost || 0);
      }
    }
    const perdasTotal = losses.reduce(
      (acc, l) => acc + Number(l.quantity || 0) * Number(l.product?.cost || 0),
      0
    );

    // 1.1.1.03 Saldo líquido das movimentações financeiras pagas/recebidas (fora vendas PDV)
    const settledInflowsTx = transactions
      .filter((t) => t.type === "INFLOW" || (t.type === "RECEIVABLE" && t.status === "RECEIVED"))
      .reduce((acc, t) => acc + Math.abs(Number(t.amount || 0)), 0);

    const settledOutflowsTx = transactions
      .filter((t) => t.type === "OUTFLOW" || (t.type === "PAYABLE" && t.status === "PAID"))
      .reduce((acc, t) => acc + Math.abs(Number(t.amount || 0)), 0);

    const bankMovementNet = settledInflowsTx - settledOutflowsTx;

    // 5. Despesas Operacionais reais pagas por categoria (exclui compras de Fornecedores para não duplicar com Estoque/CMV)
    const settledExpenseTxs = transactions.filter(
      (t) => t.type === "OUTFLOW" || (t.type === "PAYABLE" && t.status === "PAID")
    );

    let despSalarios = 0;
    let despInternet = 0;
    let despEnergiaAgua = 0;
    let despAluguel = 0;
    let despImpostos = 0;
    let despManutencaoOutras = 0;
    let pagamentosFornecedores = 0;

    for (const t of settledExpenseTxs) {
      const amt = Math.abs(Number(t.amount || 0));
      const cat = (t.category || "").toLowerCase();
      if (cat.includes("fornecedor")) {
        pagamentosFornecedores += amt;
      } else if (cat.includes("salário") || cat.includes("salario") || cat.includes("pessoal")) {
        despSalarios += amt;
      } else if (cat.includes("internet") || cat.includes("telefone")) {
        despInternet += amt;
      } else if (cat.includes("energia") || cat.includes("água") || cat.includes("agua") || cat.includes("utilidade")) {
        despEnergiaAgua += amt;
      } else if (cat.includes("aluguel")) {
        despAluguel += amt;
      } else if (cat.includes("imposto") || cat.includes("taxa")) {
        despImpostos += amt;
      } else {
        despManutencaoOutras += amt;
      }
    }

    const despOutflows =
      despSalarios +
      despInternet +
      despEnergiaAgua +
      despAluguel +
      despImpostos +
      despManutencaoOutras;

    return {
      success: true,
      companyName: company.name,
      balances: {
        openCashBalance,
        salesCash,
        salesPix,
        salesDebit,
        salesCredit,
        bankMovementNet,
        openReceivables,
        stockRevenda,
        stockInsumos,
        stockBebidas,
        stockEmbalagens,
        imobMaquinas,
        imobInstalacoes,
        comodatosRecebidos,
        openPayables,
        revPdv,
        revRevenda,
        cmvVendas,
        perdasTotal,
        despOutflows,
        despSalarios,
        despInternet,
        despEnergiaAgua,
        despAluguel,
        despImpostos,
        despManutencaoOutras,
        pagamentosFornecedores,
      },
    };
  } catch (err: any) {
    console.error("Erro em getChartOfAccountsData:", err);
    return { success: false, error: err.message, balances: null };
  }
}

export async function getEmployeeCrediarioData() {
  try {
    const company = await ensureCompany();

    const [employees, txList, crediarioSales] = await Promise.all([
      prisma.customer.findMany({
        where: { companyId: company.id, taxRegime: "FUNCIONARIO" },
        orderBy: { name: "asc" },
      }),
      prisma.transaction.findMany({
        where: {
          companyId: company.id,
          type: "RECEIVABLE",
          category: "Crediário Funcionários",
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.sale.findMany({
        where: {
          companyId: company.id,
          payments: { some: { paymentMethod: "CREDIARIO" } },
        },
        include: {
          items: { include: { product: { select: { name: true, unit: true } } } },
          customer: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const saleById = new Map(crediarioSales.map((s) => [s.id, s]));

    const employeeCards = employees.map((emp) => {
      const empSales = crediarioSales.filter((s) => s.customerId === emp.id);
      const empSaleIds = new Set(empSales.map((s) => s.id));
      const empTxs = txList.filter(
        (t) =>
          (t.orderId && empSaleIds.has(t.orderId)) ||
          (t.provider || "").trim().toLowerCase() === emp.name.trim().toLowerCase()
      );

      const entries = empTxs.map((t) => {
        const linkedSale = t.orderId ? saleById.get(t.orderId) : undefined;
        return {
          transactionId: t.id,
          saleId: t.orderId || linkedSale?.id || null,
          description: t.description,
          amount: Math.abs(Number(t.amount || 0)),
          status: t.status as "PENDING" | "RECEIVED" | "OVERDUE",
          paymentMethod: t.paymentMethod || "CREDIARIO",
          createdAt: t.createdAt.toISOString(),
          dueDate: t.dueDate.toISOString(),
          paymentDate: t.paymentDate ? t.paymentDate.toISOString() : null,
          items: (linkedSale?.items || []).map((it) => ({
            name: it.product?.name || "Item",
            unit: it.product?.unit || "UN",
            quantity: Number(it.quantity || 0),
            unitPrice: Number(it.unitPrice || 0),
            total: Number(it.total || 0),
          })),
        };
      });

      const openEntries = entries.filter((e) => e.status !== "RECEIVED");
      const openTotal = openEntries.reduce((a, b) => a + b.amount, 0);
      const settledTotal = entries
        .filter((e) => e.status === "RECEIVED")
        .reduce((a, b) => a + b.amount, 0);

      return {
        id: emp.id,
        name: emp.name,
        document: emp.document || "",
        phone: emp.phone || "",
        creditLimit: Number(emp.creditLimit || 0),
        creditUsed: Number(emp.creditUsed || openTotal || 0),
        openTotal,
        openCount: openEntries.length,
        settledTotal,
        entries,
      };
    });

    return {
      success: true,
      employees: employeeCards,
      summary: {
        totalOpen: employeeCards.reduce((a, e) => a + e.openTotal, 0),
        totalSettled: employeeCards.reduce((a, e) => a + e.settledTotal, 0),
        employeesWithDebt: employeeCards.filter((e) => e.openTotal > 0).length,
      },
    };
  } catch (err: any) {
    console.error("Erro em getEmployeeCrediarioData:", err);
    return {
      success: false,
      error: err.message || "Erro ao carregar crediário de funcionários",
      employees: [],
      summary: { totalOpen: 0, totalSettled: 0, employeesWithDebt: 0 },
    };
  }
}

export async function settleEmployeeCrediario(input: {
  customerId: string;
  transactionIds: string[];
  settlementMethod: "DINHEIRO" | "PIX" | "CARTAO" | "FOLHA";
}) {
  try {
    const company = await ensureCompany();
    if (!input.transactionIds || input.transactionIds.length === 0) {
      return { success: false, error: "Selecione ao menos uma compra para quitar." };
    }

    const result = await prisma.$transaction(async (tx) => {
      const pendingTxs = await tx.transaction.findMany({
        where: {
          id: { in: input.transactionIds },
          companyId: company.id,
          type: "RECEIVABLE",
          status: { not: "RECEIVED" },
        },
      });

      if (pendingTxs.length === 0) {
        return { settledCount: 0, settledAmount: 0 };
      }

      const settledAmount = pendingTxs.reduce((acc, t) => acc + Math.abs(Number(t.amount || 0)), 0);
      const now = new Date();
      const methodLabel =
        input.settlementMethod === "FOLHA"
          ? "Desconto em Folha"
          : input.settlementMethod === "PIX"
          ? "PIX"
          : input.settlementMethod === "CARTAO"
          ? "Cartão"
          : "Dinheiro";

      for (const t of pendingTxs) {
        await tx.transaction.update({
          where: { id: t.id },
          data: {
            status: "RECEIVED",
            paymentDate: now,
            paymentMethod: input.settlementMethod,
            description: `${t.description} [Quitado: ${methodLabel}]`,
          },
        });
      }

      if (input.customerId) {
        const cust = await tx.customer.findUnique({ where: { id: input.customerId } });
        if (cust) {
          const remaining = Math.max(0, Number(cust.creditUsed || 0) - settledAmount);
          await tx.customer.update({
            where: { id: cust.id },
            data: { creditUsed: remaining },
          });
        }
      }

      return { settledCount: pendingTxs.length, settledAmount };
    }, { maxWait: 20000, timeout: 60000 });

    revalidatePath("/finance");
    revalidatePath("/customers");
    revalidatePath("/pdv");

    return { success: true, ...result };
  } catch (err: any) {
    console.error("Erro em settleEmployeeCrediario:", err);
    return { success: false, error: err.message || "Erro ao quitar crediário." };
  }
}


