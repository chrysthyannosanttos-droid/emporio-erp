"use server";

import { prisma } from "@emporio/database";
import { getSession } from "@/lib/session";
import { DEFAULT_PDV_PAYMENT_CONFIG, mergePdvPaymentConfig } from "@/lib/pdvPaymentConfig";

export interface ClosedRegisterSummary {
  id: string;
  operatorName: string;
  openedAt: string;
  closedAt: string;
  initialValue: number;
  totalSales: number;
  salesCount: number;
  isExample?: boolean;
  payments: {
    dinheiro: number;
    debito: number;
    credito: number;
    pix: number;
    outros: number;
  };
  sales: Array<{
    id: string;
    createdAt: string;
    total: number;
    paymentSummary: string;
    items: Array<{
      name: string;
      quantity: number;
      unit: string;
      unitPrice: number;
      total: number;
    }>;
  }>;
}

export async function getStoreRanking(month: number, year: number) {
  try {
    const session = await getSession();
    const companyId = session?.companyId;

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 1);

    // Get all sales for the month
    const sales = await prisma.sale.findMany({
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: {
          gte: startDate,
          lt: endDate,
        },
        status: "COMPLETED",
      },
      include: {
        company: true,
      },
    });

    const companyMap = new Map<string, { id: string; name: string; total: number }>();

    sales.forEach((sale) => {
      const cId = sale.companyId;
      const total = Number(sale.total);
      
      if (!companyMap.has(cId)) {
        companyMap.set(cId, {
          id: sale.company.id,
          name: sale.company.name,
          total: 0,
        });
      }
      
      const current = companyMap.get(cId)!;
      current.total += total;
    });

    const ranking = Array.from(companyMap.values()).sort((a, b) => b.total - a.total);

    return { ranking };
  } catch (err: any) {
    return { error: err.message, ranking: [] };
  }
}

export async function getCategoryMix(month: number, year: number) {
  try {
    const session = await getSession();
    const companyId = session?.companyId;

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 1);

    // We need to fetch SaleItems within the given period to compute the mix
    const saleItems = await prisma.saleItem.findMany({
      where: {
        sale: {
          ...(companyId ? { companyId } : {}),
          createdAt: {
            gte: startDate,
            lt: endDate,
          },
          status: "COMPLETED",
        },
      },
      include: {
        product: {
          include: {
            category: true,
          },
        },
      },
    });

    if (saleItems.length === 0) {
      return { mix: [] };
    }

    let totalSales = 0;
    const categoryMap = new Map<string, { name: string; total: number }>();

    saleItems.forEach((item) => {
      const itemTotal = Number(item.total);
      totalSales += itemTotal;

      const categoryName = item.product?.category?.name || "Sem Categoria";
      
      if (!categoryMap.has(categoryName)) {
        categoryMap.set(categoryName, { name: categoryName, total: 0 });
      }
      
      const current = categoryMap.get(categoryName)!;
      current.total += itemTotal;
    });

    const mix = Array.from(categoryMap.values())
      .map(cat => ({
        name: cat.name,
        total: cat.total,
        percentage: totalSales > 0 ? (cat.total / totalSales) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);

    return { mix, totalSales };
  } catch (err: any) {
    return { error: err.message, mix: [] };
  }
}

export async function getDashboardStats() {
  try {
    const session = await getSession();
    const companyId = session?.companyId;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const firstDayOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);

    // Sales this month
    const thisMonthSales = await prisma.sale.aggregate({
      _sum: { total: true },
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: { gte: firstDayOfMonth },
        status: "COMPLETED",
      },
    });

    // Sales last month for trend
    const lastMonthSales = await prisma.sale.aggregate({
      _sum: { total: true },
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: { gte: firstDayOfLastMonth, lt: firstDayOfMonth },
        status: "COMPLETED",
      },
    });

    const faturamentoMensal = Number(thisMonthSales._sum.total || 0);
    const faturamentoMensalAnterior = Number(lastMonthSales._sum.total || 0);
    const faturamentoTrend = faturamentoMensalAnterior > 0 
      ? ((faturamentoMensal - faturamentoMensalAnterior) / faturamentoMensalAnterior) * 100 
      : 0;

    // Sales Today vs Yesterday
    const salesToday = await prisma.sale.count({
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: { gte: today },
        status: "COMPLETED",
      },
    });
    const salesYesterday = await prisma.sale.count({
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: { gte: yesterday, lt: today },
        status: "COMPLETED",
      },
    });
    const salesTrend = salesYesterday > 0 
      ? ((salesToday - salesYesterday) / salesYesterday) * 100 
      : 0;

    // Customers this month
    const newCustomers = await prisma.customer.count({
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: { gte: firstDayOfMonth },
      },
    });
    const oldCustomers = await prisma.customer.count({
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: { gte: firstDayOfLastMonth, lt: firstDayOfMonth },
      },
    });
    const customersTrend = oldCustomers > 0 
      ? ((newCustomers - oldCustomers) / oldCustomers) * 100 
      : 0;

    // Low stock
    const lowStock = await prisma.product.count({
      where: {
        ...(companyId ? { companyId } : {}),
        stock: { lte: 5 },
      },
    });

    return {
      stats: {
        faturamento: faturamentoMensal,
        faturamentoTrend,
        vendasHoje: salesToday,
        vendasTrend: salesTrend,
        novosClientes: newCustomers,
        clientesTrend: customersTrend,
        estoqueBaixo: lowStock
      }
    };
  } catch (err: any) {
    return { 
      error: err.message,
      stats: {
        faturamento: 0,
        faturamentoTrend: 0,
        vendasHoje: 0,
        vendasTrend: 0,
        novosClientes: 0,
        clientesTrend: 0,
        estoqueBaixo: 0
      }
    };
  }
}

