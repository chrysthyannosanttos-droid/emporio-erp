"use client";

import { useState, useMemo } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Landmark,
  Calendar,
  RotateCcw,
  Pencil,
  Check,
  X,
  TrendingUp,
  Clock,
} from "lucide-react";
import { toggleReconcileTransactionsAction } from "@/actions/finance";

interface RealTransaction {
  id: string;
  date: string;
  isoDate?: string;
  dueDateIso?: string;
  desc: string;
  cat: string;
  status: "PAID" | "PENDING" | "OVERDUE";
  rawStatus?: string;
  rawType?: "INFLOW" | "OUTFLOW" | "PAYABLE" | "RECEIVABLE";
  provider?: string;
  amount: number;
  method?: string;
  reconciled?: boolean;
  reconciledAt?: string;
  isSale?: boolean;
}

interface RealPayable {
  id: string;
  desc: string;
  supplier: string;
  due: string;
  dueDate: string;
  paymentDate?: string;
  paymentDateIso?: string;
  amount: number;
  status: "PENDING" | "PAID" | "OVERDUE";
  reconciled?: boolean;
  reconciledAt?: string;
  category: string;
  paymentMethod?: string;
  daysLeft: number;
}

function isoOffset(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function currentMonthIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function fmt(v: number) {
  return Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function RealReconciliationPanel({
  transactions,
  payables,
  onRefresh,
}: {
  transactions: RealTransaction[];
  payables: RealPayable[];
  onRefresh: () => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<"daily" | "monthly">("daily");

  // Filtros da Conciliação Diária / Dia Seguinte
  const [dateStart, setDateStart] = useState<string>(isoOffset(-1));
  const [dateEnd, setDateEnd] = useState<string>(isoOffset(-1));
  const [reconcileFilter, setReconcileFilter] = useState<"ALL" | "PENDING" | "RECONCILED">("ALL");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Ajuste de valor direto na conciliação
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [adjustValue, setAdjustValue] = useState<string>("");

  // Mês da Conferência Geral de Fim de Mês
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthIso());

  // Pagamentos reais efetuados (Contas a Pagar baixadas + Saídas diretas)
  const settledOutflows = useMemo(() => {
    return transactions
      .filter((t) => !t.isSale && t.amount < 0 && (t.rawType === "PAYABLE" || t.rawType === "OUTFLOW"))
      .map((t) => ({
        id: t.id,
        dateBr: t.date,
        isoDate: t.isoDate || "",
        desc: t.desc,
        provider: t.provider || "Fornecedor / Despesa",
        cat: t.cat,
        method: t.method || "Não informado",
        amount: Math.abs(t.amount),
        reconciled: Boolean(t.reconciled),
        reconciledAt: t.reconciledAt || "",
      }));
  }, [transactions]);

  const availableMethods = useMemo(() => {
    const set = new Set<string>();
    settledOutflows.forEach((t) => {
      if (t.method) set.add(t.method);
    });
    return Array.from(set);
  }, [settledOutflows]);

  const filteredDaily = useMemo(() => {
    return settledOutflows.filter((t) => {
      if (dateStart && t.isoDate && t.isoDate < dateStart) return false;
      if (dateEnd && t.isoDate && t.isoDate > dateEnd) return false;
      if (reconcileFilter === "PENDING" && t.reconciled) return false;
      if (reconcileFilter === "RECONCILED" && !t.reconciled) return false;
      if (methodFilter !== "ALL" && t.method !== methodFilter) return false;
      return true;
    });
  }, [settledOutflows, dateStart, dateEnd, reconcileFilter, methodFilter]);

  const dailyTotals = useMemo(() => {
    const total = filteredDaily.reduce((s, t) => s + t.amount, 0);
    const reconciled = filteredDaily.filter((t) => t.reconciled).reduce((s, t) => s + t.amount, 0);
    const pending = total - reconciled;
    return { total, reconciled, pending };
  }, [filteredDaily]);

  // Conferência Geral Mensal (100% real do mês selecionado)
  const monthlyStats = useMemo(() => {
    const monthInflows = transactions.filter(
      (t) => t.amount > 0 && (t.isoDate || "").startsWith(selectedMonth)
    );
    const monthOutflows = settledOutflows.filter((t) => t.isoDate.startsWith(selectedMonth));
    const monthOpenPayables = payables.filter(
      (p) => p.status !== "PAID" && (p.dueDate || "").startsWith(selectedMonth)
    );

    const totalInflow = monthInflows.reduce((s, t) => s + t.amount, 0);
    const reconciledOut = monthOutflows.filter((t) => t.reconciled);
    const unreconciledOut = monthOutflows.filter((t) => !t.reconciled);

    const totalReconciledOut = reconciledOut.reduce((s, t) => s + t.amount, 0);
    const totalUnreconciledOut = unreconciledOut.reduce((s, t) => s + t.amount, 0);
    const totalOpenPayables = monthOpenPayables.reduce((s, p) => s + p.amount, 0);

    return {
      totalInflow,
      inflowCount: monthInflows.length,
      totalReconciledOut,
      reconciledCount: reconciledOut.length,
      totalUnreconciledOut,
      unreconciledCount: unreconciledOut.length,
      unreconciledItems: unreconciledOut,
      totalOpenPayables,
      openPayablesCount: monthOpenPayables.length,
      openPayablesItems: monthOpenPayables,
      netBalance: totalInflow - (totalReconciledOut + totalUnreconciledOut),
    };
  }, [transactions, settledOutflows, payables, selectedMonth]);

  const handleBatchReconcile = async (reconciled: boolean) => {
    if (selectedIds.length === 0) return;
    setBusy(true);
    const res = await toggleReconcileTransactionsAction({ ids: selectedIds, reconciled });
    setBusy(false);
    if (!res.success) {
      alert(res.error || "Erro ao atualizar conciliação.");
      return;
    }
    setSelectedIds([]);
    await onRefresh();
  };

  const handleSingleReconcile = async (id: string, reconciled: boolean, adjustedAmount?: number) => {
    setBusy(true);
    const res = await toggleReconcileTransactionsAction({ ids: [id], reconciled, adjustedAmount });
    setBusy(false);
    if (!res.success) {
      alert(res.error || "Erro ao atualizar conciliação.");
      return;
    }
    setAdjustingId(null);
    setAdjustValue("");
    await onRefresh();
  };

  return (
    <div className="p-5 space-y-5 overflow-y-auto flex-1">
      {/* Sub-navegação entre Dia Seguinte e Conferência do Mês */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
            <Landmark size={18} className="text-blue-600" />
            Conciliação Bancária &amp; Conferência Geral (Dados Reais)
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Confira no dia seguinte se os pagamentos baixados foram realmente debitados no extrato e faça o fechamento do mês.
          </p>
        </div>
        <div className="inline-flex bg-gray-100 p-1 rounded-xl border border-gray-200">
          <button
            type="button"
            onClick={() => setSubTab("daily")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              subTab === "daily" ? "bg-white text-blue-700 shadow-xs" : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Conferência do Dia Seguinte
          </button>
          <button
            type="button"
            onClick={() => setSubTab("monthly")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              subTab === "monthly" ? "bg-white text-blue-700 shadow-xs" : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Conferência Geral do Mês
          </button>
        </div>
      </div>

      {subTab === "daily" ? (
        <div className="space-y-4">
          {/* Barra de filtros rápidos */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 border border-gray-200 rounded-2xl p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-black uppercase text-gray-500">Período do Pagamento:</span>
              <button
                type="button"
                onClick={() => {
                  const y = isoOffset(-1);
                  setDateStart(y);
                  setDateEnd(y);
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-bold border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
              >
                Ontem (Dia Seguinte)
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = isoOffset(0);
                  setDateStart(t);
                  setDateEnd(t);
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-bold border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => {
                  setDateStart(isoOffset(-7));
                  setDateEnd(isoOffset(0));
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-bold border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                Últimos 7 dias
              </button>
              <button
                type="button"
                onClick={() => {
                  const m = currentMonthIso();
                  setDateStart(`${m}-01`);
                  setDateEnd(`${m}-31`);
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-bold border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                Este Mês
              </button>
              <button
                type="button"
                onClick={() => {
                  setDateStart("");
                  setDateEnd("");
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-bold border border-gray-200 bg-white text-gray-500 hover:bg-gray-100 cursor-pointer"
              >
                Todos
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={dateStart}
                onChange={(e) => setDateStart(e.target.value)}
                className="bg-white border border-gray-200 rounded-lg px-2.5 py-1 text-xs font-mono font-bold"
              />
              <span className="text-xs text-gray-400">até</span>
              <input
                type="date"
                value={dateEnd}
                onChange={(e) => setDateEnd(e.target.value)}
                className="bg-white border border-gray-200 rounded-lg px-2.5 py-1 text-xs font-mono font-bold"
              />
              <select
                value={reconcileFilter}
                onChange={(e) => setReconcileFilter(e.target.value as any)}
                className="bg-white border border-gray-200 rounded-lg px-2.5 py-1 text-xs font-bold"
              >
                <option value="ALL">Todos Status</option>
                <option value="PENDING">Aguardando Conciliação</option>
                <option value="RECONCILED">Conciliados no Banco</option>
              </select>
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="bg-white border border-gray-200 rounded-lg px-2.5 py-1 text-xs font-bold"
              >
                <option value="ALL">Todas Formas</option>
                {availableMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Totais do período */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white border border-gray-200 rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase text-gray-400 block">Total Pago no Período</span>
              <span className="text-lg font-black font-mono text-gray-900">R$ {fmt(dailyTotals.total)}</span>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase text-emerald-700 block">Conferido no Banco ✅</span>
              <span className="text-lg font-black font-mono text-emerald-700">R$ {fmt(dailyTotals.reconciled)}</span>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase text-amber-800 block">Falta Conferir no Extrato ⚠️</span>
              <span className="text-lg font-black font-mono text-amber-700">R$ {fmt(dailyTotals.pending)}</span>
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-black text-blue-900">{selectedIds.length} pagamento(s) marcado(s)</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleBatchReconcile(true)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 size={13} /> Marcar Conciliados no Banco
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleBatchReconcile(false)}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={13} /> Desfazer Conciliação
                </button>
              </div>
            </div>
          )}

          {/* Tabela real */}
          <div className="bg-white border border-gray-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px] font-bold">
                <tr>
                  <th className="px-4 py-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={filteredDaily.length > 0 && filteredDaily.every((t) => selectedIds.includes(t.id))}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? filteredDaily.map((t) => t.id) : [])
                      }
                      className="rounded cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3">Data Pgto</th>
                  <th className="px-4 py-3">Descrição / Conta</th>
                  <th className="px-4 py-3">Fornecedor</th>
                  <th className="px-4 py-3">Forma / Conta</th>
                  <th className="px-4 py-3 text-right">Valor Pago</th>
                  <th className="px-4 py-3 text-center">Extrato Bancário</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredDaily.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-10 text-center text-gray-400 font-medium">
                      Nenhum pagamento baixado encontrado nesse período. Experimente clicar em &quot;Este Mês&quot; ou &quot;Todos&quot;.
                    </td>
                  </tr>
                ) : (
                  filteredDaily.map((item) => (
                    <tr key={item.id} className="hover:bg-blue-50/30">
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                            )
                          }
                          className="rounded cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-gray-700">{item.dateBr}</td>
                      <td className="px-4 py-3 font-bold text-gray-900">
                        {item.desc}
                        <span className="block text-[10px] font-normal text-gray-400">{item.cat}</span>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{item.provider}</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 font-bold text-[11px]">
                          {item.method}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-red-600">
                        {adjustingId === item.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="0.01"
                              value={adjustValue}
                              onChange={(e) => setAdjustValue(e.target.value)}
                              className="w-24 border border-blue-400 rounded px-2 py-1 text-right font-mono text-gray-900"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSingleReconcile(item.id, true, parseFloat(adjustValue))}
                              className="p-1 bg-emerald-600 text-white rounded cursor-pointer"
                              title="Salvar valor e conciliar"
                            >
                              <Check size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setAdjustingId(null)}
                              className="p-1 bg-gray-200 text-gray-700 rounded cursor-pointer"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          `R$ ${fmt(item.amount)}`
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {item.reconciled ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                            <CheckCircle2 size={12} /> Conciliado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[11px]">
                            <Clock size={12} /> Conferir no Banco
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {item.reconciled ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSingleReconcile(item.id, false)}
                            className="px-2.5 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw size={11} /> Desfazer
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSingleReconcile(item.id, true)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check size={12} /> Conciliar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustingId(item.id);
                                setAdjustValue(item.amount.toFixed(2));
                              }}
                              className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                              title="Ajustar valor do extrato e conciliar"
                            >
                              <Pencil size={12} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Seletor de Mês */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 border border-gray-200 rounded-2xl p-4">
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-blue-600" />
              <span className="text-xs font-black uppercase text-gray-700">Mês de Referência:</span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-white border border-gray-300 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-gray-900"
              />
            </div>
            <div className="text-xs font-bold text-gray-600">
              Resultado Líquido do Mês:{" "}
              <span className={`font-mono text-sm font-black ${monthlyStats.netBalance >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                {monthlyStats.netBalance >= 0 ? "+" : "-"} R$ {fmt(monthlyStats.netBalance)}
              </span>
            </div>
          </div>

          {/* 4 Blocos de Conferência Geral */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-gray-200 rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase text-gray-400 flex items-center gap-1">
                <TrendingUp size={12} className="text-emerald-600" /> Entradas do Mês ({monthlyStats.inflowCount})
              </span>
              <span className="text-lg font-black font-mono text-emerald-700 block mt-1">
                R$ {fmt(monthlyStats.totalInflow)}
              </span>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                Pagos &amp; Conciliados ({monthlyStats.reconciledCount})
              </span>
              <span className="text-lg font-black font-mono text-emerald-700 block mt-1">
                R$ {fmt(monthlyStats.totalReconciledOut)}
              </span>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase text-amber-800 block">
                Pagos SEM Conciliar ({monthlyStats.unreconciledCount})
              </span>
              <span className="text-lg font-black font-mono text-amber-700 block mt-1">
                R$ {fmt(monthlyStats.totalUnreconciledOut)}
              </span>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase text-red-800 block">
                Em Aberto / Vencidas ({monthlyStats.openPayablesCount})
              </span>
              <span className="text-lg font-black font-mono text-red-700 block mt-1">
                R$ {fmt(monthlyStats.totalOpenPayables)}
              </span>
            </div>
          </div>

          {/* Pendências encontradas no fechamento do mês */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-amber-200 rounded-2xl p-4 space-y-3">
              <h4 className="text-xs font-black uppercase text-amber-900 flex items-center gap-1.5">
                <AlertTriangle size={14} className="text-amber-600" />
                Pagamentos do Mês Ainda Não Conciliados no Banco ({monthlyStats.unreconciledCount})
              </h4>
              {monthlyStats.unreconciledItems.length === 0 ? (
                <p className="text-xs text-emerald-700 font-semibold py-4 text-center bg-emerald-50 rounded-xl">
                  Tudo 100% conciliado neste mês!
                </p>
              ) : (
                <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
                  {monthlyStats.unreconciledItems.map((it) => (
                    <div key={it.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-gray-900">{it.desc}</p>
                        <p className="text-[10px] text-gray-500">
                          {it.dateBr} • {it.method}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-gray-900">R$ {fmt(it.amount)}</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSingleReconcile(it.id, true)}
                          className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                        >
                          Conciliar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-red-200 rounded-2xl p-4 space-y-3">
              <h4 className="text-xs font-black uppercase text-red-900 flex items-center gap-1.5">
                <Clock size={14} className="text-red-600" />
                Contas com Vencimento no Mês Ainda em Aberto ({monthlyStats.openPayablesCount})
              </h4>
              {monthlyStats.openPayablesItems.length === 0 ? (
                <p className="text-xs text-emerald-700 font-semibold py-4 text-center bg-emerald-50 rounded-xl">
                  Nenhuma conta em aberto vencendo neste mês!
                </p>
              ) : (
                <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
                  {monthlyStats.openPayablesItems.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-gray-900">{p.desc}</p>
                        <p className="text-[10px] text-gray-500">
                          Vencimento: {p.due} • {p.supplier}
                        </p>
                      </div>
                      <span className="font-mono font-black text-red-600">R$ {fmt(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
