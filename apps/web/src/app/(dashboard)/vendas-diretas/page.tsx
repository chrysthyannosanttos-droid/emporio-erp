"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Receipt,
  Search,
  Plus,
  Trash2,
  User,
  Package,
  Calendar,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Printer,
  Loader2,
  FileText,
  Banknote,
  Pencil,
} from "lucide-react";
import { getProducts } from "@/actions/product";
import { getCustomers } from "@/actions/customer";
import {
  createDirectSaleWithInvoiceAction,
  listRecentDirectSalesAction,
} from "@/actions/directSale";
import { getSaleByIdAdmin, SaleAdminRecord } from "@/actions/salesAdmin";
import { getCompanyPaymentConfigAction } from "@/actions/company";
import { DEFAULT_PDV_PAYMENT_CONFIG, PdvPaymentConfig } from "@/lib/pdvPaymentConfig";
import { SaleEditModal, SaleDeleteCancelModal } from "@/components/SaleAdminModals";

type PaymentMethod =
  | "BOLETO"
  | "PIX"
  | "DINHEIRO"
  | "CREDIT_CARD"
  | "DEBIT_CARD"
  | "TRANSFERENCIA";

function defaultFirstDueDate() {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().split("T")[0];
}

export default function VendasDiretasPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [recentSales, setRecentSales] = useState<any[]>([]);

  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [cart, setCart] = useState<
    Array<{ productId: string; name: string; unit: string; quantity: number; unitPrice: number }>
  >([]);
  const [discount, setDiscount] = useState("0");

  // Pagamento / Boleto
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("BOLETO");
  const [paymentCfg, setPaymentCfg] = useState<PdvPaymentConfig>(DEFAULT_PDV_PAYMENT_CONFIG);

  useEffect(() => {
    void getCompanyPaymentConfigAction().then((res) => {
      if (res.success) setPaymentCfg(res.config);
    });
  }, []);
  const [installments, setInstallments] = useState(1);
  const [firstDueDate, setFirstDueDate] = useState(defaultFirstDueDate);
  const [intervalDays, setIntervalDays] = useState(30);

  // Nota Fiscal SEFAZ
  const [emitirNota, setEmitirNota] = useState(true);
  const [docModel, setDocModel] = useState<"55" | "65">("55");

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const directReqIdRef = useRef<string>(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `DIR-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const [error, setError] = useState("");
  const [resultBox, setResultBox] = useState<any | null>(null);
  const [editingSaleModal, setEditingSaleModal] = useState<SaleAdminRecord | null>(null);
  const [deletingSaleModal, setDeletingSaleModal] = useState<SaleAdminRecord | null>(null);
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);

  const openSaleAction = async (saleId: string, action: "edit" | "delete") => {
    setLoadingActionId(saleId);
    const res = await getSaleByIdAdmin(saleId);
    setLoadingActionId(null);
    if (!res.success || !res.sale) {
      setError(res.error || "Não foi possível carregar os detalhes da venda.");
      return;
    }
    if (action === "edit") setEditingSaleModal(res.sale);
    else setDeletingSaleModal(res.sale);
  };

  const loadAll = async () => {
    const [p, c, s] = await Promise.all([
      getProducts(),
      getCustomers(),
      listRecentDirectSalesAction(),
    ]);
    setProducts((p.products || []).map((x: any) => ({ ...x, price: Number(x.price) })));
    setCustomers(c.customers || []);
    setRecentSales(s.sales || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter(
        (c) =>
          c.name?.toLowerCase().includes(q) ||
          c.document?.replace(/\D/g, "").includes(q.replace(/\D/g, ""))
      )
      .slice(0, 8);
  }, [customers, customerSearch]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name?.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.includes(q))
      )
      .slice(0, 10);
  }, [products, productSearch]);

  const addProduct = (p: any) => {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.productId === p.id);
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          unit: p.unit || "UN",
          quantity: 1,
          unitPrice: Number(p.price || 0),
        },
      ];
    });
    setProductSearch("");
  };

  const subtotal = cart.reduce((acc, i) => acc + Number((i.quantity * i.unitPrice).toFixed(2)), 0);
  const discountNum = Math.max(0, Number(discount || 0));
  const total = Math.max(0, Number((subtotal - discountNum).toFixed(2)));

  const boletoPreview = useMemo(() => {
    if (paymentMethod !== "BOLETO" || total <= 0) return [];
    const base = firstDueDate ? new Date(`${firstDueDate}T12:00:00`) : new Date();
    const parcelVal = Number((total / installments).toFixed(2));
    return Array.from({ length: installments }, (_, idx) => {
      const due = new Date(base);
      due.setDate(due.getDate() + idx * intervalDays);
      const val =
        idx === installments - 1
          ? Number((total - parcelVal * (installments - 1)).toFixed(2))
          : parcelVal;
      return {
        num: idx + 1,
        due: due.toLocaleDateString("pt-BR"),
        val,
      };
    });
  }, [paymentMethod, total, installments, firstDueDate, intervalDays]);

  const handleFinish = async () => {
    if (submittingRef.current) return;
    setError("");
    setResultBox(null);

    if (cart.length === 0) {
      setError("Adicione pelo menos um produto à venda.");
      return;
    }
    if (paymentMethod === "BOLETO" && !selectedCustomer) {
      setError("Selecione um cliente para gerar Boleto Bancário.");
      return;
    }
    if (emitirNota && docModel === "55" && !selectedCustomer?.document) {
      setError("Para emitir NF-e (Modelo 55), o cliente selecionado precisa ter CPF ou CNPJ.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await createDirectSaleWithInvoiceAction({
        customerId: selectedCustomer?.id || null,
        items: cart.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          unitPrice: c.unitPrice,
        })),
        discount: discountNum,
        paymentMethod,
        installments,
        firstDueDate,
        intervalDays,
        emitirNota,
        docModel,
        clientRequestId: directReqIdRef.current,
      });

      if (!res.ok) {
        setError(res.error || "Erro ao finalizar venda direta.");
        return;
      }

      directReqIdRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `DIR-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setResultBox(res);
      setCart([]);
      setDiscount("0");
      const refreshed = await listRecentDirectSalesAction();
      setRecentSales(refreshed.sales || []);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-16 text-slate-800">
      {/* Header */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center gap-3">
            <Receipt className="text-blue-600" size={28} />
            Venda Direta &amp; Faturamento (Boleto + Nota Fiscal)
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Tire vendas fora do PDV com pagamento em Boleto (parcelado no Financeiro), PIX ou Cartão, emitindo NF-e (55) ou NFC-e (65) direto na SEFAZ-AL.
          </p>
        </div>
        <Link
          href="/fiscal"
          className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold border border-gray-300 flex items-center gap-2 self-start md:self-auto"
        >
          <FileText size={15} /> Abrir Central Fiscal / Notas
        </Link>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-bold flex items-center gap-2">
          <AlertCircle size={18} /> {error}
        </div>
      )}

      {resultBox && (
        <div
          className={`p-5 rounded-2xl border-2 space-y-2 ${
            resultBox.sefazAuthorized || !emitirNota
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : "bg-amber-50 border-amber-300 text-amber-900"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-black text-sm">
              <CheckCircle2 size={20} className="text-emerald-600" />
              Venda #{resultBox.saleId?.slice(0, 8).toUpperCase()} gravada! Total: R$ {Number(resultBox.total).toFixed(2)}
              {resultBox.boletosCount > 0 && ` • ${resultBox.boletosCount} boleto(s) lançado(s) no Financeiro`}
            </div>
            {resultBox.invoice?.accessKey && (
              <div className="flex items-center gap-2">
                <a
                  href={`/invoices/danfe/${resultBox.invoice.accessKey}`}
                  target="_blank"
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer size={14} /> Imprimir DANFE
                </a>
                <Link
                  href="/fiscal"
                  className="px-3.5 py-2 rounded-xl bg-white border border-gray-300 text-gray-800 text-xs font-bold"
                >
                  Ver no Fiscal
                </Link>
              </div>
            )}
          </div>
          {emitirNota && (
            <p className="text-xs font-bold">
              {resultBox.sefazAuthorized
                ? `SEFAZ-AL: Nota #${resultBox.invoice?.number} (${resultBox.invoice?.type}) AUTORIZADA com sucesso!${resultBox.nProt ? ` • Protocolo: ${resultBox.nProt}` : ""}`
                : `SEFAZ-AL retornou rejeição na nota #${resultBox.invoice?.number}: ${resultBox.sefazError} (Ela foi salva na fila de /fiscal para retransmissão).`}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Coluna Esquerda: Cliente + Produtos */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Cliente */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-3">
            <h2 className="text-xs font-black text-blue-700 uppercase tracking-wider flex items-center gap-2">
              <User size={15} /> 1. Cliente / Destinatário
            </h2>
            {selectedCustomer ? (
              <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-xl p-3">
                <div>
                  <div className="text-sm font-black text-gray-900">{selectedCustomer.name}</div>
                  <div className="text-xs text-gray-600 font-mono">
                    {selectedCustomer.document || "Sem CPF/CNPJ cadastrado"} {selectedCustomer.phone ? `• ${selectedCustomer.phone}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCustomer(null)}
                  className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                >
                  Trocar Cliente
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Digite nome ou CPF/CNPJ do cliente..."
                  className="w-full bg-gray-50 border border-gray-300 rounded-xl py-2.5 pl-9 pr-4 text-sm outline-none focus:border-blue-600"
                />
                {filteredCustomers.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl max-h-52 overflow-y-auto">
                    {filteredCustomers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedCustomer(c);
                          setCustomerSearch("");
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-blue-50 border-b border-gray-100 last:border-0 cursor-pointer"
                      >
                        <div className="text-xs font-bold text-gray-900">{c.name}</div>
                        <div className="text-[11px] text-gray-500 font-mono">{c.document || "Sem documento"}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Produtos */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-black text-blue-700 uppercase tracking-wider flex items-center gap-2">
              <Package size={15} /> 2. Produtos da Venda
            </h2>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Buscar produto por nome ou código de barras..."
                className="w-full bg-gray-50 border border-gray-300 rounded-xl py-2.5 pl-9 pr-4 text-sm outline-none focus:border-blue-600"
              />
              {filteredProducts.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl max-h-60 overflow-y-auto">
                  {filteredProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProduct(p)}
                      className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-blue-50 border-b border-gray-100 last:border-0 cursor-pointer text-left"
                    >
                      <div>
                        <div className="text-xs font-bold text-gray-900">{p.name}</div>
                        <div className="text-[11px] text-gray-500">Estoque: {p.stock} {p.unit}</div>
                      </div>
                      <span className="text-xs font-black font-mono text-blue-700">
                        R$ {Number(p.price).toFixed(2)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="text-center py-8 text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl">
                Nenhum produto adicionado ainda.
              </div>
            ) : (
              <div className="space-y-2">
                {cart.map((it, idx) => (
                  <div
                    key={it.productId}
                    className="grid grid-cols-12 gap-2 items-center bg-gray-50 border border-gray-200 rounded-xl p-2.5"
                  >
                    <div className="col-span-5">
                      <div className="text-xs font-bold text-gray-900 truncate">{it.name}</div>
                      <div className="text-[10px] text-gray-500">
                        Subtotal: R$ {(it.quantity * it.unitPrice).toFixed(2)}
                      </div>
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[9px] font-bold text-gray-400 uppercase">Qtd</label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={it.quantity}
                        onChange={(e) => {
                          const copy = [...cart];
                          copy[idx].quantity = Math.max(0.001, Number(e.target.value));
                          setCart(copy);
                        }}
                        className="w-full bg-white border border-gray-300 rounded-lg px-2 py-1 text-xs font-mono font-bold"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[9px] font-bold text-gray-400 uppercase">Unit. R$</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={it.unitPrice}
                        onChange={(e) => {
                          const copy = [...cart];
                          copy[idx].unitPrice = Math.max(0, Number(e.target.value));
                          setCart(copy);
                        }}
                        className="w-full bg-white border border-gray-300 rounded-lg px-2 py-1 text-xs font-mono font-bold"
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                        className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Coluna Direita: Pagamento (Boleto) + Emissão Nota Fiscal + Finalizar */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-black text-blue-700 uppercase tracking-wider flex items-center gap-2">
              <CreditCard size={15} /> 3. Pagamento &amp; Emissão Fiscal
            </h2>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "BOLETO", label: "Boleto", cfgKey: "BOLETO" },
                  { id: "PIX", label: "PIX", cfgKey: "PIX" },
                  { id: "DINHEIRO", label: "Dinheiro", cfgKey: "MONEY" },
                  { id: "CREDIT_CARD", label: "Crédito", cfgKey: "CREDIT_CARD" },
                  { id: "DEBIT_CARD", label: "Débito", cfgKey: "DEBIT_CARD" },
                  { id: "TRANSFERENCIA", label: "TED/DOC", cfgKey: "TRANSFER" },
                ] as const
              )
                .filter((m) => (paymentCfg.enabledMethods as any)[m.cfgKey] !== false)
                .map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                    paymentMethod === m.id
                      ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                      : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {paymentMethod === "BOLETO" && (
              <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-3">
                <div className="text-xs font-black text-indigo-900 flex items-center gap-1.5">
                  <Banknote size={15} /> Parcelamento do Boleto (Lança no Contas a Receber)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Parcelas</label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={installments}
                      onChange={(e) => setInstallments(Math.max(1, Number(e.target.value)))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">1º Vencimento</label>
                    <input
                      type="date"
                      value={firstDueDate}
                      onChange={(e) => setFirstDueDate(e.target.value)}
                      className="w-full bg-white border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Intervalo (dias)</label>
                    <input
                      type="number"
                      min={1}
                      value={intervalDays}
                      onChange={(e) => setIntervalDays(Math.max(1, Number(e.target.value)))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                </div>
                {boletoPreview.length > 0 && (
                  <div className="bg-white rounded-lg border border-indigo-100 p-2.5 max-h-32 overflow-y-auto space-y-1 text-[11px] font-mono">
                    {boletoPreview.map((b) => (
                      <div key={b.num} className="flex justify-between text-gray-700">
                        <span>Parcela {b.num}/{installments} — Venc. {b.due}</span>
                        <span className="font-bold text-indigo-700">R$ {b.val.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Emissão de Nota Fiscal */}
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
              <label className="flex items-center gap-2 text-xs font-black text-gray-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emitirNota}
                  onChange={(e) => setEmitirNota(e.target.checked)}
                  className="rounded text-blue-600"
                />
                Emitir e transmitir Nota Fiscal na SEFAZ ao finalizar
              </label>

              {emitirNota && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDocModel("55")}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                      docModel === "55"
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white text-gray-700 border-gray-300"
                    }`}
                  >
                    NF-e (Modelo 55)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocModel("65")}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                      docModel === "65"
                        ? "bg-purple-600 text-white border-purple-600"
                        : "bg-white text-gray-700 border-gray-300"
                    }`}
                  >
                    NFC-e (Modelo 65)
                  </button>
                </div>
              )}
            </div>

            {/* Totais */}
            <div className="border-t border-gray-200 pt-3 space-y-2 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span className="font-mono font-bold">R$ {subtotal.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-gray-600">
                <span>Desconto (R$)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-24 text-right bg-gray-50 border border-gray-300 rounded-lg px-2 py-1 text-xs font-mono font-bold"
                />
              </div>
              <div className="flex justify-between text-lg font-black text-gray-900 pt-2 border-t border-gray-100">
                <span>TOTAL</span>
                <span className="font-mono text-blue-700">R$ {total.toFixed(2)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handleFinish}
              className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black text-sm shadow-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
              {emitirNota ? "Finalizar Venda & Transmitir SEFAZ" : "Finalizar Venda Direta"}
            </button>
          </div>
        </div>
      </div>

      {/* Últimas Vendas Diretas */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-gray-200 flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-gray-900">Últimas Vendas Registradas</h3>
          <Link
            href="/sales"
            className="text-xs font-bold text-blue-600 hover:underline"
          >
            Ver / Editar Todas as Vendas →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase">
              <tr>
                <th className="px-4 py-3 text-left">Data</th>
                <th className="px-4 py-3 text-left">Cliente</th>
                <th className="px-4 py-3 text-left">Pagamento</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-left">Nota Fiscal</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {recentSales.map((s) => (
                <tr key={s.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-gray-600">
                    {new Date(s.createdAt).toLocaleString("pt-BR")}
                  </td>
                  <td className="px-4 py-3 font-bold text-gray-900">{s.customerName}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold">
                      {s.paymentMethod}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold">R$ {Number(s.total).toFixed(2)}</td>
                  <td className="px-4 py-3">
                    {s.invoice ? (
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            s.invoice.status === "AUTHORIZED" && !s.invoice.errorMsg
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {s.invoice.type} #{s.invoice.number}
                        </span>
                        {s.invoice.accessKey && (
                          <a
                            href={`/invoices/danfe/${s.invoice.accessKey}`}
                            target="_blank"
                            className="text-blue-600 hover:underline font-bold"
                          >
                            DANFE
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="text-gray-400">Sem NF</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={loadingActionId === s.id}
                        onClick={() => openSaleAction(s.id, "edit")}
                        className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil size={11} /> Editar
                      </button>
                      <button
                        type="button"
                        disabled={loadingActionId === s.id}
                        onClick={() => openSaleAction(s.id, "delete")}
                        className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 size={11} /> Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editingSaleModal && (
        <SaleEditModal
          sale={editingSaleModal}
          customers={customers}
          products={products}
          onClose={() => setEditingSaleModal(null)}
          onSaved={loadAll}
        />
      )}

      {deletingSaleModal && (
        <SaleDeleteCancelModal
          sale={deletingSaleModal}
          initialMode="DELETE"
          onClose={() => setDeletingSaleModal(null)}
          onDone={loadAll}
        />
      )}
    </div>
  );
}