export async function getSalesChartData(days = 7) {
  try {
    const session = await getSession();
    const companyId = session?.companyId;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const startDate = new Date(today);
    startDate.setDate(startDate.getDate() - days + 1);

    const sales = await prisma.sale.findMany({
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: { gte: startDate },
        status: "COMPLETED"
      },
      select: { total: true, createdAt: true }
    });

    const dailyMap = new Map<string, number>();
    
    // Initialize map with 0s for all days
    for (let i = 0; i < days; i++) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      dailyMap.set(d.toISOString().split('T')[0], 0);
    }

    sales.forEach(sale => {
      const dateKey = sale.createdAt.toISOString().split('T')[0];
      if (dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, dailyMap.get(dateKey)! + Number(sale.total));
      }
    });

    const chartData = Array.from(dailyMap.values());
    const maxSale = Math.max(...chartData, 1);
    const normalizedData = chartData.map(val => (val / maxSale) * 100);

    return { chartData, normalizedData };
  } catch (err: any) {
    return { error: err.message, chartData: [], normalizedData: [] };
  }
}

export async function getDashboardAlerts() {
  try {
    const session = await getSession();
    const companyId = session?.companyId;

    const alerts: any[] = [];
    
    // Stock critical
    const criticalStockProducts = await prisma.product.findMany({
      where: {
        ...(companyId ? { companyId } : {}),
        stock: { lte: 2 },
      },
      take: 2,
      orderBy: { stock: 'asc' }
    });
    
    criticalStockProducts.forEach(p => {
      alerts.push({
        title: "Estoque crítico",
        desc: `${p.name} — Apenas ${p.stock} un.`,
        type: "warning"
      });
    });

    // Expirations
    const expiringSoon = await prisma.stockEntryItem.findMany({
      where: {
        ...(companyId ? { stockEntry: { companyId } } : {}),
        expirationDate: {
          lte: new Date(new Date().setDate(new Date().getDate() + 15)),
          gte: new Date()
        }
      },
      include: { product: true },
      take: 2
    });

    expiringSoon.forEach(item => {
      if (!item.expirationDate) return;
      const days = Math.ceil((item.expirationDate!.getTime() - new Date().getTime()) / (1000 * 3600 * 24));
      alerts.push({
        title: "Vencimento próximo",
        desc: `${item.product.name} — Vence em ${days} dias`,
        type: "danger"
      });
    });

    // New Customers Today
    const today = new Date();
    today.setHours(0,0,0,0);
    const newCustomersCount = await prisma.customer.count({
      where: {
        ...(companyId ? { companyId } : {}),
        createdAt: { gte: today },
      }
    });
    if (newCustomersCount > 0) {
      alerts.push({
        title: "Novos Clientes",
        desc: `${newCustomersCount} clientes cadastrados hoje`,
        type: "info"
      });
    }

    return { alerts };
  } catch (err: any) {
    return { error: err.message, alerts: [] };
  }
}

