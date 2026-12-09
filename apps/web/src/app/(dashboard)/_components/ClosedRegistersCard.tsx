"use client";

import { useState } from "react";
import { Archive, ArrowLeft, ChevronRight, Layers, Receipt, User, X } from "lucide-react";
import type { ClosedRegisterSummary } from "@/actions/dashboard";

const EXAMPLE_CLOSED_REGISTERS: ClosedRegisterSummary[] = [
  {
    id: "ex-cx-1",
    operatorName: "Ana Paula (Turno Noite)",
    openedAt: new Date(Date.now() - 32 * 3600 * 1000).toISOString(),
    closedAt: new Date(Date.now() - 22 * 3600 * 1000).toISOString(),
    initialValue: 200,
    totalSales: 1480.5,
    salesCount: 2,
    isExample: true,
    payments: { dinheiro: 420.5, debito: 380, credito: 410, pix: 270, outros: 0 },
    sales: [
      {
        id: "ex-v1",
        createdAt: new Date(Date.now() - 28 * 3600 * 1000).toISOString(),
        total: 100.0,
        paymentSummary: "Dinheiro R$ 30,00 + PIX R$ 50,00 + Crédito R$ 20,00",
        items: [
          { name: "Cerveja Heineken Long Neck 330ml", quantity: 6, unit: "UN", unitPrice: 8.5, total: 51.0 },
          { name: "Água Mineral C/ Gás 500ml", quantity: 4, unit: "UN", unitPrice: 4.0, total: 16.0 },
          { name: "Gelo Cubo 5kg", quantity: 3, unit: "UN", unitPrice: 11.0, total: 33.0 },
        ],
      },
      {
        id: "ex-v2",
        createdAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        total: 1380.5,
        paymentSummary: "Dinheiro R$ 390,50 + Débito R$ 380,00 + Crédito R$ 390,00 + PIX R$ 220,00",
        items: [
          { name: "Combo Whisky + Energético", quantity: 5, unit: "UN", unitPrice: 185.0, total: 925.0 },
          { name: "Cerveja Spaten Latão 473ml", quantity: 65, unit: "UN", unitPrice: 7.0, total: 455.5 },
        ],
      },
    ],
  },
  {
    id: "ex-cx-2",
    operatorName: "Carlos Eduardo (Turno Noite)",
    openedAt: new Date(Date.now() - 56 * 3600 * 1000).toISOString(),
    closedAt: new Date(Date.now() - 46 * 3600 * 1000).toISOString(),
    initialValue: 200,
    totalSales: 978.0,
    salesCount: 1,
    isExample: true,
    payments: { dinheiro: 310, debito: 220, credito: 198, pix: 250, outros: 0 },
    sales: [
      {
        id: "ex-v3",
        createdAt: new Date(Date.now() - 50 * 3600 * 1000).toISOString(),
        total: 978.0,
        paymentSummary: "Dinheiro R$ 310,00 + Débito R$ 220,00 + Crédito R$ 198,00 + PIX R$ 250,00",
        items: [
          { name: "Fardo Cerveja Skol 350ml", quantity: 12, unit: "UN", unitPrice: 44.0, total: 528.0 },
          { name: "Refrigerante Coca-Cola 2L", quantity: 30, unit: "UN", unitPrice: 15.0, total: 450.0 },
        ],
      },
    ],
  },
  {
    id: "ex-cx-3",
    operatorName: "Fernanda Lima (Turno Noite)",
    openedAt: new Date(Date.now() - 80 * 3600 * 1000).toISOString(),
    closedAt: new Date(Date.now() - 70 * 3600 * 1000).toISOString(),
    initialValue: 150,
    totalSales: 645.0,
    salesCount: 1,
    isExample: true,
    payments: { dinheiro: 245, debito: 150, credito: 100, pix: 150, outros: 0 },
    sales: [
      {
        id: "ex-v4",
        createdAt: new Date(Date.now() - 74 * 3600 * 1000).toISOString(),
        total: 645.0,
        paymentSummary: "Dinheiro R$ 245,00 + Débito R$ 150,00 + Crédito R$ 100,00 + PIX R$ 150,00",
        items: [
          { name: "Água Mineral 500ml", quantity: 40, unit: "UN", unitPrice: 4.0, total: 160.0 },
          { name: "Energético Red Bull 250ml", quantity: 48, unit: "UN", unitPrice: 10.1, total: 485.0 },
        ],
      },
    ],
  },
];

