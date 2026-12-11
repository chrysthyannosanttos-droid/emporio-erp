"use server";

import { prisma } from "@emporio/database";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { transmitSefazNfe4 } from "@/lib/sefazClient";
import { adjustProductStockWithParent } from "@/lib/stockDeduction";

function buildAccessKeyForDirectSale(params: {
  state?: string | null;
  cnpj: string;
  model: "65" | "55";
  series: string;
  invoiceNumber: number;
}) {
  const ufMap: Record<string, string> = {
    AC: "12", AL: "27", AM: "13", AP: "16", BA: "29", CE: "23", DF: "53", ES: "32",
    GO: "52", MA: "21", MG: "31", MS: "50", MT: "51", PA: "15", PB: "25", PE: "26",
    PI: "22", PR: "41", RJ: "33", RN: "24", RO: "11", RR: "14", RS: "43", SC: "42",
    SE: "28", SP: "35", TO: "17",
  };
  const stateCode = ufMap[(params.state || "AL").toUpperCase()] || "27";
  const now = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const dateCode = `${String(now.getUTCFullYear()).slice(-2)}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const cnpjClean = params.cnpj.replace(/\D/g, "").padEnd(14, "0").slice(0, 14);
  const seriesStr = String(Number(params.series || "1")).padStart(3, "0");
  const numberStr = String(params.invoiceNumber).padStart(9, "0");
  const cNF = String(((params.invoiceNumber * 7919) + 104729) % 100000000).padStart(8, "0");
  const key43 = `${stateCode}${dateCode}${cnpjClean}${params.model}${seriesStr}${numberStr}1${cNF}`;

  let weight = 2;
  let sum = 0;
  for (let i = key43.length - 1; i >= 0; i--) {
    sum += parseInt(key43[i], 10) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rem = sum % 11;
  const cDV = rem === 0 || rem === 1 ? 0 : 11 - rem;
  return `${key43}${cDV}`;
}

export async function createDirectSaleWithInvoiceAction(payload: {
  customerId?: string | null;
  items: Array<{ productId: string; quantity: number; unitPrice: number }>;
  discount?: number;
  paymentMethod: "BOLETO" | "PIX" | "DINHEIRO" | "CREDIT_CARD" | "DEBIT_CARD" | "TRANSFERENCIA";
  installments?: number;
  firstDueDate?: string;
  intervalDays?: number;
  emitirNota: boolean;
  docModel: "55" | "65";
  clientRequestId?: string;
}) {
  try {
    const session = await getSession();
    if (!session?.companyId) {
      return { ok: false, error: "Sessão inválida ou não autorizada." };
    }
    const companyId = session.companyId;

    if (!payload.items || payload.items.length === 0) {
      return { ok: false, error: "Adicione ao menos um produto na venda." };
    }

    let customer: any = null;
    if (payload.customerId) {
      customer = await prisma.customer.findFirst({
        where: { id: payload.customerId, companyId },
      });
    }

    if (payload.paymentMethod === "BOLETO" && !customer) {
      return { ok: false, error: "Para pagamento via Boleto Bancário, selecione um cliente." };
    }
    if (payload.emitirNota && payload.docModel === "55" && !customer?.document) {
      return { ok: false, error: "Para emitir NF-e (Modelo 55), o cliente precisa ter CPF ou CNPJ cadastrado." };
    }

    let userId = session.userId;
    if (!userId) {
      const u = await prisma.user.findFirst({ where: { companyId } });
      if (!u) return { ok: false, error: "Operador não encontrado para a empresa." };
      userId = u.id;
    }

    const subtotal = payload.items.reduce(
      (acc, i) => acc + Number((Number(i.quantity) * Number(i.unitPrice)).toFixed(2)),
      0
    );
    const discount = Math.max(0, Number((payload.discount || 0).toFixed(2)));
    const total = Math.max(0, Number((subtotal - discount).toFixed(2)));
    const installments = Math.max(1, Math.min(24, Number(payload.installments || 1)));
    const intervalDays = Math.max(1, Number(payload.intervalDays || 30));

    const cleanClientReqId = (payload.clientRequestId || "").trim() || null;

    const { sale, boletosCount, deduplicated } = await prisma.$transaction(async (tx) => {
      if (cleanClientReqId) {
        await tx.$executeRawUnsafe(
          `SELECT pg_advisory_xact_lock(hashtext($1))`,
          `direct-sale:${companyId}:${cleanClientReqId}`
        );
        const existingAudit = await tx.auditLog.findFirst({
          where: {
            companyId,
            entity: "Sale",
            operation: "direct_sale.create",
            reason: cleanClientReqId,
          },
          orderBy: { createdAt: "desc" },
          select: { entityId: true },
        });
        if (existingAudit?.entityId) {
          const existingSale = await tx.sale.findUnique({
            where: { id: existingAudit.entityId },
            include: { items: { include: { product: true } } },
          });
          if (existingSale) {
            return { sale: existingSale, boletosCount: 0, deduplicated: true };
          }
        }
      }

      const createdSale = await tx.sale.create({
        data: {
          subtotal,
          discount,
          total,
          status: "COMPLETED",
          userId,
          customerId: customer?.id || null,
          companyId,
          items: {
            create: payload.items.map((it) => ({
              productId: it.productId,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              total: Number((it.quantity * it.unitPrice).toFixed(2)),
            })),
          },
          payments: {
            create: {
              amount: total,
              paymentMethod: payload.paymentMethod,
            },
          },
        },
        include: {
          items: { include: { product: true } },
        },
      });

      await adjustProductStockWithParent(
        tx,
        payload.items.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
        })),
        "DECREMENT"
      );

      let generatedBoletos = 0;
      if (payload.paymentMethod === "BOLETO" && customer) {
        const baseDue = payload.firstDueDate ? new Date(`${payload.firstDueDate}T12:00:00`) : new Date();
        if (!payload.firstDueDate) baseDue.setDate(baseDue.getDate() + intervalDays);

        const parcelVal = Number((total / installments).toFixed(2));
        for (let p = 0; p < installments; p++) {
          const due = new Date(baseDue);
          due.setDate(due.getDate() + p * intervalDays);
          const amount =
            p === installments - 1
              ? Number((total - parcelVal * (installments - 1)).toFixed(2))
              : parcelVal;

          await tx.transaction.create({
            data: {
              companyId,
              type: "RECEIVABLE",
              category: "Venda Direta / Boleto",
              description: `Boleto ${p + 1}/${installments} — Venda Direta #${createdSale.id.slice(0, 8).toUpperCase()}`,
              amount,
              paymentMethod: "BOLETO",
              dueDate: due,
              status: "PENDING",
              provider: customer.name,
              orderId: createdSale.id,
            },
          });
          generatedBoletos++;
        }
      }

      if (cleanClientReqId) {
        await tx.auditLog.create({
          data: {
            companyId,
            userId,
            operation: "direct_sale.create",
            action: "CREATE",
            entity: "Sale",
            entityId: createdSale.id,
            reason: cleanClientReqId,
            result: "SUCCESS",
          },
        });
      }

      return { sale: createdSale, boletosCount: generatedBoletos, deduplicated: false };
    }, { maxWait: 20000, timeout: 60000 });

    let invoiceResult: any = null;
    let sefazAuthorized = false;
    let sefazError: string | null = null;
    let nProt = "";

    if (deduplicated && sale.invoiceId) {
      invoiceResult = await prisma.invoice.findUnique({ where: { id: sale.invoiceId } });
      sefazAuthorized = invoiceResult?.status === "AUTHORIZED";
      sefazError = invoiceResult?.errorMsg || null;
    } else if (payload.emitirNota && !deduplicated) {
      const existingCfg = await prisma.fiscalConfig.findUnique({ where: { companyId } });
      if (!existingCfg) {
        sefazError = "Configuração fiscal (Certificado A1 / CSC) não encontrada para a empresa.";
      } else {
        const isNfce = payload.docModel === "65";
        const type = isNfce ? "NFCe" : "NFe";

        // Reserva atomicamente o número da nota ANTES da chamada SEFAZ
        const updatedCfg = await prisma.fiscalConfig.update({
          where: { id: existingCfg.id },
          data: isNfce
            ? { nextNfceNumber: { increment: 1 } }
            : { nextNfeNumber: { increment: 1 } },
        });
        const invoiceNumber = isNfce
          ? updatedCfg.nextNfceNumber - 1
          : updatedCfg.nextNfeNumber - 1;
        const series = isNfce ? updatedCfg.nfceeSeries : updatedCfg.nfeSeries;

        const key = buildAccessKeyForDirectSale({
          state: updatedCfg.state,
          cnpj: updatedCfg.cnpj,
          model: payload.docModel,
          series,
          invoiceNumber,
        });

        try {
          const sefazRes = await transmitSefazNfe4({
            companyId,
            key,
            model: payload.docModel,
            series,
            number: invoiceNumber,
            total,
            discount,
            paymentMethod: payload.paymentMethod,
            customerCpf: customer?.document || null,
            items: sale.items.map((it) => ({
              name: it.product?.name || "PRODUTO",
              barcode: it.product?.barcode,
              ncm: it.product?.ncm,
              cfop: it.product?.cfop,
              csosn: it.product?.csosn,
              unit: it.product?.unit,
              quantity: Number(it.quantity),
              unitPrice: Number(it.unitPrice),
            })),
          });
          sefazAuthorized = sefazRes.authorized;
          nProt = sefazRes.nProt || "";
          if (!sefazRes.authorized) {
            sefazError = sefazRes.cStat
              ? `SEFAZ (${sefazRes.cStat}): ${sefazRes.xMotivo}`
              : "SEFAZ não autorizou a nota.";
          }
        } catch (err: any) {
          sefazError = err.message || "Falha de comunicação com a SEFAZ";
        }

        invoiceResult = await prisma.$transaction(async (tx) => {
          const fresh = await tx.sale.findUnique({
            where: { id: sale.id },
            select: { invoiceId: true },
          });
          if (fresh?.invoiceId) {
            const already = await tx.invoice.findUnique({ where: { id: fresh.invoiceId } });
            if (already) return already;
          }

          const inv = await tx.invoice.create({
            data: {
              type,
              number: String(invoiceNumber),
              series,
              accessKey: key,
              status: sefazAuthorized ? "AUTHORIZED" : "REJECTED",
              environment: updatedCfg.environment,
              xmlUrl: `/api/fiscal/xml/${key}`,
              pdfUrl: `/api/fiscal/pdf/${key}`,
              errorMsg: sefazError,
              companyId,
            },
          });

          await tx.sale.update({
            where: { id: sale.id },
            data: { invoiceId: inv.id },
          });

          return inv;
        });
      }
    }

    revalidatePath("/vendas-diretas");
    revalidatePath("/fiscal");
    revalidatePath("/finance");
    revalidatePath("/stock");

    return {
      ok: true,
      saleId: sale.id,
      total,
      boletosCount,
      invoice: invoiceResult,
      sefazAuthorized,
      sefazError,
      nProt,
    };
  } catch (err: any) {
    return { ok: false, error: err.message || "Erro ao registrar venda direta." };
  }
}