export async function getWelcomeData() {
  try {
    const session = await getSession();
    const companyId = session?.companyId;

    const criticalItems = await prisma.product.count({
      where: {
        ...(companyId ? { companyId } : {}),
        stock: { lte: 5 },
      }
    });

    const expiringItems = await prisma.stockEntryItem.count({
      where: { 
        ...(companyId ? { stockEntry: { companyId } } : {}),
        expirationDate: {
          lte: new Date(new Date().setDate(new Date().getDate() + 15)),
          gte: new Date()
        }
      }
    });

    return { criticalItems, expiringItems };
  } catch (err: any) {
    return { error: err.message, criticalItems: 0, expiringItems: 0 };
  }
}

export async function getDashboardOverview() {
  try {
    const session = await getSession();
    const companyId = session?.companyId;

    if (!companyId) {
      return {
        kpis: {
          faturamentoHoje: 0,
          faturamentoOntem: 0,
          faturamentoTrend: 0,
          sparklineFat: [0, 0, 0, 0, 0, 0, 0],
          margemBruta: 0,
          margemTrend: 0,
          sparklineMargem: [0, 0, 0, 0, 0, 0, 0],
          ticketMedio: 0,
          ticketTrend: 0,
          sparklineTicket: [0, 0, 0, 0, 0, 0, 0],
          itensVendidosHoje: 0,
          itensVendidosOntem: 0,
          itensTrend: 0,
          sparklineItens: [0, 0, 0, 0, 0, 0, 0],
          rupturasCount: 0,
          sparklineRupturas: [0, 0, 0, 0, 0, 0, 0],
        },
        soldItemsList: [],
        rupturesList: [],
        payments: {
          dinheiro: 0,
          debito: 0,
          credito: 0,
          pix: 0,
          outros: 0,
          total: 0,
        },
        recentMovements: [],
        storesPerformance: [],
        topProducts: {
          day: [],
          week: [],
          month: [],
        },
        salesResultMode: "DAY" as "DAY" | "CASH_SESSION",
        sessionLabel: "",
        closedRegisters: [] as ClosedRegisterSummary[],
      };
    }

    const now = new Date();
    // Horário oficial do Brasil (America/Sao_Paulo - UTC-3) para cálculo correto das métricas
    const spDateStr = now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const today = new Date(`${spDateStr}T00:00:00-03:00`);
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);

    // 7 dias atrás e início do mês (horário de Brasília)
    const sevenDaysAgo = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);
    const [spYear, spMonth] = spDateStr.split("-").map(Number);
    const monthStart = new Date(`${spYear}-${String(spMonth).padStart(2, "0")}-01T00:00:00-03:00`);
    let earliestDate = sevenDaysAgo < monthStart ? sevenDaysAgo : monthStart;

    // Verifica modo de apuração configurado para o cliente (Por Dia vs Por Caixa Aberto)
    const [pdvPaymentMod, recentRegisters] = await Promise.all([
      prisma.companyModule.findUnique({
        where: { companyId_moduleKey: { companyId, moduleKey: "PDV_PAYMENT_CONFIG" } },
      }),
      prisma.cashRegister.findMany({
        where: { companyId },
        orderBy: { openingTime: "desc" },
        take: 2,
      }),
    ]);

    let salesResultMode: "DAY" | "CASH_SESSION" = "DAY";
    try {
      const parsedCfg = pdvPaymentMod?.config ? mergePdvPaymentConfig(JSON.parse(pdvPaymentMod.config)) : DEFAULT_PDV_PAYMENT_CONFIG;
      salesResultMode = parsedCfg.salesResultMode || "DAY";
    } catch {}

    const currentReg = recentRegisters.find((r) => r.status === "OPEN") || recentRegisters[0] || null;
    const prevReg = currentReg ? recentRegisters.find((r) => r.id !== currentReg.id) || null : null;
    const useCashSession = salesResultMode === "CASH_SESSION" && Boolean(currentReg);

    if (useCashSession && prevReg && prevReg.openingTime < earliestDate) {
      earliestDate = prevReg.openingTime;
    } else if (useCashSession && currentReg && currentReg.openingTime < earliestDate) {
      earliestDate = currentReg.openingTime;
    }

    const fmtBrDateTime = (d: Date) =>
      d.toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    const sessionLabel =
      useCashSession && currentReg
        ? currentReg.status === "OPEN"
          ? `Caixa Aberto desde ${fmtBrDateTime(currentReg.openingTime)}`
          : `Último Caixa (${fmtBrDateTime(currentReg.openingTime)})`
        : "";

    // Apenas consultas simultâneas no banco ao invés de dezenas
    const [salesList, ruptures, stores, closedRegistersRaw] = await Promise.all([
      prisma.sale.findMany({
        where: {
          companyId,
          createdAt: { gte: earliestDate },
          status: "COMPLETED",
        },
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  cost: true,
                  price: true,
                  barcode: true,
                  sku: true,
                  unit: true,
                  category: { select: { name: true } },
                },
              },
            },
          },
          payments: true,
          customer: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.product.findMany({
        where: {
          companyId,
          stock: { lte: 0 },
        },
        include: {
          category: { select: { name: true } },
        },
        take: 20,
      }),
      prisma.store.findMany({
        where: { companyId },
        orderBy: { createdAt: "asc" },
      }),
      prisma.cashRegister.findMany({
        where: { companyId, status: "CLOSED" },
        include: {
          operator: { select: { name: true } },
          sales: {
            where: { status: "COMPLETED" },
            include: {
              payments: true,
              items: {
                include: {
                  product: { select: { name: true, unit: true } },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { closingTime: "desc" },
        take: 10,
      }),
    ]);

    // Separação em memória (0ms de latência) — por Caixa Aberto (turno) ou por Dia calendário
    const inRegister = (s: (typeof salesList)[number], reg: NonNullable<typeof currentReg>) =>
      s.cashRegisterId === reg.id ||
      (s.createdAt >= reg.openingTime && (!reg.closingTime || s.createdAt <= reg.closingTime));

    const salesToday =
      useCashSession && currentReg
        ? salesList.filter((s) => inRegister(s, currentReg))
        : salesList.filter((s) => s.createdAt >= today);
    const salesYesterday =
      useCashSession && currentReg
        ? prevReg
          ? salesList.filter((s) => inRegister(s, prevReg))
          : []
        : salesList.filter((s) => s.createdAt >= yesterday && s.createdAt < today);

    const faturamentoHoje = salesToday.reduce((acc, s) => acc + Number(s.total || 0), 0);
    const faturamentoOntem = salesYesterday.reduce((acc, s) => acc + Number(s.total || 0), 0);
    const faturamentoTrend = faturamentoOntem > 0
      ? ((faturamentoHoje - faturamentoOntem) / faturamentoOntem) * 100
      : 0;

    let totalCostHoje = 0;
    salesToday.forEach((s) => {
      s.items.forEach((it) => {
        const cost = Number(it.product?.cost || 0);
        totalCostHoje += cost * it.quantity;
      });
    });
    const margemBruta = faturamentoHoje > 0
      ? Math.max(0, ((faturamentoHoje - totalCostHoje) / faturamentoHoje) * 100)
      : 0;

    const countVendasHoje = salesToday.length;
    const countVendasOntem = salesYesterday.length;
    const ticketMedio = countVendasHoje > 0 ? faturamentoHoje / countVendasHoje : 0;
    const ticketOntem = countVendasOntem > 0 ? faturamentoOntem / countVendasOntem : 0;
    const ticketTrend = ticketOntem > 0 ? ((ticketMedio - ticketOntem) / ticketOntem) * 100 : 0;

    const itensVendidosHoje = Number(
      salesToday.reduce((acc, s) => acc + s.items.reduce((sum, it) => sum + it.quantity, 0), 0).toFixed(3)
    );
    const itensVendidosOntem = Number(
      salesYesterday.reduce((acc, s) => acc + s.items.reduce((sum, it) => sum + it.quantity, 0), 0).toFixed(3)
    );
    const itensTrend = itensVendidosOntem > 0 ? ((itensVendidosHoje - itensVendidosOntem) / itensVendidosOntem) * 100 : 0;

    // Sparkline 7 dias calculada direto em memória
    const sparklineFat: number[] = [];
    for (let i = 6; i >= 0; i--) {
      const dStart = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
      const dEnd = new Date(dStart.getTime() + 24 * 60 * 60 * 1000);

      const dayTotal = salesList
        .filter((s) => s.createdAt >= dStart && s.createdAt < dEnd)
        .reduce((sum, s) => sum + Number(s.total || 0), 0);
      sparklineFat.push(dayTotal);
    }

    // Rupturas
    const rupturasCount = ruptures.length;
    const rupturesList = ruptures.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category?.name || "Geral",
      code: p.barcode || p.sku || "S/N",
      stock: p.stock,
      minStock: 5,
      supplier: "Fornecedor",
      lastSale: "Sem vendas recentes",
      lossEst: `R$ ${Number(p.price).toFixed(2)}`,
    }));

    // Itens vendidos hoje (Modal)
    const soldItemsMap = new Map<string, {
      id: string;
      name: string;
      category: string;
      qty: number;
      unitPrice: number;
      total: number;
      code: string;
    }>();

    salesToday.forEach((s) => {
      s.items.forEach((it) => {
        const existing = soldItemsMap.get(it.productId);
        const itemTotal = Number(it.total || 0);
        if (existing) {
          existing.qty += it.quantity;
          existing.total += itemTotal;
        } else {
          soldItemsMap.set(it.productId, {
            id: it.productId,
            name: it.product?.name || "Produto",
            category: it.product?.category?.name || "Geral",
            qty: it.quantity,
            unitPrice: Number(it.unitPrice),
            total: itemTotal,
            code: it.product?.barcode || it.product?.sku || "S/N",
          });
        }
      });
    });
    const soldItemsList = Array.from(soldItemsMap.values()).sort((a, b) => b.qty - a.qty);

    // Formas de Pagamento Hoje
    const payments = {
      dinheiro: 0,
      debito: 0,
      credito: 0,
      pix: 0,
      outros: 0,
      total: 0,
    };

    salesToday.forEach((s) => {
      s.payments.forEach((p) => {
        const amt = Number(p.amount || 0);
        const method = (p.paymentMethod || "").toUpperCase();
        payments.total += amt;
        if (method.includes("DINHEIRO") || method === "CASH" || method === "MONEY") {
          payments.dinheiro += amt;
        } else if (method.includes("DEBITO") || method.includes("DEBIT")) {
          payments.debito += amt;
        } else if (method.includes("CREDITO") || method.includes("CREDIT") && !method.includes("CREDIARIO")) {
          payments.credito += amt;
        } else if (method.includes("PIX")) {
          payments.pix += amt;
        } else {
          payments.outros += amt;
        }
      });
    });

    // Movimentações Recentes
    const recentMovements = salesToday.slice(0, 5).map((s) => {
      const timeDiff = Math.max(1, Math.round((Date.now() - s.createdAt.getTime()) / 60000));
      const timeText = timeDiff < 60 ? `${timeDiff} min atrás` : `${Math.round(timeDiff / 60)}h atrás`;
      return {
        id: s.id,
        title: "Venda realizada",
        subtitle: `#${s.id.slice(0, 6)} - ${s.customer?.name || "Cliente Balcão"}`,
        value: Number(s.total),
        timeText,
        type: "sale",
      };
    });

    const formatMoneyBR = (value: number) =>
      `R$ ${Number((value || 0).toFixed(2)).toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

    const formatQtyBR = (qty: number) => {
      const cleanQty = Number((qty || 0).toFixed(3));
      const formatted = cleanQty.toLocaleString("pt-BR", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 3,
      });
      return `${formatted} un`;
    };

    // Performance das Lojas
    const storesList = stores.length > 0 ? stores : [{ name: "Loja Matriz - Empório & Conveniência" }];
    const storesPerformance = storesList.map((st: any, idx: number) => ({
      name: st.name || st.tradeName || `Loja ${idx + 1}`,
      val: formatMoneyBR(faturamentoHoje),
      pct: countVendasHoje > 0 ? "100%" : "0%",
      width: countVendasHoje > 0 ? "100%" : "0%",
    }));

    // Top Produtos (Dia, Semana, Mês em memória)
    function aggregateTop(salesSubset: typeof salesList) {
      const m = new Map<string, { rank: number; icon: string; name: string; val: number; qty: number }>();
      salesSubset.forEach((s) => {
        s.items.forEach((it) => {
          const p = it.product;
          if (!p) return;
          const cur = m.get(p.id) || { rank: 0, icon: "📦", name: p.name, val: 0, qty: 0 };
          cur.val += Number(it.total || 0);
          cur.qty += it.quantity;
          m.set(p.id, cur);
        });
      });
      return Array.from(m.values())
        .sort((a, b) => b.val - a.val)
        .slice(0, 5)
        .map((p, idx) => ({
          rank: idx + 1,
          icon: "📦",
          name: p.name,
          val: formatMoneyBR(p.val),
          pct: formatQtyBR(p.qty),
        }));
    }

    const topProducts = {
      day: soldItemsList.slice(0, 5).map((p, idx) => ({
        rank: idx + 1,
        icon: "📦",
        name: p.name,
        val: formatMoneyBR(p.total),
        pct: formatQtyBR(p.qty),
      })),
      week: aggregateTop(salesList.filter((s) => s.createdAt >= sevenDaysAgo)),
      month: aggregateTop(salesList.filter((s) => s.createdAt >= monthStart)),
    };

    const closedRegisters: ClosedRegisterSummary[] = closedRegistersRaw.map((reg) => {
      const regPayments = { dinheiro: 0, debito: 0, credito: 0, pix: 0, outros: 0 };
      let totalSales = 0;

      // Combina vendas já vinculadas por cashRegisterId com vendas sem cashRegisterId dentro do horário do turno
      const byId = new Map<string, (typeof salesList)[number] | (typeof reg.sales)[number]>();
      reg.sales.forEach((s) => byId.set(s.id, s));
      salesList.forEach((s) => {
        if (
          s.cashRegisterId === reg.id ||
          (!s.cashRegisterId &&
            s.createdAt >= reg.openingTime &&
            (!reg.closingTime || s.createdAt <= reg.closingTime))
        ) {
          if (!byId.has(s.id)) byId.set(s.id, s);
        }
      });
      const combinedSales = Array.from(byId.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      const mappedSales = combinedSales.map((s) => {
        const sTotal = Number(s.total || 0);
        totalSales += sTotal;
        const payParts: string[] = [];

        s.payments.forEach((p) => {
          const amt = Number(p.amount || 0);
          const m = String(p.paymentMethod || "").toUpperCase();
          if (m === "MONEY" || m === "CASH" || m.includes("DINHEIRO")) {
            regPayments.dinheiro += amt;
            payParts.push(`Dinheiro R$ ${amt.toFixed(2)}`);
          } else if (m.includes("DEBIT")) {
            regPayments.debito += amt;
            payParts.push(`Débito R$ ${amt.toFixed(2)}`);
          } else if (m.includes("CREDIT") && !m.includes("CREDIARIO")) {
            regPayments.credito += amt;
            payParts.push(`Crédito R$ ${amt.toFixed(2)}`);
          } else if (m.includes("PIX")) {
            regPayments.pix += amt;
            payParts.push(`PIX R$ ${amt.toFixed(2)}`);
          } else {
            regPayments.outros += amt;
            payParts.push(`${m} R$ ${amt.toFixed(2)}`);
          }
        });

        return {
          id: s.id,
          createdAt: s.createdAt.toISOString(),
          total: Number(sTotal.toFixed(2)),
          paymentSummary: payParts.join(" + ") || "N/I",
          items: s.items.map((it) => ({
            name: it.product?.name || "Produto",
            quantity: Number(it.quantity || 0),
            unit: it.product?.unit || "UN",
            unitPrice: Number(it.unitPrice || 0),
            total: Number(it.total || 0),
          })),
        };
      });

      return {
        id: reg.id,
        operatorName: reg.operator?.name || "Operador",
        openedAt: reg.openingTime.toISOString(),
        closedAt: (reg.closingTime || reg.openingTime).toISOString(),
        initialValue: Number(reg.initialValue || 0),
        totalSales: Number(totalSales.toFixed(2)),
        salesCount: mappedSales.length,
        payments: regPayments,
        sales: mappedSales,
      };
    });

    return {
      kpis: {
        faturamentoHoje,
        faturamentoOntem,
        faturamentoTrend,
        sparklineFat,
        margemBruta,
        margemTrend: 0,
        sparklineMargem: [margemBruta, margemBruta, margemBruta, margemBruta, margemBruta, margemBruta, margemBruta],
        ticketMedio,
        ticketTrend,
        sparklineTicket: [ticketMedio, ticketMedio, ticketMedio, ticketMedio, ticketMedio, ticketMedio, ticketMedio],
        itensVendidosHoje,
        itensVendidosOntem,
        itensTrend,
        sparklineItens: [0, 0, 0, 0, 0, 0, itensVendidosHoje],
        rupturasCount,
        sparklineRupturas: [0, 0, 0, 0, 0, 0, rupturasCount],
      },
      soldItemsList,
      rupturesList,
      payments,
      recentMovements,
      storesPerformance,
      topProducts,
      salesResultMode,
      sessionLabel,
      closedRegisters,
    };
  } catch (err: any) {
    console.error("Error in getDashboardOverview:", err);
    return {
      kpis: {
        faturamentoHoje: 0,
        faturamentoOntem: 0,
        faturamentoTrend: 0,
        sparklineFat: [0, 0, 0, 0, 0, 0, 0],
        margemBruta: 0,
        margemTrend: 0,
        sparklineMargem: [0, 0, 0, 0, 0, 0, 0],
        ticketMedio: 0,
        ticketTrend: 0,
        sparklineTicket: [0, 0, 0, 0, 0, 0, 0],
        itensVendidosHoje: 0,
        itensVendidosOntem: 0,
        itensTrend: 0,
        sparklineItens: [0, 0, 0, 0, 0, 0, 0],
        rupturasCount: 0,
        sparklineRupturas: [0, 0, 0, 0, 0, 0, 0],
      },
      soldItemsList: [],
      rupturesList: [],
      payments: {
        dinheiro: 0,
        debito: 0,
        credito: 0,
        pix: 0,
        outros: 0,
        total: 0,
      },
      recentMovements: [],
      storesPerformance: [],
      topProducts: {
        day: [],
        week: [],
        month: [],
      },
      salesResultMode: "DAY" as "DAY" | "CASH_SESSION",
      sessionLabel: "",
      closedRegisters: [] as ClosedRegisterSummary[],
    };
  }
}
