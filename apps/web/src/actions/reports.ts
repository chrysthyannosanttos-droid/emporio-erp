"use server";

import { prisma } from "@emporio/database";
import { revalidatePath } from "next/cache";
import { resolveActiveCompany } from "@/lib/tenant";
import { getSession } from "@/lib/session";
import { computeEffectiveStock } from "@/lib/stockDeduction";

let comodatoTableEnsured = false;

async function ensureComodatoTable() {
  if (comodatoTableEnsured) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "comodato_loans" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "companyId" TEXT,
        "customerId" TEXT,
        "customerName" TEXT NOT NULL,
        "customerDocument" TEXT,
        "itemDescription" TEXT NOT NULL,
        "assetCode" TEXT,
        "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
        "unitValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "loanDate" TEXT NOT NULL,
        "returnForecastDate" TEXT,
        "status" TEXT NOT NULL DEFAULT 'EM_POSSE',
        "notes" TEXT,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "comodato_loans" ADD COLUMN IF NOT EXISTS "companyId" TEXT`);
    comodatoTableEnsured = true;
  } catch (err) {
    console.error("Erro em ensureComodatoTable:", err);
  }
}

function classifyProductType(p: any): "INSUMO" | "PORCAO" | "REVENDA" {
  if (p.isRawMaterial || p.isPackaging) return "INSUMO";
  const text = `${p.name || ""} ${p.category?.name || ""}`.toLowerCase();
  if (
    p.isSelfProduced ||
    text.includes("doce") ||
    text.includes("porç") ||
    text.includes("porcao") ||
    text.includes("congelad") ||
    text.includes("caseir") ||
    text.includes("picanha") ||
    text.includes("carne") ||
    text.includes("espetinho") ||
    text.includes("lingui")
  ) {
    return "PORCAO";
  }
  if (
    text.includes("insumo") ||
    text.includes("embalagem") ||
    text.includes("pote") ||
    text.includes("açúcar") ||
    text.includes("farinha") ||
    text.includes("leite condensado")
  ) {
    return "INSUMO";
  }
  return "REVENDA";
}

function monthKeyBr(date: Date): string {
  const sp = new Date(date.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  return `${sp.getFullYear()}-${String(sp.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabelPt(year: number, monthIndexZero: number): string {
  const names = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];
  return `${names[monthIndexZero]} / ${year}`;
}

const SAIPOS_MONTHLY_HISTORY: Array<{
  monthKey: string;
  label: string;
  start: string;
  end: string;
  count: number;
  total: number;
}> = [
  { monthKey: "2026-05", label: "Mai/2026", start: "2026-05-01", end: "2026-05-31", count: 3, total: 388.94 },
  { monthKey: "2026-06", label: "Jun/2026", start: "2026-06-01", end: "2026-06-30", count: 43, total: 2159.46 },
  { monthKey: "2026-07", label: "Jul/2026", start: "2026-07-01", end: "2026-07-31", count: 194, total: 12514.98 },
  { monthKey: "2026-08", label: "Ago/2026", start: "2026-08-01", end: "2026-08-31", count: 158, total: 13936.93 },
  { monthKey: "2026-09", label: "Set/2026", start: "2026-09-01", end: "2026-09-30", count: 89, total: 6556.23 },
  { monthKey: "2026-10", label: "Out/2026", start: "2026-10-01", end: "2026-10-31", count: 151, total: 10641.42 },
  { monthKey: "2026-11", label: "Nov/2026", start: "2026-11-01", end: "2026-11-30", count: 61, total: 2913.35 },
];

function isEmporioCompany(company: { id?: string | null; document?: string | null }) {
  return (
    company.document === "65.522.409/0001-13" ||
    company.id === "4f221124-2ab8-4cd3-81a4-112f3e7d956e"
  );
}

function isExcludedFromResaleStock(p: any) {
  const cat = (p.category?.name || "").toLowerCase();
  const nm = (p.name || "").toLowerCase();
  return (
    cat.includes("insumo") ||
    cat.includes("matéria-prima") ||
    cat.includes("materia-prima") ||
    cat.includes("matérias-primas") ||
    cat.includes("materias-primas") ||
    cat.includes("embalag") ||
    cat.includes("escritório") ||
    cat.includes("escritorio") ||
    cat.includes("descartáveis") ||
    cat.includes("descartaveis") ||
    cat.includes("higiene") ||
    cat.includes("limpeza") ||
    cat.includes("comodato") ||
    cat.includes("equipamento") ||
    nm.includes("freezer") ||
    nm.includes("estufa 8bd") ||
    nm.includes("maquina de capsulas") ||
    nm.includes("máquina de capsulas")
  );
}

function normalizeDocDigits(val?: string | null) {
  return String(val || "").replace(/\D/g, "");
}

function normalizeSupplierKey(val?: string | null) {
  return String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 18);
}

type StockEntrySignature = {
  invNumClean: string;
  docDigits: string;
  nameKey: string;
  amount: number;
  dateMs: number;
};

function matchesExistingStockEntry(
  signatures: StockEntrySignature[],
  invNumClean: string,
  doc?: string | null,
  supplierName?: string | null,
  amount?: number,
  dateMs?: number
) {
  if (invNumClean !== "SN" && signatures.some((s) => s.invNumClean === invNumClean)) {
    return true;
  }
  const rDoc = normalizeDocDigits(doc);
  const rName = normalizeSupplierKey(supplierName);
  const rAmt = Number(amount || 0);
  const rMs = Number(dateMs || 0);
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

  return signatures.some((s) => {
    const sameSupplier =
      (rDoc.length >= 8 && s.docDigits === rDoc) ||
      (rName.length >= 5 && s.nameKey.length >= 5 && (s.nameKey.includes(rName) || rName.includes(s.nameKey)));
    if (!sameSupplier) return false;
    const sameAmount = Math.abs(s.amount - rAmt) <= 0.05;
    const nearDate = rMs > 0 && s.dateMs > 0 && Math.abs(s.dateMs - rMs) <= THREE_DAYS_MS;
    return sameAmount && nearDate;
  });
}

function isBalanceOrAdjustmentEntry(
  invoiceNum?: string | null,
  supplierId?: string | null,
  notes?: string | null
) {
  const inv = String(invoiceNum || "").trim().toUpperCase();
  const note = String(notes || "").trim().toUpperCase();
  if (
    inv.startsWith("BALANCO") ||
    inv.startsWith("BALANÇO") ||
    inv.startsWith("INVENTARIO") ||
    inv.startsWith("INVENTÁRIO") ||
    inv.startsWith("AJUSTE")
  ) {
    return true;
  }
  if (!supplierId && (note.includes("BALAN") || note.includes("INVENT"))) {
    return true;
  }
  return false;
}

export async function getAllReportsDashboardData() {
  try {
    await ensureComodatoTable();

    const company = await resolveActiveCompany();
    if (!company) {
      throw new Error("Empresa ativa não encontrada.");
    }

    const companyFull = await prisma.company.findUnique({
      where: { id: company.id },
      include: {
        fiscalConfig: true,
        theme: true,
      },
    });
    const companyAddress =
      companyFull?.address ||
      [
        companyFull?.fiscalConfig?.street,
        companyFull?.fiscalConfig?.number,
        companyFull?.fiscalConfig?.district,
        companyFull?.fiscalConfig?.city && companyFull?.fiscalConfig?.state
          ? `${companyFull.fiscalConfig.city}/${companyFull.fiscalConfig.state}`
          : companyFull?.fiscalConfig?.city,
      ]
        .filter(Boolean)
        .join(", ");
    const companyInfo = {
      name: companyFull?.name || company.name,
      tradeName: companyFull?.fiscalConfig?.tradeName || companyFull?.name || company.name,
      document: companyFull?.document || companyFull?.fiscalConfig?.cnpj || "",
      ie: companyFull?.fiscalConfig?.ie || "",
      phone: companyFull?.phone || companyFull?.whatsapp || "",
      email: "",
      address: companyAddress || "",
      logoUrl: companyFull?.theme?.logoPrincipal || null,
    };

    // 1. Clientes e Vendas Reais a Clientes Revenda
    const customers = await prisma.customer.findMany({
      where: { companyId: company.id },
      include: {
        sales: {
          include: {
            items: { include: { product: true } },
          },
          orderBy: { createdAt: "desc" },
        },
        orders: {
          include: {
            items: { include: { product: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { name: "asc" },
    });

    const resaleCustomers = customers.filter((c) => c.taxRegime === "REVENDA");

    const resaleSalesRows: Array<{
      id: string;
      date: string;
      customerId: string;
      customerName: string;
      document: string;
      itemsSummary: string;
      totalQty: number;
      totalAmount: number;
      status: string;
    }> = [];

    for (const rc of resaleCustomers) {
      for (const s of rc.sales || []) {
        const qty = (s.items || []).reduce((acc, it) => acc + Number(it.quantity || 0), 0);
        const summary =
          (s.items || [])
            .map((it) => `${it.quantity}x ${it.product?.name || "Item"}`)
            .join(", ") || "Mercadorias para Revenda";
        resaleSalesRows.push({
          id: s.id,
          date: new Date(s.createdAt).toLocaleDateString("pt-BR"),
          customerId: rc.id,
          customerName: rc.name,
          document: rc.document || "Sem Documento",
          itemsSummary: summary,
          totalQty: qty || 1,
          totalAmount: Number(s.total || 0),
          status: s.status === "COMPLETED" ? "Faturado / Pago" : s.status,
        });
      }
      for (const o of rc.orders || []) {
        const qty = (o.items || []).reduce((acc, it) => acc + Number(it.quantity || 0), 0);
        const summary =
          (o.items || [])
            .map((it) => `${it.quantity}x ${it.product?.name || "Item"}`)
            .join(", ") || "Pedido Atacado / Revenda";
        resaleSalesRows.push({
          id: o.id,
          date: new Date(o.createdAt).toLocaleDateString("pt-BR"),
          customerId: rc.id,
          customerName: rc.name,
          document: rc.document || "Sem Documento",
          itemsSummary: summary,
          totalQty: qty || 1,
          totalAmount: Number(o.total || 0),
          status: o.status,
        });
      }
    }

    // 2. Relatório de Estoque Real da Empresa (todos os itens, com seção, fornecedores, custo, venda, margem e curva ABC)
    const [products, allCategories, allSuppliers] = await Promise.all([
      prisma.product.findMany({
        where: { companyId: company.id },
        include: {
          category: true,
          parentProduct: {
            select: { id: true, name: true, stock: true, unit: true },
          },
          stockEntryItems: {
            include: {
              stockEntry: {
                select: {
                  entryDate: true,
                  invoiceNum: true,
                  supplierId: true,
                  supplier: { select: { id: true, name: true, tradeName: true } },
                },
              },
            },
          },
          purchaseItems: {
            include: {
              purchaseOrder: {
                select: {
                  createdAt: true,
                  supplierId: true,
                  supplier: { select: { id: true, name: true, tradeName: true } },
                },
              },
            },
          },
          saleItems: {
            include: {
              sale: { select: { createdAt: true, status: true } },
            },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.category.findMany({
        where: { companyId: company.id },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.supplier.findMany({
        where: { companyId: company.id },
        select: { id: true, name: true, tradeName: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const nowMs = Date.now();
    const thirtyDaysAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000;

    const rawStockRows = products.map((p) => {
      const code = p.internalCode || p.sku || p.barcode || p.id.slice(0, 6).toUpperCase();
      const currentStock = Number(computeEffectiveStock(p).toFixed(4));
      const entryPurchased = (p.stockEntryItems || []).reduce((acc, it) => {
        if (
          it.stockEntry &&
          isBalanceOrAdjustmentEntry(
            it.stockEntry.invoiceNum,
            it.stockEntry.supplierId
          )
        ) {
          return acc;
        }
        return acc + Number(it.quantity || 0);
      }, 0);
      const orderPurchased = (p.purchaseItems || []).reduce(
        (acc, it) => acc + Number(it.quantity || 0),
        0
      );

      let soldQty = 0;
      let soldLast30Qty = 0;
      let lastSaleMs = 0;
      for (const it of p.saleItems || []) {
        if (it.sale?.status === "CANCELED") continue;
        const q = Number(it.quantity || 0);
        soldQty += q;
        const sMs = it.sale?.createdAt ? new Date(it.sale.createdAt).getTime() : 0;
        if (sMs >= thirtyDaysAgoMs) soldLast30Qty += q;
        if (sMs > lastSaleMs) lastSaleMs = sMs;
      }

      const daysSinceLastSale =
        lastSaleMs > 0 ? Math.max(0, Math.floor((nowMs - lastSaleMs) / (24 * 60 * 60 * 1000))) : null;

      // Fornecedores vinculados ao item por NF-e (StockEntry) e Pedidos de Compra
      const supplierEvents: { id: string; name: string; dateMs: number }[] = [];
      for (const it of p.stockEntryItems || []) {
        const sup = it.stockEntry?.supplier;
        if (sup) {
          supplierEvents.push({
            id: sup.id,
            name: sup.tradeName || sup.name,
            dateMs: it.stockEntry?.entryDate ? new Date(it.stockEntry.entryDate).getTime() : 0,
          });
        }
      }
      for (const it of p.purchaseItems || []) {
        const sup = it.purchaseOrder?.supplier;
        if (sup) {
          supplierEvents.push({
            id: sup.id,
            name: sup.tradeName || sup.name,
            dateMs: it.purchaseOrder?.createdAt ? new Date(it.purchaseOrder.createdAt).getTime() : 0,
          });
        }
      }
      supplierEvents.sort((a, b) => b.dateMs - a.dateMs);
      const uniqueSuppliers: { id: string; name: string }[] = [];
      const seenSup = new Set<string>();
      for (const ev of supplierEvents) {
        if (!seenSup.has(ev.id)) {
          seenSup.add(ev.id);
          uniqueSuppliers.push({ id: ev.id, name: ev.name });
        }
      }

      const purchasedQty = Number((entryPurchased + orderPurchased).toFixed(3));
      const itemType = classifyProductType(p);
      const cost = Number(p.cost || 0);
      const price = Number(p.price || 0);
      const positiveStock = currentStock > 0 ? currentStock : 0;
      const totalCostValue = Number((positiveStock * cost).toFixed(2));
      const totalSaleValue = Number((positiveStock * price).toFixed(2));
      const projectedProfit = Number((totalSaleValue - totalCostValue).toFixed(2));
      const marginPercent =
        price > 0
          ? Number((((price - cost) / price) * 100).toFixed(1))
          : 0;
      const markupPercent =
        cost > 0
          ? Number((((price - cost) / cost) * 100).toFixed(1))
          : 0;

      const primarySupplier = uniqueSuppliers[0] || null;
      const primarySupplierName =
        primarySupplier?.name || p.manufacturer || "Sem Fornecedor";

      return {
        id: p.id,
        code,
        internalCode: p.internalCode || "",
        sku: p.sku || "",
        barcode: p.barcode || "---",
        name: p.name,
        brand: p.brand || "",
        manufacturer: p.manufacturer || "",
        ncm: p.ncm || "",
        categoryId: p.categoryId || null,
        section: p.category?.name || "Sem Seção",
        supplierIds: uniqueSuppliers.map((s) => s.id),
        suppliersList: uniqueSuppliers,
        primarySupplierId: primarySupplier?.id || null,
        primarySupplierName,
        unit: p.unitSale || p.unit || "UN",
        currentStock,
        minStock: Number(p.minStock || 0),
        purchasedQty,
        soldQty: Number(soldQty.toFixed(3)),
        soldLast30Qty: Number(soldLast30Qty.toFixed(3)),
        daysSinceLastSale,
        cost,
        price,
        totalCostValue,
        totalSaleValue,
        projectedProfit,
        marginPercent,
        markupPercent,
        itemType,
        isFractionalChild: Boolean(p.parentProductId && p.parentProduct && Number(p.unitConvFactor || 1) > 0),
        parentProductName: p.parentProduct?.name || null,
        abcClass: "C" as "A" | "B" | "C",
      };
    });

    // Cálculo automático de Curva ABC sobre o valor em estoque a preço de venda (ou custo quando venda = 0)
    const grandTotalForAbc = rawStockRows.reduce(
      (acc, r) => acc + (r.totalSaleValue > 0 ? r.totalSaleValue : r.totalCostValue),
      0
    );
    const abcMap = new Map<string, "A" | "B" | "C">();
    if (grandTotalForAbc > 0) {
      const sortedForAbc = [...rawStockRows].sort((a, b) => {
        const va = a.totalSaleValue > 0 ? a.totalSaleValue : a.totalCostValue;
        const vb = b.totalSaleValue > 0 ? b.totalSaleValue : b.totalCostValue;
        return vb - va;
      });
      let cumulative = 0;
      for (const row of sortedForAbc) {
        const val = row.totalSaleValue > 0 ? row.totalSaleValue : row.totalCostValue;
        const prevShare = cumulative / grandTotalForAbc;
        cumulative += val;
        if (val <= 0) {
          abcMap.set(row.id, "C");
        } else if (prevShare < 0.8) {
          abcMap.set(row.id, "A");
        } else if (prevShare < 0.95) {
          abcMap.set(row.id, "B");
        } else {
          abcMap.set(row.id, "C");
        }
      }
    }

    const stockReportRows = rawStockRows.map((r) => ({
      ...r,
      abcClass: abcMap.get(r.id) || "C",
    }));

    const stockSections = Array.from(
      new Set([
        ...allCategories.map((c) => c.name),
        ...stockReportRows.map((r) => r.section),
      ])
    ).sort((a, b) => a.localeCompare(b, "pt-BR"));

    const stockSuppliers = allSuppliers.map((s) => ({
      id: s.id,
      name: s.tradeName || s.name,
    }));

    // 3. Comodatos Reais (Emprestados em comodato_loans + Patrimônio Comodato em Asset)
    const comodatoRows: Array<{
      id: string;
      customerId: string | null;
      customerName: string;
      customerDocument: string | null;
      itemDescription: string;
      assetCode: string | null;
      quantity: number;
      unitValue: number;
      loanDate: string;
      returnForecastDate: string | null;
      status: string;
      notes: string | null;
    }> = await prisma.$queryRawUnsafe(
      `SELECT * FROM "comodato_loans" WHERE "companyId" = $1 OR "companyId" IS NULL ORDER BY "createdAt" DESC`,
      company.id
    );

    const realComodatoAssets = await prisma.asset.findMany({
      where: { companyId: company.id, category: "COMODATO" },
      orderBy: { code: "asc" },
    });

    // 4. DRE Comparativo Real dos Últimos 3 Meses (100% baseado no banco de dados)
    const nowSp = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const m3Date = new Date(nowSp.getFullYear(), nowSp.getMonth(), 1);
    const m2Date = new Date(nowSp.getFullYear(), nowSp.getMonth() - 1, 1);
    const m1Date = new Date(nowSp.getFullYear(), nowSp.getMonth() - 2, 1);

    const k1 = monthKeyBr(m1Date);
    const k2 = monthKeyBr(m2Date);
    const k3 = monthKeyBr(m3Date);

    const [allSales, allTransactions] = await Promise.all([
      prisma.sale.findMany({
        where: { companyId: company.id, status: "COMPLETED" },
        include: {
          items: { include: { product: true } },
          payments: true,
        },
      }),
      prisma.transaction.findMany({
        where: { companyId: company.id },
      }),
    ]);

    const isEmporio = isEmporioCompany(company);

    const buildRealDreMonth = (mKey: string, label: string) => {
      const monthSales = allSales.filter((s) => monthKeyBr(new Date(s.createdAt)) === mKey);
      const saiposMonth = isEmporio ? SAIPOS_MONTHLY_HISTORY.find((sh) => sh.monthKey === mKey) : undefined;
      const grossRevenue = Number(
        (
          monthSales.reduce((acc, s) => acc + Number(s.total || 0), 0) +
          (saiposMonth ? saiposMonth.total : 0)
        ).toFixed(2)
      );

      let cmv = 0;
      let cardFees = 0;

      for (const s of monthSales) {
        for (const it of s.items || []) {
          cmv += Number(it.quantity || 0) * Number(it.product?.cost || 0);
        }
        for (const p of s.payments || []) {
          const amt = Number(p.amount || 0);
          if (p.paymentMethod === "CREDIT") cardFees += amt * 0.0299;
          else if (p.paymentMethod === "DEBIT") cardFees += amt * 0.0149;
        }
      }

      cmv = Number(cmv.toFixed(2));
      cardFees = Number(cardFees.toFixed(2));
      const taxes = Number((grossRevenue * 0.04).toFixed(2));
      const netRevenue = Number((grossRevenue - taxes - cardFees).toFixed(2));
      const grossProfit = Number((netRevenue - cmv).toFixed(2));

      const monthTxs = allTransactions.filter((t) => {
        const refDate = t.paymentDate ? new Date(t.paymentDate) : new Date(t.dueDate);
        return monthKeyBr(refDate) === mKey;
      });
      const operatingExpenses = Number(
        monthTxs
          .filter((t) => t.type === "OUTFLOW" || t.type === "PAYABLE")
          .reduce((acc, t) => acc + Math.abs(Number(t.amount || 0)), 0)
          .toFixed(2)
      );

      const netProfit = Number((grossProfit - operatingExpenses).toFixed(2));
      const marginPct = grossRevenue > 0 ? Number(((netProfit / grossRevenue) * 100).toFixed(1)) : 0;

      return {
        label,
        grossRevenue,
        taxes,
        cardFees,
        netRevenue,
        cmv,
        grossProfit,
        operatingExpenses,
        netProfit,
        marginPct,
      };
    };

    const dreComparison = {
      month1: buildRealDreMonth(k1, monthLabelPt(m1Date.getFullYear(), m1Date.getMonth())),
      month2: buildRealDreMonth(k2, monthLabelPt(m2Date.getFullYear(), m2Date.getMonth())),
      month3: buildRealDreMonth(k3, `${monthLabelPt(m3Date.getFullYear(), m3Date.getMonth())} (Atual)`),
    };

    return {
      success: true,
      companyName: company.name,
      companyInfo,
      customers: customers.map((c) => ({
        id: c.id,
        name: c.name,
        document: c.document || "",
        customerType: c.taxRegime === "REVENDA" ? "REVENDA" : "CONSUMIDOR_FINAL",
      })),
      resaleSales: resaleSalesRows,
      stockReport: stockReportRows,
      stockSections,
      stockSuppliers,
      comodatos: comodatoRows.map((c) => ({
        ...c,
        quantity: Number(c.quantity || 1),
        unitValue: Number(c.unitValue || 0),
        totalValue: Number(c.quantity || 1) * Number(c.unitValue || 0),
      })),
      comodatoAssets: realComodatoAssets.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        brand: a.brand || "",
        model: a.model || "",
        location: a.location || "LOJA",
        status: a.status,
        value: Number(a.currentValue || a.acquisitionValue || 0),
        notes: a.notes || "",
        acquisitionDate: a.acquisitionDate ? new Date(a.acquisitionDate).toLocaleDateString("pt-BR") : "",
      })),
      dreComparison,
    };
  } catch (err: any) {
    console.error("Erro em getAllReportsDashboardData:", err);
    return {
      success: false,
      error: err.message,
      customers: [],
      resaleSales: [],
      stockReport: [],
      stockSections: [],
      stockSuppliers: [],
      comodatos: [],
      comodatoAssets: [],
      dreComparison: null,
    };
  }
}

export async function createComodatoLoan(input: {
  customerId?: string;
  customerName: string;
  customerDocument?: string;
  itemDescription: string;
  assetCode?: string;
  quantity: number;
  unitValue: number;
  loanDate: string;
  returnForecastDate?: string;
  notes?: string;
}) {
  try {
    await ensureComodatoTable();
    const company = await resolveActiveCompany();
    if (!company) return { success: false, error: "Empresa não identificada." };

    const id = `cmd_${Date.now()}`;
    await prisma.$executeRawUnsafe(
      `INSERT INTO "comodato_loans" ("id", "companyId", "customerId", "customerName", "customerDocument", "itemDescription", "assetCode", "quantity", "unitValue", "loanDate", "returnForecastDate", "status", "notes")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'EM_POSSE', $12)`,
      id,
      company.id,
      input.customerId || null,
      input.customerName,
      input.customerDocument || null,
      input.itemDescription,
      input.assetCode || `PAT-${Date.now().toString().slice(-4)}`,
      Number(input.quantity || 1),
      Number(input.unitValue || 0),
      input.loanDate || new Date().toISOString().slice(0, 10),
      input.returnForecastDate || null,
      input.notes || null
    );
    revalidatePath("/reports");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function updateComodatoStatus(
  id: string,
  status: "EM_POSSE" | "DEVOLVIDO" | "MANUTENCAO"
) {
  try {
    await ensureComodatoTable();
    await prisma.$executeRawUnsafe(
      `UPDATE "comodato_loans" SET "status" = $1 WHERE "id" = $2`,
      status,
      id
    );
    revalidatePath("/reports");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Aplica o Balanço Diário de Estoque / Insumos / Porções diretamente no banco de dados.
 */
export async function applyDailyStockBalance(
  items: Array<{ productId: string; countedStock: number }>
) {
  try {
    const company = await resolveActiveCompany();
    if (!company) return { success: false, error: "Empresa não encontrada." };

    const session = await getSession();
    let user = session?.userId
      ? await prisma.user.findUnique({ where: { id: session.userId } })
      : null;
    if (!user) {
      user = await prisma.user.findFirst({ where: { companyId: company.id } });
    }

    let updatedCount = 0;
    for (const item of items) {
      const prod = await prisma.product.findFirst({
        where: { id: item.productId, companyId: company.id },
      });
      if (!prod) continue;

      const current = Number(prod.stock || 0);
      const counted = Number(item.countedStock);
      if (!Number.isFinite(counted) || Math.abs(counted - current) < 0.001) continue;

      await prisma.product.update({
        where: { id: prod.id },
        data: { stock: counted },
      });

      if (counted < current && user) {
        await prisma.loss.create({
          data: {
            productId: prod.id,
            quantity: Number((current - counted).toFixed(3)),
            reason: "Diferença apurada no Balanço Diário de Conferência",
            companyId: company.id,
            userId: user.id,
          },
        });
      }

      updatedCount++;
    }

    revalidatePath("/reports");
    revalidatePath("/stock");
    revalidatePath("/losses");
    return { success: true, updatedCount };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

function toSpDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function calcReportDaysLeft(expirationDate: Date): number {
  const todayKey = toSpDateKey(new Date());
  const expKey =
    expirationDate.getUTCHours() === 0 && expirationDate.getUTCMinutes() === 0
      ? expirationDate.toISOString().slice(0, 10)
      : toSpDateKey(expirationDate);

  const [ty, tm, td] = todayKey.split("-").map(Number);
  const [ey, em, ed] = expKey.split("-").map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86400000);
}

export async function getLossesReport(filters?: {
  startDate?: string;
  endDate?: string;
  lossType?: string;
  userId?: string;
}) {
  try {
    const company = await resolveActiveCompany();
    if (!company) {
      return {
        success: false,
        error: "Empresa não identificada.",
        rows: [],
        users: [],
        summary: {
          totalRecords: 0,
          totalQuantity: 0,
          totalLossValue: 0,
          discardCount: 0,
          exchangeCount: 0,
          expiredCount: 0,
          otherCount: 0,
          discardValue: 0,
          exchangeValue: 0,
          expiredValue: 0,
          otherValue: 0,
        },
      };
    }

    const where: any = { companyId: company.id };
    if (filters?.lossType && filters.lossType !== "ALL") {
      where.lossType = filters.lossType;
    }
    if (filters?.userId && filters.userId !== "ALL") {
      where.userId = filters.userId;
    }
    if (filters?.startDate || filters?.endDate) {
      where.createdAt = {};
      if (filters.startDate) {
        where.createdAt.gte = new Date(`${filters.startDate.slice(0, 10)}T00:00:00`);
      }
      if (filters.endDate) {
        where.createdAt.lte = new Date(`${filters.endDate.slice(0, 10)}T23:59:59.999`);
      }
    }

    const [losses, users] = await Promise.all([
      prisma.loss.findMany({
        where,
        include: {
          product: {
            select: { id: true, name: true, unit: true, unitSale: true, cost: true, price: true },
          },
          user: { select: { id: true, name: true, role: true } },
          supplier: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.user.findMany({
        where: { companyId: company.id, active: true },
        select: { id: true, name: true, role: true },
        orderBy: { name: "asc" },
      }),
    ]);

    let totalQuantity = 0;
    let totalLossValue = 0;
    let discardCount = 0;
    let exchangeCount = 0;
    let expiredCount = 0;
    let otherCount = 0;
    let discardValue = 0;
    let exchangeValue = 0;
    let expiredValue = 0;
    let otherValue = 0;

    const rows = losses.map((l) => {
      const qty = Number(l.quantity || 0);
      const unitCost =
        l.unitCost !== null && l.unitCost !== undefined
          ? Number(l.unitCost)
          : Number(l.product?.cost ?? 0);
      const totalLoss = Number((qty * unitCost).toFixed(2));
      const lossType = l.lossType || "DISCARD";

      totalQuantity += qty;
      totalLossValue += totalLoss;

      if (lossType === "SUPPLIER_EXCHANGE") {
        exchangeCount++;
        exchangeValue += totalLoss;
      } else if (lossType === "EXPIRED") {
        expiredCount++;
        expiredValue += totalLoss;
      } else if (lossType === "OTHER") {
        otherCount++;
        otherValue += totalLoss;
      } else {
        discardCount++;
        discardValue += totalLoss;
      }

      return {
        id: l.id,
        receiptCode: l.receiptCode || `AV-${l.id.slice(0, 6).toUpperCase()}`,
        createdAt: l.createdAt.toISOString(),
        dateFormatted: new Date(l.createdAt).toLocaleString("pt-BR"),
        productId: l.productId,
        productName: l.product?.name || "Produto",
        productUnit: l.product?.unitSale || l.product?.unit || "UN",
        quantity: qty,
        unitCost,
        totalLoss,
        lossType,
        reason: l.reason || "Avaria",
        notes: l.notes || null,
        userId: l.userId,
        userName: l.user?.name || "Operador",
        supplierName: l.supplier?.name || null,
        hasPhoto: Boolean(l.photoData && l.photoData.length > 0),
      };
    });

    return {
      success: true,
      rows,
      users,
      summary: {
        totalRecords: rows.length,
        totalQuantity: Number(totalQuantity.toFixed(3)),
        totalLossValue: Number(totalLossValue.toFixed(2)),
        discardCount,
        exchangeCount,
        expiredCount,
        otherCount,
        discardValue: Number(discardValue.toFixed(2)),
        exchangeValue: Number(exchangeValue.toFixed(2)),
        expiredValue: Number(expiredValue.toFixed(2)),
        otherValue: Number(otherValue.toFixed(2)),
      },
    };
  } catch (err: any) {
    console.error("Erro em getLossesReport:", err);
    return {
      success: false,
      error: err.message || "Erro ao carregar relatório de avarias.",
      rows: [],
      users: [],
      summary: {
        totalRecords: 0,
        totalQuantity: 0,
        totalLossValue: 0,
        discardCount: 0,
        exchangeCount: 0,
        expiredCount: 0,
        otherCount: 0,
        discardValue: 0,
        exchangeValue: 0,
        expiredValue: 0,
        otherValue: 0,
      },
    };
  }
}

export async function getLossPhotoById(lossId: string) {
  try {
    const company = await resolveActiveCompany();
    if (!company) return { success: false, error: "Empresa não identificada." };

    const loss = await prisma.loss.findFirst({
      where: { id: lossId, companyId: company.id },
      select: {
        id: true,
        photoData: true,
        receiptCode: true,
        product: { select: { name: true } },
      },
    });

    if (!loss) return { success: false, error: "Registro de avaria não encontrado." };
    return {
      success: true,
      photoData: loss.photoData || null,
      receiptCode: loss.receiptCode || `AV-${loss.id.slice(0, 6).toUpperCase()}`,
      productName: loss.product?.name || "Produto",
    };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao carregar foto da avaria." };
  }
}

export async function getProductionByUserReport(filters?: {
  startDate?: string;
  endDate?: string;
  userId?: string;
}) {
  try {
    const company = await resolveActiveCompany();
    if (!company) {
      return { success: false, error: "Empresa não identificada.", byUser: [], logs: [], users: [] };
    }

    const where: any = { companyId: company.id };
    if (filters?.userId && filters.userId !== "ALL") {
      where.userId = filters.userId;
    }
    if (filters?.startDate || filters?.endDate) {
      where.createdAt = {};
      if (filters.startDate) {
        where.createdAt.gte = new Date(`${filters.startDate.slice(0, 10)}T00:00:00`);
      }
      if (filters.endDate) {
        where.createdAt.lte = new Date(`${filters.endDate.slice(0, 10)}T23:59:59.999`);
      }
    }

    const [logs, users] = await Promise.all([
      prisma.productionLog.findMany({
        where,
        include: {
          recipe: {
            include: {
              product: { select: { id: true, name: true, unit: true, unitSale: true } },
              items: { include: { product: { select: { cost: true } } } },
            },
          },
          user: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.user.findMany({
        where: { companyId: company.id, active: true },
        select: { id: true, name: true, role: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const groupMap = new Map<
      string,
      {
        userId: string;
        userName: string;
        userRole: string;
        totalLotes: number;
        totalProduzido: number;
        custoInsumos: number;
        recipeIds: Set<string>;
      }
    >();

    const serializedLogs = logs.map((l) => {
      const qty = Number(l.quantityProduced || 0);
      let costVal = 0;
      if (l.totalCost !== null && l.totalCost !== undefined) {
        costVal = Number(l.totalCost);
      } else {
        const y = Number(l.recipe?.yield || 1) || 1;
        const factor = qty / y;
        costVal = (l.recipe?.items || []).reduce(
          (acc, it) => acc + Number(it.quantity || 0) * factor * Number(it.product?.cost ?? 0),
          0
        );
      }
      costVal = Number(costVal.toFixed(2));

      const existing = groupMap.get(l.userId);
      if (existing) {
        existing.totalLotes += 1;
        existing.totalProduzido += qty;
        existing.custoInsumos += costVal;
        existing.recipeIds.add(l.recipeId);
      } else {
        groupMap.set(l.userId, {
          userId: l.userId,
          userName: l.user?.name || "Operador",
          userRole: l.user?.role || "OPERATOR",
          totalLotes: 1,
          totalProduzido: qty,
          custoInsumos: costVal,
          recipeIds: new Set([l.recipeId]),
        });
      }

      return {
        id: l.id,
        createdAt: l.createdAt.toISOString(),
        dateFormatted: new Date(l.createdAt).toLocaleString("pt-BR"),
        productName: l.recipe?.product?.name || "Produto",
        productUnit: l.recipe?.product?.unitSale || l.recipe?.product?.unit || "UN",
        quantityProduced: qty,
        batchNumber: l.batchNumber || "—",
        expirationDateFormatted: l.expirationDate
          ? new Date(l.expirationDate).toLocaleDateString("pt-BR")
          : "—",
        totalCost: costVal,
        notes: l.notes || null,
        userId: l.userId,
        userName: l.user?.name || "Operador",
        userRole: l.user?.role || "OPERATOR",
      };
    });

    const byUser = Array.from(groupMap.values())
      .map((g) => ({
        userId: g.userId,
        userName: g.userName,
        userRole: g.userRole,
        totalLotes: g.totalLotes,
        totalProduzido: Number(g.totalProduzido.toFixed(3)),
        custoInsumos: Number(g.custoInsumos.toFixed(2)),
        receitasDistintas: g.recipeIds.size,
      }))
      .sort((a, b) => b.totalLotes - a.totalLotes);

    return {
      success: true,
      byUser,
      logs: serializedLogs,
      users,
    };
  } catch (err: any) {
    console.error("Erro em getProductionByUserReport:", err);
    return {
      success: false,
      error: err.message || "Erro ao carregar relatório de produção por usuário.",
      byUser: [],
      logs: [],
      users: [],
    };
  }
}

export async function getExpirationsReport() {
  try {
    const company = await resolveActiveCompany();
    if (!company) {
      return {
        success: false,
        error: "Empresa não identificada.",
        items: [],
        summary: {
          expiredCount: 0,
          expiredCost: 0,
          criticalCount: 0,
          criticalCost: 0,
          attentionCount: 0,
          attentionCost: 0,
          preventiveCount: 0,
          preventiveCost: 0,
          safeCount: 0,
          totalRiskCost: 0,
        },
      };
    }

    const [allBatches, prodLogs] = await Promise.all([
      prisma.productBatch.findMany({
        where: { product: { companyId: company.id } },
        include: { product: true },
        orderBy: { expirationDate: "asc" },
      }),
      prisma.productionLog.findMany({
        where: { companyId: company.id, expirationDate: { not: null } },
        include: { recipe: { include: { product: true } } },
        orderBy: { expirationDate: "asc" },
      }),
    ]);

    const existingKeys = new Set<string>();
    for (const b of allBatches) {
      if (b.batchNumber?.trim()) {
        existingKeys.add(`${b.productId}::${b.batchNumber.trim()}`);
      }
    }

    const activeBatches = allBatches.filter((b) => Number(b.currentStock || 0) > 0);
    const batchRows = activeBatches.map((b) => {
      const daysLeft = calcReportDaysLeft(new Date(b.expirationDate));
      const qty = Number(b.currentStock || 0);
      const unitCost = Number(b.product?.cost ?? 0);
      const unitPrice = Number(b.product?.price ?? 0);
      return {
        id: b.id,
        productName: b.product?.name || "Produto",
        unit: b.product?.unitSale || b.product?.unit || "UN",
        batchNumber: b.batchNumber || `L-${b.id.slice(0, 6).toUpperCase()}`,
        source: "ESTOQUE",
        quantity: qty,
        unitCost,
        costAtRisk: Number((qty * unitCost).toFixed(2)),
        saleAtRisk: Number((qty * unitPrice).toFixed(2)),
        expirationDateFormatted: new Date(b.expirationDate).toLocaleDateString("pt-BR"),
        daysLeft,
        bucket:
          daysLeft < 0
            ? "EXPIRED"
            : daysLeft <= 5
            ? "CRITICAL_0_5"
            : daysLeft <= 15
            ? "ATTENTION_6_15"
            : daysLeft <= 30
            ? "PREVENTIVE_16_30"
            : "SAFE_30_PLUS",
      };
    });

    const prodRows = prodLogs
      .filter((pl) => {
        if (!pl.expirationDate || !pl.recipe?.product) return false;
        const bNum = pl.batchNumber?.trim();
        if (bNum && existingKeys.has(`${pl.recipe.productId}::${bNum}`)) return false;
        return true;
      })
      .map((pl) => {
        const exp = pl.expirationDate!;
        const daysLeft = calcReportDaysLeft(new Date(exp));
        const prod = pl.recipe!.product;
        const qty = Number(pl.quantityProduced || 0);
        const unitCost = Number(prod.cost ?? 0);
        const unitPrice = Number(prod.price ?? 0);
        return {
          id: `prod-${pl.id}`,
          productName: prod.name,
          unit: prod.unitSale || prod.unit || "UN",
          batchNumber: pl.batchNumber || `PROD-${pl.id.slice(0, 6).toUpperCase()}`,
          source: "PRODUCAO",
          quantity: qty,
          unitCost,
          costAtRisk: Number((qty * unitCost).toFixed(2)),
          saleAtRisk: Number((qty * unitPrice).toFixed(2)),
          expirationDateFormatted: new Date(exp).toLocaleDateString("pt-BR"),
          daysLeft,
          bucket:
            daysLeft < 0
              ? "EXPIRED"
              : daysLeft <= 5
              ? "CRITICAL_0_5"
              : daysLeft <= 15
              ? "ATTENTION_6_15"
              : daysLeft <= 30
              ? "PREVENTIVE_16_30"
              : "SAFE_30_PLUS",
        };
      });

    const items = [...batchRows, ...prodRows].sort((a, b) => a.daysLeft - b.daysLeft);

    const sumBucket = (bucket: string) => {
      const list = items.filter((i) => i.bucket === bucket);
      return {
        count: list.length,
        cost: Number(list.reduce((acc, i) => acc + i.costAtRisk, 0).toFixed(2)),
      };
    };

    const expired = sumBucket("EXPIRED");
    const critical = sumBucket("CRITICAL_0_5");
    const attention = sumBucket("ATTENTION_6_15");
    const preventive = sumBucket("PREVENTIVE_16_30");
    const safe = sumBucket("SAFE_30_PLUS");

    return {
      success: true,
      items,
      summary: {
        expiredCount: expired.count,
        expiredCost: expired.cost,
        criticalCount: critical.count,
        criticalCost: critical.cost,
        attentionCount: attention.count,
        attentionCost: attention.cost,
        preventiveCount: preventive.count,
        preventiveCost: preventive.cost,
        safeCount: safe.count,
        totalRiskCost: Number(
          (expired.cost + critical.cost + attention.cost + preventive.cost).toFixed(2)
        ),
      },
    };
  } catch (err: any) {
    console.error("Erro em getExpirationsReport:", err);
    return {
      success: false,
      error: err.message || "Erro ao carregar relatório de vencimentos.",
      items: [],
      summary: {
        expiredCount: 0,
        expiredCost: 0,
        criticalCount: 0,
        criticalCost: 0,
        attentionCount: 0,
        attentionCost: 0,
        preventiveCount: 0,
        preventiveCost: 0,
        safeCount: 0,
        totalRiskCost: 0,
      },
    };
  }
}

export async function getPriceChangesReport(filters?: {
  startDate?: string;
  endDate?: string;
  userName?: string;
  search?: string;
}) {
  try {
    const company = await resolveActiveCompany();
    const companyId = company?.id;
    if (!companyId) {
      return { success: false, error: "Empresa não encontrada.", rows: [], users: [] as string[], summary: { total: 0, increases: 0, decreases: 0 } };
    }

    const { ensurePriceHistoryTable } = await import("./labels");
    await ensurePriceHistoryTable();

    const rawRows = (await prisma.$queryRawUnsafe(
      `SELECT
         h."id",
         h."productId",
         h."oldPrice",
         h."newPrice",
         h."sectionName",
         h."userId",
         h."userName",
         h."changedAt",
         p."name" AS "productName",
         p."barcode" AS "barcode",
         p."internalCode" AS "internalCode"
       FROM "product_price_history" h
       LEFT JOIN "products" p ON p."id" = h."productId"
       WHERE h."companyId" = $1
       ORDER BY h."changedAt" DESC
       LIMIT 1000`,
      companyId
    )) as Array<any>;

    const usersSet = new Set<string>();
    const startMs = filters?.startDate ? new Date(`${filters.startDate}T00:00:00.000-03:00`).getTime() : null;
    const endMs = filters?.endDate ? new Date(`${filters.endDate}T23:59:59.999-03:00`).getTime() : null;
    const q = (filters?.search || "").trim().toLowerCase();

    const mapped = rawRows.map((r) => {
      const oldPrice = Number(r.oldPrice || 0);
      const newPrice = Number(r.newPrice || 0);
      const diffValue = Number((newPrice - oldPrice).toFixed(2));
      const diffPercent = oldPrice > 0 ? Number((((newPrice - oldPrice) / oldPrice) * 100).toFixed(2)) : 0;
      const uName = (r.userName || "Operador").trim();
      usersSet.add(uName);

      return {
        id: String(r.id),
        productId: String(r.productId),
        productName: String(r.productName || "Produto removido"),
        barcode: r.barcode ? String(r.barcode) : "",
        internalCode: r.internalCode ? String(r.internalCode) : "",
        sectionName: String(r.sectionName || "Sem Seção"),
        oldPrice,
        newPrice,
        diffValue,
        diffPercent,
        userId: String(r.userId || ""),
        userName: uName,
        changedAt: String(r.changedAt),
      };
    });

    const filtered = mapped.filter((row) => {
      const ts = new Date(row.changedAt).getTime();
      if (startMs && ts < startMs) return false;
      if (endMs && ts > endMs) return false;
      if (filters?.userName && filters.userName !== "ALL" && row.userName !== filters.userName) return false;
      if (q) {
        const hit =
          row.productName.toLowerCase().includes(q) ||
          row.barcode.toLowerCase().includes(q) ||
          row.internalCode.toLowerCase().includes(q) ||
          row.sectionName.toLowerCase().includes(q) ||
          row.userName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const increases = filtered.filter((r) => r.diffValue > 0).length;
    const decreases = filtered.filter((r) => r.diffValue < 0).length;

    return {
      success: true,
      rows: filtered,
      users: Array.from(usersSet).sort((a, b) => a.localeCompare(b)),
      summary: {
        total: filtered.length,
        increases,
        decreases,
      },
    };
  } catch (err: any) {
    console.error("Erro em getPriceChangesReport:", err);
    return {
      success: false,
      error: err?.message || "Erro ao carregar relatório de alteração de preços.",
      rows: [],
      users: [] as string[],
      summary: { total: 0, increases: 0, decreases: 0 },
    };
  }
}

export async function getMonthlyAndStockValuationReports(filters?: {
  startDate?: string;
  endDate?: string;
}) {
  try {
    const company = await resolveActiveCompany();
    if (!company) {
      return { success: false, error: "Empresa não encontrada." };
    }

    const startFilter = filters?.startDate
      ? new Date(`${filters.startDate}T00:00:00-03:00`)
      : null;
    const endFilter = filters?.endDate
      ? new Date(`${filters.endDate}T23:59:59.999-03:00`)
      : null;
    const hasDateRange =
      Boolean(startFilter && !isNaN(startFilter.getTime())) ||
      Boolean(endFilter && !isNaN(endFilter.getTime()));

    const [allCompanyStockEntries, sales, products, radarRows] = await Promise.all([
      prisma.stockEntry.findMany({
        where: { companyId: company.id },
        include: {
          supplier: { select: { name: true, document: true } },
          items: { select: { quantity: true, unitCost: true } },
        },
        orderBy: { entryDate: "desc" },
      }),
      prisma.sale.findMany({
        where: {
          companyId: company.id,
          status: "COMPLETED",
          ...(startFilter || endFilter
            ? {
                createdAt: {
                  ...(startFilter ? { gte: startFilter } : {}),
                  ...(endFilter ? { lte: endFilter } : {}),
                },
              }
            : {}),
        },
        include: {
          items: {
            select: {
              quantity: true,
              unitPrice: true,
              product: { select: { cost: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.product.findMany({
        where: {
          companyId: company.id,
          active: true,
          isRawMaterial: false,
          isPackaging: false,
        },
        include: { category: { select: { name: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.$queryRawUnsafe<Array<{ accessKey: string; issueDate: string; payloadJson: string }>>(
        `SELECT "accessKey", "issueDate", "payloadJson" FROM "radar_invoices" WHERE "companyId" = $1`,
        company.id
      ).catch(() => []),
    ]);

    const formatMonthLabel = (mKey: string) => {
      const [yStr, mStr] = mKey.split("-");
      const y = parseInt(yStr, 10);
      const mIdx = parseInt(mStr, 10) - 1;
      return monthLabelPt(y, mIdx);
    };

    const normalizeInvNum = (val?: string | null) =>
      String(val || "").trim().replace(/^0+/, "") || "SN";
    const RADAR_CUTOFF_MS = new Date("2026-11-08T00:00:00-03:00").getTime();

    // Índice global de todas as notas lançadas no Estoque (exclui balanços) para evitar duplicidade com Radar XML
    const stockSignatures: StockEntrySignature[] = [];
    for (const e of allCompanyStockEntries) {
      if (isBalanceOrAdjustmentEntry(e.invoiceNum, e.supplierId, (e as any).notes)) {
        continue;
      }
      stockSignatures.push({
        invNumClean: normalizeInvNum(e.invoiceNum),
        docDigits: normalizeDocDigits(e.supplier?.document),
        nameKey: normalizeSupplierKey(e.supplier?.name),
        amount: Number(e.totalAmount || 0),
        dateMs: new Date(e.entryDate).getTime(),
      });
    }

    const stockEntries = allCompanyStockEntries.filter((e) => {
      const dt = new Date(e.entryDate);
      if (startFilter && dt < startFilter) return false;
      if (endFilter && dt > endFilter) return false;
      return true;
    });

    // 1. Entradas de Notas Mensais (unindo StockEntry + Radar XML + Notas antigas Saipos sem duplicidade)
    const entriesByMonthMap = new Map<
      string,
      { monthKey: string; label: string; count: number; totalItems: number; totalAmount: number }
    >();
    const seenRadarNums = new Set<string>();

    const entryRows: Array<{
      id: string;
      monthKey: string;
      monthLabel: string;
      invoiceNum: string;
      entryDate: string;
      supplierName: string;
      supplierDoc: string;
      itemsCount: number;
      totalQuantity: number;
      totalAmount: number;
      origin: "ESTOQUE" | "RADAR" | "SAIPOS";
      originLabel: string;
    }> = [];

    for (const e of stockEntries) {
      if (isBalanceOrAdjustmentEntry(e.invoiceNum, e.supplierId, (e as any).notes)) {
        continue;
      }
      const dt = new Date(e.entryDate);
      const mKey = monthKeyBr(dt);
      const itemsQty = (e.items || []).reduce((acc, it) => acc + Number(it.quantity || 0), 0);
      const amount = Number(e.totalAmount || 0);

      const isLegacyDate = dt.getTime() < RADAR_CUTOFF_MS;
      const origin: "ESTOQUE" | "RADAR" | "SAIPOS" = isLegacyDate ? "SAIPOS" : "ESTOQUE";
      const originLabel = isLegacyDate ? "Saipos (Lançada no Estoque)" : "Lançada no Estoque";

      const cur = entriesByMonthMap.get(mKey) || {
        monthKey: mKey,
        label: formatMonthLabel(mKey),
        count: 0,
        totalItems: 0,
        totalAmount: 0,
      };
      cur.count += 1;
      cur.totalItems += itemsQty;
      cur.totalAmount += amount;
      entriesByMonthMap.set(mKey, cur);

      entryRows.push({
        id: e.id,
        monthKey: mKey,
        monthLabel: formatMonthLabel(mKey),
        invoiceNum: e.invoiceNum || "S/N",
        entryDate: dt.toISOString(),
        supplierName: e.supplier?.name || "Fornecedor não informado",
        supplierDoc: e.supplier?.document || "",
        itemsCount: e.items?.length || 0,
        totalQuantity: Number(itemsQty.toFixed(3)),
        totalAmount: Number(amount.toFixed(2)),
        origin,
        originLabel,
      });
    }

    for (const r of radarRows || []) {
      try {
        const inv = JSON.parse(r.payloadJson || "{}");
        const invNumRaw = String(inv.invoiceNum || "").trim();
        const invNumClean = normalizeInvNum(invNumRaw);
        if (!invNumRaw || /^9900\d{2}$/.test(invNumRaw)) continue;
        if (invNumClean !== "SN" && seenRadarNums.has(invNumClean)) continue;
        if (String(inv.supplierName || "").includes("(TESTE)")) continue;

        const dt = new Date(inv.issueDate || r.issueDate);
        if (isNaN(dt.getTime())) continue;
        const amount = Number(inv.totalAmount || 0);
        if (
          matchesExistingStockEntry(
            stockSignatures,
            invNumClean,
            inv.supplierCnpj,
            inv.supplierName,
            amount,
            dt.getTime()
          )
        ) {
          continue;
        }
        if (startFilter && dt < startFilter) continue;
        if (endFilter && dt > endFilter) continue;
        if (invNumClean !== "SN") seenRadarNums.add(invNumClean);

        const mKey = monthKeyBr(dt);
        const itemsArr = Array.isArray(inv.itemsPreview) ? inv.itemsPreview : [];
        const itemsQty = itemsArr.reduce((acc: number, it: any) => acc + Number(it.quantity || 0), 0);
        const isSaipos = dt.getTime() < RADAR_CUTOFF_MS || Boolean(inv.isLegacySaipos);

        const cur = entriesByMonthMap.get(mKey) || {
          monthKey: mKey,
          label: formatMonthLabel(mKey),
          count: 0,
          totalItems: 0,
          totalAmount: 0,
        };
        cur.count += 1;
        cur.totalItems += itemsQty;
        cur.totalAmount += amount;
        entriesByMonthMap.set(mKey, cur);

        entryRows.push({
          id: `radar-${r.accessKey}`,
          monthKey: mKey,
          monthLabel: formatMonthLabel(mKey),
          invoiceNum: invNumRaw,
          entryDate: dt.toISOString(),
          supplierName: inv.supplierName || "Fornecedor Radar XML",
          supplierDoc: inv.supplierCnpj || "",
          itemsCount: itemsArr.length,
          totalQuantity: Number(itemsQty.toFixed(3)),
          totalAmount: Number(amount.toFixed(2)),
          origin: isSaipos ? "SAIPOS" : "RADAR",
          originLabel: isSaipos ? "Sistema Saipos (Legado)" : "Radar XML (SEFAZ)",
        });
      } catch {
        // ignora payload inválido
      }
    }

    entryRows.sort((a, b) => new Date(b.entryDate).getTime() - new Date(a.entryDate).getTime());

    const monthlyEntries = Array.from(entriesByMonthMap.values())
      .map((m) => ({
        ...m,
        totalItems: Number(m.totalItems.toFixed(3)),
        totalAmount: Number(m.totalAmount.toFixed(2)),
      }))
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));

    // 2. Vendas Mensais
    const salesByMonthMap = new Map<
      string,
      {
        monthKey: string;
        label: string;
        count: number;
        grossTotal: number;
        discountTotal: number;
        netTotal: number;
        costTotal: number;
        itemsCount: number;
      }
    >();

    for (const s of sales) {
      const mKey = monthKeyBr(new Date(s.createdAt));
      const cur = salesByMonthMap.get(mKey) || {
        monthKey: mKey,
        label: formatMonthLabel(mKey),
        count: 0,
        grossTotal: 0,
        discountTotal: 0,
        netTotal: 0,
        costTotal: 0,
        itemsCount: 0,
      };

      const subtotal = Number(s.subtotal || s.total || 0);
      const discount = Number(s.discount || 0);
      const total = Number(s.total || 0);
      let saleCost = 0;
      let saleQty = 0;
      for (const it of s.items || []) {
        const q = Number(it.quantity || 0);
        saleQty += q;
        saleCost += q * Number(it.product?.cost || 0);
      }

      cur.count += 1;
      cur.grossTotal += subtotal;
      cur.discountTotal += discount;
      cur.netTotal += total;
      cur.costTotal += saleCost;
      cur.itemsCount += saleQty;
      salesByMonthMap.set(mKey, cur);
    }

    // Incorpora totais mensais históricos oficiais do sistema anterior (Saipos) apenas para Empório Agrobelem
    const isEmporio = isEmporioCompany(company);
    if (isEmporio) {
      for (const sh of SAIPOS_MONTHLY_HISTORY) {
        if (hasDateRange) {
          const [sy, sm] = sh.monthKey.split("-");
          const lastDay = new Date(Number(sy), Number(sm), 0).getDate();
          const mStart = new Date(`${sh.monthKey}-01T00:00:00-03:00`);
          const mEnd = new Date(`${sh.monthKey}-${String(lastDay).padStart(2, "0")}T23:59:59.999-03:00`);
          if (startFilter && startFilter > mEnd) continue;
          if (endFilter && endFilter < mStart) continue;
        }
        const cur = salesByMonthMap.get(sh.monthKey) || {
          monthKey: sh.monthKey,
          label: formatMonthLabel(sh.monthKey),
          count: 0,
          grossTotal: 0,
          discountTotal: 0,
          netTotal: 0,
          costTotal: 0,
          itemsCount: 0,
        };
        cur.count += sh.count;
        cur.grossTotal += sh.total;
        cur.netTotal += sh.total;
        salesByMonthMap.set(sh.monthKey, cur);
      }
    }

    const monthlySales = Array.from(salesByMonthMap.values())
      .map((m) => {
        const grossProfit = m.netTotal - m.costTotal;
        const marginPct = m.netTotal > 0 ? (grossProfit / m.netTotal) * 100 : 0;
        const avgTicket = m.count > 0 ? m.netTotal / m.count : 0;
        return {
          ...m,
          grossTotal: Number(m.grossTotal.toFixed(2)),
          discountTotal: Number(m.discountTotal.toFixed(2)),
          netTotal: Number(m.netTotal.toFixed(2)),
          costTotal: Number(m.costTotal.toFixed(2)),
          grossProfit: Number(grossProfit.toFixed(2)),
          marginPct: Number(marginPct.toFixed(1)),
          avgTicket: Number(avgTicket.toFixed(2)),
          itemsCount: Number(m.itemsCount.toFixed(3)),
        };
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));

    // 3. Entradas x Vendas (com foco padrão no mês passado)
    const nowSp = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const prevMonthDate = new Date(nowSp.getFullYear(), nowSp.getMonth() - 1, 1);
    const previousMonthKey = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}`;

    const allMonthKeys = Array.from(
      new Set<string>([previousMonthKey, ...entriesByMonthMap.keys(), ...salesByMonthMap.keys()])
    ).sort((a, b) => b.localeCompare(a));

    const entriesVsSales = allMonthKeys.map((mKey) => {
      const ent = entriesByMonthMap.get(mKey);
      const sal = salesByMonthMap.get(mKey);
      const entriesAmount = Number((ent?.totalAmount || 0).toFixed(2));
      const entriesCount = ent?.count || 0;
      const salesAmount = Number((sal?.netTotal || 0).toFixed(2));
      const salesCount = sal?.count || 0;
      const balance = Number((salesAmount - entriesAmount).toFixed(2));
      const entryToSalePct = salesAmount > 0 ? Number(((entriesAmount / salesAmount) * 100).toFixed(1)) : 0;

      return {
        monthKey: mKey,
        label: formatMonthLabel(mKey),
        isPreviousMonth: mKey === previousMonthKey,
        entriesCount,
        entriesAmount,
        salesCount,
        salesAmount,
        balance,
        entryToSalePct,
      };
    });

    // 4. Valor Atual em Custo e Venda do Estoque de Produtos de Venda
    const saleStockRows = products
      .filter((p) => !isExcludedFromResaleStock(p))
      .map((p) => {
        const stock = Number(p.stock || 0);
        const cost = Number(p.cost || 0);
        const price = Number(p.price || 0);
        const positiveStock = Math.max(0, stock);
        const totalCost = Number((positiveStock * cost).toFixed(2));
        const totalSale = Number((positiveStock * price).toFixed(2));
        const potentialProfit = Number((totalSale - totalCost).toFixed(2));
        const marginPct = totalSale > 0 ? Number(((potentialProfit / totalSale) * 100).toFixed(1)) : 0;

        return {
          id: p.id,
          code: p.internalCode || p.barcode || p.sku || "S/C",
          name: p.name,
          category: p.category?.name || "Sem Categoria",
          unit: p.unit || "UN",
          stock,
          cost: Number(cost.toFixed(2)),
          price: Number(price.toFixed(2)),
          totalCost,
          totalSale,
          potentialProfit,
          marginPct,
        };
      });

    const positiveItems = saleStockRows.filter((r) => r.stock > 0);
    const totalCostValue = Number(positiveItems.reduce((a, r) => a + r.totalCost, 0).toFixed(2));
    const totalSaleValue = Number(positiveItems.reduce((a, r) => a + r.totalSale, 0).toFixed(2));
    const totalPotentialProfit = Number((totalSaleValue - totalCostValue).toFixed(2));
    const avgMarginPct =
      totalSaleValue > 0 ? Number(((totalPotentialProfit / totalSaleValue) * 100).toFixed(1)) : 0;

    return {
      success: true,
      previousMonthKey,
      previousMonthLabel: formatMonthLabel(previousMonthKey),
      monthlyEntries,
      entryRows,
      monthlySales,
      entriesVsSales,
      salesStockValuation: {
        rows: saleStockRows,
        summary: {
          totalSkus: saleStockRows.length,
          positiveSkus: positiveItems.length,
          totalCostValue,
          totalSaleValue,
          totalPotentialProfit,
          avgMarginPct,
        },
      },
    };
  } catch (err: any) {
    console.error("Erro em getMonthlyAndStockValuationReports:", err);
    return {
      success: false,
      error: err?.message || "Erro ao carregar relatórios mensais e de valorização do estoque.",
    };
  }
}

export async function getPeriodSummaryReport(input: { startDate: string; endDate: string }) {
  try {
    const company = await resolveActiveCompany();
    if (!company) {
      return { success: false, error: "Empresa não encontrada." };
    }

    const start = new Date(`${input.startDate}T00:00:00-03:00`);
    const end = new Date(`${input.endDate}T23:59:59.999-03:00`);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
      return { success: false, error: "Período inválido. Verifique as datas inicial e final." };
    }

    const [allCompanyStockEntries, radarRows, sales, products] = await Promise.all([
      prisma.stockEntry.findMany({
        where: { companyId: company.id },
        include: { supplier: { select: { name: true, document: true } } },
        orderBy: { entryDate: "desc" },
      }),
      prisma.$queryRawUnsafe<Array<{ accessKey: string; issueDate: string; payloadJson: string }>>(
        `SELECT "accessKey", "issueDate", "payloadJson" FROM "radar_invoices" WHERE "companyId" = $1`,
        company.id
      ).catch(() => []),
      prisma.sale.findMany({
        where: { companyId: company.id, status: "COMPLETED", createdAt: { gte: start, lte: end } },
        include: {
          items: { select: { quantity: true, product: { select: { cost: true } } } },
        },
      }),
      prisma.product.findMany({
        where: { companyId: company.id, active: true, isRawMaterial: false, isPackaging: false },
        include: { category: { select: { name: true } } },
      }),
    ]);

    const normalizeInvNum = (val?: string | null) =>
      String(val || "").trim().replace(/^0+/, "") || "SN";
    const RADAR_CUTOFF_MS = new Date("2026-11-08T00:00:00-03:00").getTime();
    const seenRadarNums = new Set<string>();

    const stockSignatures: StockEntrySignature[] = [];
    for (const e of allCompanyStockEntries) {
      if (isBalanceOrAdjustmentEntry(e.invoiceNum, e.supplierId, (e as any).notes)) {
        continue;
      }
      stockSignatures.push({
        invNumClean: normalizeInvNum(e.invoiceNum),
        docDigits: normalizeDocDigits(e.supplier?.document),
        nameKey: normalizeSupplierKey(e.supplier?.name),
        amount: Number(e.totalAmount || 0),
        dateMs: new Date(e.entryDate).getTime(),
      });
    }

    const stockEntries = allCompanyStockEntries.filter((e) => {
      const dt = new Date(e.entryDate);
      return dt >= start && dt <= end;
    });

    const purchaseNotes: Array<{
      id: string;
      invoiceNum: string;
      date: string;
      supplierName: string;
      origin: string;
      amount: number;
    }> = [];

    for (const e of stockEntries) {
      if (isBalanceOrAdjustmentEntry(e.invoiceNum, e.supplierId, (e as any).notes)) {
        continue;
      }
      purchaseNotes.push({
        id: e.id,
        invoiceNum: e.invoiceNum || "S/N",
        date: new Date(e.entryDate).toISOString(),
        supplierName: e.supplier?.name || "Fornecedor não informado",
        origin: new Date(e.entryDate).getTime() < RADAR_CUTOFF_MS ? "Saipos (Estoque)" : "Estoque",
        amount: Number(Number(e.totalAmount || 0).toFixed(2)),
      });
    }

    for (const r of radarRows || []) {
      try {
        const inv = JSON.parse(r.payloadJson || "{}");
        const invNumRaw = String(inv.invoiceNum || "").trim();
        const invClean = normalizeInvNum(invNumRaw);
        if (!invNumRaw || /^9900\d{2}$/.test(invNumRaw)) continue;
        if (invClean !== "SN" && seenRadarNums.has(invClean)) continue;
        if (String(inv.supplierName || "").includes("(TESTE)")) continue;

        const dt = new Date(inv.issueDate || r.issueDate);
        if (isNaN(dt.getTime()) || dt < start || dt > end) continue;
        const amount = Number(Number(inv.totalAmount || 0).toFixed(2));
        if (
          matchesExistingStockEntry(
            stockSignatures,
            invClean,
            inv.supplierCnpj,
            inv.supplierName,
            amount,
            dt.getTime()
          )
        ) {
          continue;
        }
        if (invClean !== "SN") seenRadarNums.add(invClean);

        purchaseNotes.push({
          id: `radar-${r.accessKey}`,
          invoiceNum: invNumRaw,
          date: dt.toISOString(),
          supplierName: inv.supplierName || "Fornecedor Radar XML",
          origin: dt.getTime() < RADAR_CUTOFF_MS || inv.isLegacySaipos ? "Sistema Saipos" : "Radar XML",
          amount,
        });
      } catch {}
    }

    purchaseNotes.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const purchasesTotal = Number(purchaseNotes.reduce((a, n) => a + n.amount, 0).toFixed(2));

    let salesCount = sales.length;
    let salesTotal = Number(sales.reduce((a, s) => a + Number(s.total || 0), 0).toFixed(2));
    let salesCostTotal = 0;
    for (const s of sales) {
      for (const it of s.items || []) {
        salesCostTotal += Number(it.quantity || 0) * Number(it.product?.cost || 0);
      }
    }
    salesCostTotal = Number(salesCostTotal.toFixed(2));

    // Se o período selecionado cobrir meses inteiros do histórico Saipos na Empório, inclui os totais mensais fechados
    const isEmporio = isEmporioCompany(company);
    let saiposIncludedMonths: string[] = [];
    let hasPartialSaiposRange = false;

    if (isEmporio) {
      for (const sm of SAIPOS_MONTHLY_HISTORY) {
        const smStart = new Date(`${sm.start}T00:00:00-03:00`);
        const smEnd = new Date(`${sm.end}T23:59:59.999-03:00`);
        if (start <= smStart && end >= smEnd) {
          salesCount += sm.count;
          salesTotal = Number((salesTotal + sm.total).toFixed(2));
          saiposIncludedMonths.push(sm.label);
        } else if (start <= smEnd && end >= smStart) {
          hasPartialSaiposRange = true;
        }
      }
    }

    // Estoque atual (apenas produtos de venda)
    let stockCostValue = 0;
    let stockSaleValue = 0;
    let stockPositiveSkus = 0;
    for (const p of products) {
      if (isExcludedFromResaleStock(p)) {
        continue;
      }
      const stk = Number(p.stock || 0);
      if (stk > 0) {
        stockPositiveSkus += 1;
        stockCostValue += stk * Number(p.cost || 0);
        stockSaleValue += stk * Number(p.price || 0);
      }
    }
    stockCostValue = Number(stockCostValue.toFixed(2));
    stockSaleValue = Number(stockSaleValue.toFixed(2));

    return {
      success: true,
      startDate: input.startDate,
      endDate: input.endDate,
      purchasesCount: purchaseNotes.length,
      purchasesTotal,
      purchaseNotes,
      salesCount,
      salesTotal,
      salesCostTotal,
      saiposIncludedMonths,
      hasPartialSaiposRange,
      stockPositiveSkus,
      stockCostValue,
      stockSaleValue,
      stockPotentialProfit: Number((stockSaleValue - stockCostValue).toFixed(2)),
    };
  } catch (err: any) {
    console.error("Erro em getPeriodSummaryReport:", err);
    return { success: false, error: err?.message || "Erro ao gerar resumo por período." };
  }
}

/**
 * Relatório mensal consolidado de Abril a Novembro/2026:
 * Compras + Custos/Despesas - Vendas = Saldo / Estoque Atual
 */
export async function getAprilToNovemberSummaryReport(params?: { startDate?: string; endDate?: string } | number) {
  try {
    const company = await resolveActiveCompany();
    if (!company) {
      return { success: false, error: "Empresa ativa não encontrada." };
    }

    const startStr = typeof params === "object" && params?.startDate ? params.startDate : "2026-04-01";
    const endStr = typeof params === "object" && params?.endDate ? params.endDate : "2026-11-30";
    const startDt = new Date(`${startStr}T00:00:00-03:00`);
    const endDt = new Date(`${endStr}T23:59:59.999-03:00`);
    if (isNaN(startDt.getTime()) || isNaN(endDt.getTime()) || startDt > endDt) {
      return { success: false, error: "Período inválido. Verifique as datas inicial e final." };
    }

    const [allStockEntries, radarRows, sales, transactions, products] = await Promise.all([
      prisma.stockEntry.findMany({
        where: { companyId: company.id },
        include: { supplier: { select: { name: true, document: true } } },
      }),
      prisma
        .$queryRawUnsafe<Array<{ accessKey: string; issueDate: string; payloadJson: string }>>(
          `SELECT "accessKey", "issueDate", "payloadJson" FROM "radar_invoices" WHERE "companyId" = $1`,
          company.id
        )
        .catch(() => []),
      prisma.sale.findMany({
        where: { companyId: company.id, status: "COMPLETED" },
        include: {
          items: { select: { quantity: true, product: { select: { cost: true } } } },
          payments: { select: { paymentMethod: true, amount: true } },
        },
      }),
      prisma.transaction.findMany({
        where: { companyId: company.id },
      }),
      prisma.product.findMany({
        where: { companyId: company.id, active: true, isRawMaterial: false, isPackaging: false },
        include: { category: { select: { name: true } } },
      }),
    ]);

    const normalizeInvNum = (val?: string | null) =>
      String(val || "").trim().replace(/^0+/, "") || "SN";

    const stockSignatures: StockEntrySignature[] = [];
    for (const e of allStockEntries) {
      if (isBalanceOrAdjustmentEntry(e.invoiceNum, e.supplierId)) continue;
      stockSignatures.push({
        invNumClean: normalizeInvNum(e.invoiceNum),
        docDigits: normalizeDocDigits(e.supplier?.document),
        nameKey: normalizeSupplierKey(e.supplier?.name),
        amount: Number(e.totalAmount || 0),
        dateMs: new Date(e.entryDate).getTime(),
      });
    }

    const targetMonths: Array<{ monthKey: string; label: string }> = [];
    {
      const [sy, sm] = startStr.split("-").map(Number);
      const [ey, em] = endStr.split("-").map(Number);
      let cy = sy;
      let cm = sm;
      while (cy < ey || (cy === ey && cm <= em)) {
        targetMonths.push({
          monthKey: `${cy}-${String(cm).padStart(2, "0")}`,
          label: monthLabelPt(cy, cm - 1),
        });
        cm += 1;
        if (cm > 12) {
          cm = 1;
          cy += 1;
        }
      }
    }

    const monthMap = new Map<
      string,
      {
        monthKey: string;
        label: string;
        purchasesCount: number;
        purchasesTotal: number;
        operatingCosts: number;
        cmvCost: number;
        salesCount: number;
        salesTotal: number;
        purchasesByOriginMap: Map<string, { count: number; total: number }>;
        costsByCategoryMap: Map<string, { count: number; total: number }>;
        salesBySourceMap: Map<string, { count: number; total: number }>;
        purchaseItems: Array<{ date: string; invoiceNum: string; supplierName: string; origin: string; amount: number }>;
        costItems: Array<{ date: string; category: string; description: string; method: string; amount: number }>;
        saleItems: Array<{ date: string; code: string; source: string; payment: string; amount: number }>;
      }
    >();

    for (const tm of targetMonths) {
      monthMap.set(tm.monthKey, {
        monthKey: tm.monthKey,
        label: tm.label,
        purchasesCount: 0,
        purchasesTotal: 0,
        operatingCosts: 0,
        cmvCost: 0,
        salesCount: 0,
        salesTotal: 0,
        purchasesByOriginMap: new Map(),
        costsByCategoryMap: new Map(),
        salesBySourceMap: new Map(),
        purchaseItems: [],
        costItems: [],
        saleItems: [],
      });
    }

    const addGroup = (m: Map<string, { count: number; total: number }>, key: string, val: number, countInc = 1) => {
      const cur = m.get(key) || { count: 0, total: 0 };
      cur.count += countInc;
      cur.total += val;
      m.set(key, cur);
    };

    const RADAR_CUTOFF_MS = new Date("2026-11-08T00:00:00-03:00").getTime();

    for (const e of allStockEntries) {
      if (isBalanceOrAdjustmentEntry(e.invoiceNum, e.supplierId)) continue;
      const dt = new Date(e.entryDate);
      if (dt < startDt || dt > endDt) continue;
      const mKey = monthKeyBr(dt);
      const row = monthMap.get(mKey);
      if (row) {
        const amt = Number(e.totalAmount || 0);
        const origin = dt.getTime() < RADAR_CUTOFF_MS ? "Saipos (Estoque)" : "Lançada no Estoque";
        row.purchasesCount += 1;
        row.purchasesTotal += amt;
        addGroup(row.purchasesByOriginMap, origin, amt);
        row.purchaseItems.push({
          date: dt.toISOString(),
          invoiceNum: e.invoiceNum || "S/N",
          supplierName: e.supplier?.name || "Fornecedor não informado",
          origin,
          amount: Number(amt.toFixed(2)),
        });
      }
    }

    const seenRadarNums = new Set<string>();
    for (const r of radarRows || []) {
      try {
        const inv = JSON.parse(r.payloadJson || "{}");
        const invNumRaw = String(inv.invoiceNum || "").trim();
        const invClean = normalizeInvNum(invNumRaw);
        if (!invNumRaw || /^9900\d{2}$/.test(invNumRaw)) continue;
        if (invClean !== "SN" && seenRadarNums.has(invClean)) continue;
        if (String(inv.supplierName || "").includes("(TESTE)")) continue;

        const dt = new Date(inv.issueDate || r.issueDate);
        if (isNaN(dt.getTime()) || dt < startDt || dt > endDt) continue;
        const amount = Number(inv.totalAmount || 0);
        if (
          matchesExistingStockEntry(
            stockSignatures,
            invClean,
            inv.supplierCnpj,
            inv.supplierName,
            amount,
            dt.getTime()
          )
        ) {
          continue;
        }
        if (invClean !== "SN") seenRadarNums.add(invClean);

        const mKey = monthKeyBr(dt);
        const row = monthMap.get(mKey);
        if (row) {
          const origin = dt.getTime() < RADAR_CUTOFF_MS || inv.isLegacySaipos ? "Saipos (XML)" : "Radar XML";
          row.purchasesCount += 1;
          row.purchasesTotal += amount;
          addGroup(row.purchasesByOriginMap, origin, amount);
          row.purchaseItems.push({
            date: dt.toISOString(),
            invoiceNum: invNumRaw,
            supplierName: inv.supplierName || "Fornecedor Radar XML",
            origin,
            amount: Number(amount.toFixed(2)),
          });
        }
      } catch {}
    }

    for (const s of sales) {
      const dt = new Date(s.createdAt);
      if (dt < startDt || dt > endDt) continue;
      const mKey = monthKeyBr(dt);
      const row = monthMap.get(mKey);
      if (row) {
        const total = Number(s.total || 0);
        const payLabel = (s.payments || []).map((p) => p.paymentMethod).join("+") || "PDV";
        row.salesCount += 1;
        row.salesTotal += total;
        addGroup(row.salesBySourceMap, `PDV Cybertech (${payLabel})`, total);
        row.saleItems.push({
          date: dt.toISOString(),
          code: s.id.slice(0, 8),
          source: "PDV Cybertech",
          payment: payLabel,
          amount: Number(total.toFixed(2)),
        });
        for (const it of s.items || []) {
          row.cmvCost += Number(it.quantity || 0) * Number(it.product?.cost || 0);
        }
      }
    }

    if (isEmporioCompany(company)) {
      for (const sh of SAIPOS_MONTHLY_HISTORY) {
        const smStart = new Date(`${sh.start}T00:00:00-03:00`);
        const smEnd = new Date(`${sh.end}T23:59:59.999-03:00`);
        if (startDt <= smEnd && endDt >= smStart) {
          const row = monthMap.get(sh.monthKey);
          if (row) {
            row.salesCount += sh.count;
            row.salesTotal += sh.total;
            addGroup(row.salesBySourceMap, "Sistema Saipos (Legado)", sh.total, sh.count);
            row.saleItems.push({
              date: smStart.toISOString(),
              code: `SAIPOS-${sh.monthKey}`,
              source: `Saipos Consolidado (${sh.count} vendas)`,
              payment: "Consolidado",
              amount: sh.total,
            });
          }
        }
      }
    }

    for (const t of transactions) {
      if (t.type !== "OUTFLOW" && t.type !== "PAYABLE") continue;
      const dt = new Date(t.paymentDate || t.dueDate);
      if (dt < startDt || dt > endDt) continue;
      const mKey = monthKeyBr(dt);
      const row = monthMap.get(mKey);
      if (row) {
        const amt = Math.abs(Number(t.amount || 0));
        const cat = t.category || "Sem Categoria";
        row.operatingCosts += amt;
        addGroup(row.costsByCategoryMap, cat, amt);
        row.costItems.push({
          date: dt.toISOString(),
          category: cat,
          description: (t.description || cat).replace(/^\[SAIPOS-HIST\]\s*/i, ""),
          method: t.paymentMethod || "Outros",
          amount: Number(amt.toFixed(2)),
        });
      }
    }

    let currentStockCost = 0;
    let currentStockSale = 0;
    for (const p of products) {
      if (isExcludedFromResaleStock(p)) continue;
      const stk = Number(p.stock || 0);
      if (stk > 0) {
        currentStockCost += stk * Number(p.cost || 0);
        currentStockSale += stk * Number(p.price || 0);
      }
    }
    currentStockCost = Number(currentStockCost.toFixed(2));
    currentStockSale = Number(currentStockSale.toFixed(2));

    const mapToArr = (m: Map<string, { count: number; total: number }>) =>
      Array.from(m.entries())
        .map(([name, v]) => ({ name, count: v.count, total: Number(v.total.toFixed(2)) }))
        .sort((a, b) => b.total - a.total);

    const rows = Array.from(monthMap.values()).map((r) => {
      const purchases = Number(r.purchasesTotal.toFixed(2));
      const costs = Number(r.operatingCosts.toFixed(2));
      const salesVal = Number(r.salesTotal.toFixed(2));
      const netBalance = Number((purchases + costs - salesVal).toFixed(2));
      return {
        monthKey: r.monthKey,
        label: r.label,
        purchasesCount: r.purchasesCount,
        purchasesTotal: purchases,
        operatingCosts: costs,
        cmvCost: Number(r.cmvCost.toFixed(2)),
        salesCount: r.salesCount,
        salesTotal: salesVal,
        netBalance,
        hasPurchases: purchases > 0,
        hasCosts: costs > 0,
        hasSales: salesVal > 0,
        level2: {
          purchasesByOrigin: mapToArr(r.purchasesByOriginMap),
          costsByCategory: mapToArr(r.costsByCategoryMap),
          salesBySource: mapToArr(r.salesBySourceMap),
        },
        level3: {
          purchaseItems: r.purchaseItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
          costItems: r.costItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
          saleItems: r.saleItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
        },
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        purchasesCount: acc.purchasesCount + r.purchasesCount,
        purchasesTotal: Number((acc.purchasesTotal + r.purchasesTotal).toFixed(2)),
        operatingCosts: Number((acc.operatingCosts + r.operatingCosts).toFixed(2)),
        salesCount: acc.salesCount + r.salesCount,
        salesTotal: Number((acc.salesTotal + r.salesTotal).toFixed(2)),
        netBalance: Number((acc.netBalance + r.netBalance).toFixed(2)),
      }),
      {
        purchasesCount: 0,
        purchasesTotal: 0,
        operatingCosts: 0,
        salesCount: 0,
        salesTotal: 0,
        netBalance: 0,
      }
    );

    return {
      success: true,
      startDate: startStr,
      endDate: endStr,
      rows,
      totals,
      currentStockCost,
      currentStockSale,
    };
  } catch (err: any) {
    console.error("Erro em getAprilToNovemberSummaryReport:", err);
    return { success: false, error: err?.message || "Erro ao gerar fechamento Abril a Novembro." };
  }
}

export async function getCashRegisterSalesReport(input: {
  startDate: string;
  endDate: string;
  operatorId?: string;
  status?: string;
}) {
  try {
    const company = await resolveActiveCompany();
    if (!company) {
      return { success: false, error: "Empresa ativa não encontrada." };
    }

    const start = new Date(`${input.startDate}T00:00:00-03:00`);
    const end = new Date(`${input.endDate}T23:59:59.999-03:00`);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
      return { success: false, error: "Período inválido." };
    }

    const [registersRaw, allCompanyRegisters] = await Promise.all([
      prisma.cashRegister.findMany({
        where: {
          companyId: company.id,
          openingTime: { gte: start, lte: end },
          ...(input.operatorId && input.operatorId !== "ALL" ? { operatorId: input.operatorId } : {}),
          ...(input.status && input.status !== "ALL" ? { status: input.status } : {}),
        },
        include: {
          operator: { select: { id: true, name: true } },
          movements: true,
          sales: {
            where: { status: "COMPLETED" },
            include: {
              payments: true,
              customer: { select: { name: true } },
              items: {
                include: {
                  product: { select: { id: true, name: true, unit: true, barcode: true } },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { openingTime: "desc" },
      }),
      prisma.cashRegister.findMany({
        where: { companyId: company.id },
        select: { operator: { select: { id: true, name: true } } },
        distinct: ["operatorId"],
      }),
    ]);

    const minOpen =
      registersRaw.length > 0
        ? registersRaw.reduce((min, r) => (r.openingTime < min ? r.openingTime : min), registersRaw[0].openingTime)
        : start;

    const unlinkedSales =
      registersRaw.length > 0
        ? await prisma.sale.findMany({
            where: {
              companyId: company.id,
              status: "COMPLETED",
              cashRegisterId: null,
              createdAt: { gte: minOpen },
            },
            include: {
              payments: true,
              customer: { select: { name: true } },
              items: {
                include: {
                  product: { select: { id: true, name: true, unit: true, barcode: true } },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          })
        : [];

    const registers = registersRaw.map((reg) => {
      const byId = new Map<string, (typeof reg.sales)[number]>();
      reg.sales.forEach((s) => byId.set(s.id, s));
      unlinkedSales.forEach((s) => {
        if (s.createdAt >= reg.openingTime && (!reg.closingTime || s.createdAt <= reg.closingTime)) {
          if (!byId.has(s.id)) byId.set(s.id, s);
        }
      });

      const combinedSales = Array.from(byId.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      const payTotals = { dinheiro: 0, debito: 0, credito: 0, pix: 0, outros: 0 };
      let totalSales = 0;

      const sales = combinedSales.map((s) => {
        const sTot = Number(s.total || 0);
        totalSales += sTot;
        const parts: string[] = [];

        s.payments.forEach((p) => {
          const amt = Number(p.amount || 0);
          const m = String(p.paymentMethod || "").toUpperCase();
          if (m === "MONEY" || m === "CASH" || m.includes("DINHEIRO")) {
            payTotals.dinheiro += amt;
            parts.push(`Dinheiro R$ ${amt.toFixed(2)}`);
          } else if (m.includes("DEBIT")) {
            payTotals.debito += amt;
            parts.push(`Débito R$ ${amt.toFixed(2)}`);
          } else if (m.includes("CREDIT") && !m.includes("CREDIARIO")) {
            payTotals.credito += amt;
            parts.push(`Crédito R$ ${amt.toFixed(2)}`);
          } else if (m.includes("PIX")) {
            payTotals.pix += amt;
            parts.push(`PIX R$ ${amt.toFixed(2)}`);
          } else {
            payTotals.outros += amt;
            parts.push(`${m} R$ ${amt.toFixed(2)}`);
          }
        });

        return {
          id: s.id,
          createdAt: s.createdAt.toISOString(),
          customerName: s.customer?.name || "Consumidor Final",
          discount: Number(s.discount || 0),
          total: Number(sTot.toFixed(2)),
          paymentSummary: parts.join(" + ") || "N/I",
          items: s.items.map((it) => ({
            productId: it.productId,
            name: it.product?.name || "Produto",
            barcode: it.product?.barcode || "",
            unit: it.product?.unit || "UN",
            quantity: Number(it.quantity || 0),
            unitPrice: Number(it.unitPrice || 0),
            total: Number(it.total || 0),
          })),
        };
      });

      const totalWithdrawals = reg.movements
        .filter((m) => m.type === "WITHDRAWAL" || m.type === "SANGRIA")
        .reduce((acc, m) => acc + Number(m.amount || 0), 0);
      const totalSupplements = reg.movements
        .filter((m) => m.type === "SUPPLEMENT" || m.type === "SUPRIMENTO")
        .reduce((acc, m) => acc + Number(m.amount || 0), 0);

      const initialValue = Number(reg.initialValue || 0);
      const expectedTotal =
        reg.expectedValue !== null && reg.expectedValue !== undefined
          ? Number(reg.expectedValue)
          : initialValue + totalSales + totalSupplements - totalWithdrawals;
      const finalValue =
        reg.finalValue !== null && reg.finalValue !== undefined ? Number(reg.finalValue) : null;
      const diff = finalValue !== null ? Number((finalValue - expectedTotal).toFixed(2)) : 0;

      return {
        id: reg.id,
        operatorId: reg.operatorId,
        operatorName: reg.operator?.name || "Operador",
        openedAt: reg.openingTime.toISOString(),
        closedAt: reg.closingTime ? reg.closingTime.toISOString() : null,
        status: reg.status,
        initialValue,
        totalWithdrawals,
        totalSupplements,
        expectedTotal: Number(expectedTotal.toFixed(2)),
        finalValue,
        diff,
        totalSales: Number(totalSales.toFixed(2)),
        salesCount: sales.length,
        payments: {
          dinheiro: Number(payTotals.dinheiro.toFixed(2)),
          debito: Number(payTotals.debito.toFixed(2)),
          credito: Number(payTotals.credito.toFixed(2)),
          pix: Number(payTotals.pix.toFixed(2)),
          outros: Number(payTotals.outros.toFixed(2)),
        },
        sales,
      };
    });

    const totals = registers.reduce(
      (acc, r) => ({
        registersCount: acc.registersCount + 1,
        salesCount: acc.salesCount + r.salesCount,
        totalSales: Number((acc.totalSales + r.totalSales).toFixed(2)),
        dinheiro: Number((acc.dinheiro + r.payments.dinheiro).toFixed(2)),
        debito: Number((acc.debito + r.payments.debito).toFixed(2)),
        credito: Number((acc.credito + r.payments.credito).toFixed(2)),
        pix: Number((acc.pix + r.payments.pix).toFixed(2)),
        outros: Number((acc.outros + r.payments.outros).toFixed(2)),
      }),
      { registersCount: 0, salesCount: 0, totalSales: 0, dinheiro: 0, debito: 0, credito: 0, pix: 0, outros: 0 }
    );

    const operators = allCompanyRegisters
      .map((r) => r.operator)
      .filter((op): op is { id: string; name: string } => Boolean(op));

    return { success: true, registers, totals, operators };
  } catch (err: any) {
    console.error("Erro em getCashRegisterSalesReport:", err);
    return { success: false, error: err?.message || "Erro ao gerar relatório por caixa/operadora." };
  }
}

export async function getSoldProductsReport(input: {
  startDate: string;
  endDate: string;
  operatorId?: string;
  search?: string;
}) {
  try {
    const company = await resolveActiveCompany();
    if (!company) {
      return { success: false, error: "Empresa ativa não encontrada." };
    }

    const start = new Date(`${input.startDate}T00:00:00-03:00`);
    const end = new Date(`${input.endDate}T23:59:59.999-03:00`);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
      return { success: false, error: "Período inválido." };
    }

    const [sales, operatorsRaw] = await Promise.all([
      prisma.sale.findMany({
        where: {
          companyId: company.id,
          status: "COMPLETED",
          createdAt: { gte: start, lte: end },
          ...(input.operatorId && input.operatorId !== "ALL" ? { userId: input.operatorId } : {}),
        },
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  barcode: true,
                  unit: true,
                  cost: true,
                  category: { select: { name: true } },
                },
              },
            },
          },
        },
      }),
      prisma.user.findMany({
        where: { companyId: company.id, active: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const map = new Map<
      string,
      {
        productId: string;
        name: string;
        barcode: string;
        category: string;
        unit: string;
        quantity: number;
        totalRevenue: number;
        estimatedCost: number;
        salesIds: Set<string>;
      }
    >();

    for (const s of sales) {
      for (const it of s.items) {
        const pid = it.productId;
        const qty = Number(it.quantity || 0);
        const rev = Number(it.total || 0);
        const unitCost = Number(it.product?.cost || 0);
        const cur = map.get(pid) || {
          productId: pid,
          name: it.product?.name || "Produto",
          barcode: it.product?.barcode || "S/EAN",
          category: it.product?.category?.name || "Geral",
          unit: it.product?.unit || "UN",
          quantity: 0,
          totalRevenue: 0,
          estimatedCost: 0,
          salesIds: new Set<string>(),
        };
        cur.quantity += qty;
        cur.totalRevenue += rev;
        cur.estimatedCost += qty * unitCost;
        cur.salesIds.add(s.id);
        map.set(pid, cur);
      }
    }

    const q = (input.search || "").trim().toLowerCase();
    const products = Array.from(map.values())
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
      .map((p) => {
        const quantity = Number(p.quantity.toFixed(3));
        const totalRevenue = Number(p.totalRevenue.toFixed(2));
        const estimatedCost = Number(p.estimatedCost.toFixed(2));
        const grossProfit = Number((totalRevenue - estimatedCost).toFixed(2));
        const avgPrice = quantity > 0 ? Number((totalRevenue / quantity).toFixed(2)) : 0;
        return {
          productId: p.productId,
          name: p.name,
          barcode: p.barcode,
          category: p.category,
          unit: p.unit,
          quantity,
          avgPrice,
          totalRevenue,
          estimatedCost,
          grossProfit,
          salesCount: p.salesIds.size,
        };
      })
      .sort((a, b) => b.quantity - a.quantity);

    const totals = products.reduce(
      (acc, p) => ({
        distinctProducts: acc.distinctProducts + 1,
        totalQty: Number((acc.totalQty + p.quantity).toFixed(3)),
        totalRevenue: Number((acc.totalRevenue + p.totalRevenue).toFixed(2)),
        totalCost: Number((acc.totalCost + p.estimatedCost).toFixed(2)),
        totalProfit: Number((acc.totalProfit + p.grossProfit).toFixed(2)),
      }),
      { distinctProducts: 0, totalQty: 0, totalRevenue: 0, totalCost: 0, totalProfit: 0 }
    );

    return { success: true, products, totals, operators: operatorsRaw };
  } catch (err: any) {
    console.error("Erro em getSoldProductsReport:", err);
    return { success: false, error: err?.message || "Erro ao gerar relatório de produtos vendidos." };
  }
}