export async function listRecentDirectSalesAction() {
  try {
    const session = await getSession();
    if (!session?.companyId) return { sales: [] };

    const sales = await prisma.sale.findMany({
      where: { companyId: session.companyId },
      orderBy: { createdAt: "desc" },
      take: 15,
      include: {
        customer: { select: { name: true, document: true } },
        payments: { select: { paymentMethod: true, amount: true } },
        _count: { select: { items: true } },
      },
    });

    const invoiceIds = sales.map((s) => s.invoiceId).filter(Boolean) as string[];
    const invoices = invoiceIds.length
      ? await prisma.invoice.findMany({
          where: { id: { in: invoiceIds } },
          select: { id: true, number: true, type: true, status: true, errorMsg: true, accessKey: true },
        })
      : [];
    const invMap = new Map(invoices.map((i) => [i.id, i]));

    return {
      sales: sales.map((s) => ({
        id: s.id,
        createdAt: s.createdAt.toISOString(),
        total: Number(s.total),
        itemsCount: s._count.items,
        customerName: s.customer?.name || "Consumidor Final",
        customerDoc: s.customer?.document || "",
        paymentMethod: s.payments?.[0]?.paymentMethod || "DINHEIRO",
        invoice: s.invoiceId ? invMap.get(s.invoiceId) || null : null,
      })),
    };
  } catch {
    return { sales: [] };
  }
}