const fmtBRL = (v: number) =>
  `R$ ${Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export function ClosedRegistersCard({ registers }: { registers: ClosedRegisterSummary[] }) {
  const isPreviewExample = registers.length === 0;
  const list = isPreviewExample ? EXAMPLE_CLOSED_REGISTERS : registers;
  const maxVal = Math.max(...list.map((r) => r.totalSales), 1);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRegister, setSelectedRegister] = useState<ClosedRegisterSummary | null>(null);
  const [selectedSale, setSelectedSale] = useState<ClosedRegisterSummary["sales"][number] | null>(null);
  const [level2Tab, setLevel2Tab] = useState<"sales" | "products">("sales");

  const openLevel1 = () => {
    setSelectedRegister(null);
    setSelectedSale(null);
    setIsModalOpen(true);
  };

  const openLevel2 = (reg: ClosedRegisterSummary) => {
    setSelectedRegister(reg);
    setSelectedSale(null);
    setIsModalOpen(true);
  };

  const level = selectedSale ? 3 : selectedRegister ? 2 : 1;

  return (
    <>
      <div className="bg-white border border-gray-200 rounded-2xl p-5 flex flex-col justify-between shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Archive size={16} className="text-blue-600" />
            <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">CAIXAS FECHADOS</h3>
          </div>
          <button
            type="button"
            onClick={openLevel1}
            className="text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            Ver todos
          </button>
        </div>

        <div className="space-y-3 flex-1 flex flex-col justify-center">
          {list.slice(0, 4).map((reg) => {
            const pct = Math.round((reg.totalSales / maxVal) * 100);
            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => openLevel2(reg)}
                className="w-full text-left space-y-1 hover:bg-blue-50/50 p-1.5 -mx-1.5 rounded-xl transition-colors cursor-pointer group"
              >
                <div className="flex justify-between items-center text-xs gap-2">
                  <span className="font-semibold text-gray-700 truncate group-hover:text-blue-700">
                    {fmtDay(reg.closedAt)} · {reg.operatorName}
                  </span>
                  <span className="font-mono font-bold text-gray-900 shrink-0 flex items-center gap-1">
                    {fmtBRL(reg.totalSales)}
                    <ChevronRight size={13} className="text-gray-400 group-hover:text-blue-600" />
                  </span>
                </div>
                <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-600 rounded-full transition-all" style={{ width: `${Math.max(4, pct)}%` }} />
                </div>
              </button>
            );
          })}
        </div>

        {isPreviewExample && (
          <div className="mt-2 pt-2 border-t border-gray-100 text-[10px] font-bold text-amber-700">
            Exemplo local (3 níveis): clique em qualquer caixa para navegar.
          </div>
        )}
      </div>

      {/* Modal 3 Níveis */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gray-200 max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header + Breadcrumb */}
            <div className="px-5 py-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-blue-600">
                  <Layers size={12} />
                  <span>Nível {level} de 3</span>
                  {selectedRegister && (
                    <>
                      <span>›</span>
                      <span className="truncate">{selectedRegister.operatorName}</span>
                    </>
                  )}
                  {selectedSale && (
                    <>
                      <span>›</span>
                      <span>Venda #{selectedSale.id.slice(0, 8).toUpperCase()}</span>
                    </>
                  )}
                </div>
                <h3 className="text-base font-black text-gray-900 mt-0.5 truncate">
                  {level === 1 && "Caixas Fechados — Dias Anteriores"}
                  {level === 2 && selectedRegister && `Caixa de ${selectedRegister.operatorName} (${fmtDay(selectedRegister.closedAt)})`}
                  {level === 3 && selectedSale && `Itens da Venda #${selectedSale.id.slice(0, 8).toUpperCase()}`}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {level === 2 && (
                  <button
                    type="button"
                    onClick={() => setSelectedRegister(null)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-xs font-bold text-gray-700 flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft size={13} /> Voltar (Caixas)
                  </button>
                )}
                {level === 3 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSale(null)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-xs font-bold text-gray-700 flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft size={13} /> Voltar (Vendas)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 rounded-full hover:bg-gray-200 text-gray-500 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {/* NÍVEL 1: Lista de Caixas Fechados */}
              {level === 1 && (
                <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                  {list.map((reg) => (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => setSelectedRegister(reg)}
                      className="w-full text-left px-4 py-3 hover:bg-blue-50/60 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                          <User size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-gray-900 truncate">{reg.operatorName}</div>
                          <div className="text-xs text-gray-500">
                            {fmtDateTime(reg.openedAt)} → {fmtDateTime(reg.closedAt)} · {reg.salesCount} venda(s)
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-black text-sm text-gray-900">{fmtBRL(reg.totalSales)}</span>
                        <ChevronRight size={16} className="text-blue-600" />
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* NÍVEL 2: Resumo por Pagamento + Vendas do Caixa */}
              {level === 2 && selectedRegister && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold text-blue-700 uppercase block">Total Caixa</span>
                      <span className="font-mono font-black text-sm text-blue-950">{fmtBRL(selectedRegister.totalSales)}</span>
                    </div>
                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold text-gray-500 uppercase block">Dinheiro</span>
                      <span className="font-mono font-bold text-sm text-gray-900">{fmtBRL(selectedRegister.payments.dinheiro)}</span>
                    </div>
                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold text-gray-500 uppercase block">Débito</span>
                      <span className="font-mono font-bold text-sm text-gray-900">{fmtBRL(selectedRegister.payments.debito)}</span>
                    </div>
                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold text-gray-500 uppercase block">Crédito</span>
                      <span className="font-mono font-bold text-sm text-gray-900">{fmtBRL(selectedRegister.payments.credito)}</span>
                    </div>
                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold text-gray-500 uppercase block">PIX</span>
                      <span className="font-mono font-bold text-sm text-gray-900">{fmtBRL(selectedRegister.payments.pix)}</span>
                    </div>
                  </div>

                  <div className="border border-gray-200 rounded-xl overflow-hidden">
                    <div className="bg-gray-50 px-4 py-2 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLevel2Tab("sales")}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition-colors ${
                            level2Tab === "sales"
                              ? "bg-blue-600 text-white shadow-xs"
                              : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-100"
                          }`}
                        >
                          Vendas do Caixa ({selectedRegister.sales.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setLevel2Tab("products")}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition-colors ${
                            level2Tab === "products"
                              ? "bg-emerald-600 text-white shadow-xs"
                              : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-100"
                          }`}
                        >
                          Resumo de Vendas (Produtos / Qtd)
                        </button>
                      </div>
                      {level2Tab === "sales" && (
                        <span className="text-[11px] font-semibold text-blue-600">
                          Clique em uma venda para ver os itens (Nível 3)
                        </span>
                      )}
                    </div>

                    {level2Tab === "products" ? (() => {
                      const prodMap = new Map<string, { name: string; unit: string; qty: number; total: number }>();
                      for (const sale of selectedRegister.sales) {
                        for (const it of sale.items) {
                          const key = `${it.name}|${it.unit}`;
                          const cur = prodMap.get(key) || { name: it.name, unit: it.unit, qty: 0, total: 0 };
                          cur.qty += Number(it.quantity || 0);
                          cur.total += Number(it.total || 0);
                          prodMap.set(key, cur);
                        }
                      }
                      const prodSummary = Array.from(prodMap.values()).sort((a, b) => b.qty - a.qty);
                      const sumQty = prodSummary.reduce((a, b) => a + b.qty, 0);
                      const sumTot = prodSummary.reduce((a, b) => a + b.total, 0);
                      return prodSummary.length === 0 ? (
                        <div className="p-6 text-center text-xs text-gray-400">Nenhum produto vendido neste caixa.</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-gray-50 border-b border-gray-200 text-[10px] font-black text-gray-500 uppercase">
                              <tr>
                                <th className="py-2.5 px-4">Produto</th>
                                <th className="py-2.5 px-4 text-right">Qtd Vendida</th>
                                <th className="py-2.5 px-4 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {prodSummary.map((p, i) => (
                                <tr key={i} className="hover:bg-gray-50">
                                  <td className="py-2 px-4 font-semibold text-gray-900">{p.name}</td>
                                  <td className="py-2 px-4 text-right font-mono font-bold text-blue-700">
                                    {Number(p.qty.toFixed(3))} {p.unit}
                                  </td>
                                  <td className="py-2 px-4 text-right font-mono font-bold text-gray-900">
                                    {fmtBRL(p.total)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="bg-emerald-50 border-t border-emerald-200 font-black text-emerald-950">
                              <tr>
                                <td className="py-2.5 px-4">TOTAL ({prodSummary.length} itens distintos)</td>
                                <td className="py-2.5 px-4 text-right font-mono">{Number(sumQty.toFixed(3))} un</td>
                                <td className="py-2.5 px-4 text-right font-mono">{fmtBRL(sumTot)}</td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      );
                    })() : selectedRegister.sales.length === 0 ? (
                      <div className="p-6 text-center text-xs text-gray-400">Nenhuma venda vinculada a este caixa.</div>
                    ) : (
                      <div className="divide-y divide-gray-100">
                        {selectedRegister.sales.map((sale) => (
                          <button
                            key={sale.id}
                            type="button"
                            onClick={() => setSelectedSale(sale)}
                            className="w-full text-left px-4 py-3 hover:bg-blue-50/60 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                <Receipt size={15} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-gray-900">
                                  #{sale.id.slice(0, 8).toUpperCase()} · {fmtDateTime(sale.createdAt)}
                                </div>
                                <div className="text-[11px] text-gray-500 truncate">{sale.paymentSummary}</div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-black text-xs text-gray-900">{fmtBRL(sale.total)}</span>
                              <ChevronRight size={15} className="text-blue-600" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* NÍVEL 3: Itens da Venda */}
              {level === 3 && selectedSale && (
                <div className="space-y-3">
                  <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-blue-900">Pagamentos: {selectedSale.paymentSummary}</span>
                    <span className="font-mono font-black text-blue-950">Total: {fmtBRL(selectedSale.total)}</span>
                  </div>
                  <div className="border border-gray-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 border-b border-gray-200 text-[10px] font-black text-gray-500 uppercase">
                        <tr>
                          <th className="py-2.5 px-4">Produto</th>
                          <th className="py-2.5 px-4 text-right">Qtd</th>
                          <th className="py-2.5 px-4 text-right">Vl. Unit.</th>
                          <th className="py-2.5 px-4 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {selectedSale.items.map((it, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 px-4 font-semibold text-gray-900">{it.name}</td>
                            <td className="py-2.5 px-4 text-right font-mono">{it.quantity} {it.unit}</td>
                            <td className="py-2.5 px-4 text-right font-mono">{fmtBRL(it.unitPrice)}</td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold text-gray-900">{fmtBRL(it.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
