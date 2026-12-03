"use client";

import { useMemo, useState } from "react";
import {
  X,
  Plus,
  Trash2,
  Search,
  AlertTriangle,
  Loader2,
  Save,
  Ban,
} from "lucide-react";
import {
  SaleAdminRecord,
  updateSaleAdmin,
  cancelOrDeleteSaleAdmin,
  bulkUpdateSalesAdmin,
  bulkCancelOrDeleteSalesAdmin,
} from "@/actions/salesAdmin";

interface SimpleCustomer {
  id: string;
  name: string;
  document?: string | null;
}

interface SimpleProduct {
  id: string;
  name: string;
  barcode?: string | null;
  price: number;
  unit?: string | null;
}

const PAYMENT_OPTIONS = [
  { value: "DINHEIRO", label: "Dinheiro" },
  { value: "PIX", label: "PIX" },
  { value: "DEBIT", label: "Cartão Débito" },
  { value: "CREDIT", label: "Cartão Crédito" },
  { value: "BOLETO", label: "Boleto" },
  { value: "CREDIARIO", label: "Crediário Funcionário" },
  { value: "TRANSFERENCIA", label: "Transferência" },
];

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function SaleEditModal({
  sale,
  customers,
  products,
  onClose,
  onSaved,
}: {
  sale: SaleAdminRecord;
  customers: SimpleCustomer[];
  products: SimpleProduct[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [customerId, setCustomerId] = useState<string>(sale.customerId || "");
  const [paymentMethod, setPaymentMethod] = useState<string>(
    sale.payments[0]?.paymentMethod || "DINHEIRO"
  );
  const [discount, setDiscount] = useState<string>(String(sale.discount || 0));
  const [createdAtLocal, setCreatedAtLocal] = useState<string>(
    toDatetimeLocalValue(sale.createdAt)
  );
  const [reason, setReason] = useState<string>(
    sale.adjustmentReason || "Correção administrativa de venda"
  );
  const [items, setItems] = useState<
    Array<{
      productId: string;
      productName: string;
      unit: string;
      quantity: number;
      unitPrice: number;
    }>
  >(
    sale.items.map((it) => ({
      productId: it.productId,
      productName: it.productName,
      unit: it.unit || "UN",
      quantity: it.quantity,
      unitPrice: it.unitPrice,
    }))
  );
  const [prodQuery, setProdQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const matchingProducts = useMemo(() => {
    const q = prodQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [products, prodQuery]);

  const subtotal = useMemo(
    () =>
      Number(
        items
          .reduce((acc, it) => acc + Number((it.quantity * it.unitPrice).toFixed(2)), 0)
          .toFixed(2)
      ),
    [items]
  );
  const discountNum = Math.max(0, Number(discount || 0));
  const total = Math.max(0, Number((subtotal - discountNum).toFixed(2)));

  const handleAddProduct = (p: SimpleProduct) => {
    setItems((prev) => {
      const idx = prev.findIndex((x) => x.productId === p.id);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: Number((next[idx].quantity + 1).toFixed(3)) };
        return next;
      }
      return [
        ...prev,
        {
          productId: p.id,
          productName: p.name,
          unit: p.unit || "UN",
          quantity: 1,
          unitPrice: Number(p.price || 0),
        },
      ];
    });
    setProdQuery("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      setError("A venda deve ter pelo menos 1 item.");
      return;
    }
    setError("");
    setSaving(true);
    const res = await updateSaleAdmin({
      saleId: sale.id,
      customerId: customerId || null,
      paymentMethod,
      discount: discountNum,
      createdAt: createdAtLocal ? new Date(createdAtLocal).toISOString() : undefined,
      reason,
      items: items.map((it) => ({
        productId: it.productId,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
      })),
    });
    setSaving(false);

    if (!res.success) {
      setError(res.error || "Erro ao atualizar venda.");
      return;
    }
    await onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-black text-gray-900">
              Editar Venda #{sale.id.slice(0, 8).toUpperCase()}
            </h3>
            <p className="text-[11px] text-gray-500">
              Ajuste itens, quantidades, valores, forma de pagamento ou cliente. O estoque e o financeiro serão recalculados automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-gray-200 text-gray-500 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center gap-2">
              <AlertTriangle size={15} /> {error}
            </div>
          )}

          {sale.invoice?.status === "AUTHORIZED" && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 flex items-start gap-2">
              <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600" />
              <span>
                Esta venda possui <strong>{sale.invoice.type} #{sale.invoice.number}</strong> autorizada.
                Editar a venda altera o ERP/estoque/financeiro, mas o XML já transmitido na SEFAZ não é alterado automaticamente.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">Cliente</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl px-3 py-2 text-xs font-bold text-gray-900 outline-none"
              >
                <option value="">Consumidor Final (Sem vínculo)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.document ? `(${c.document})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                Forma de Pagamento
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl px-3 py-2 text-xs font-bold text-gray-900 outline-none"
              >
                {PAYMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
                {!PAYMENT_OPTIONS.some((o) => o.value === paymentMethod) && (
                  <option value={paymentMethod}>{paymentMethod}</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">Data / Hora</label>
              <input
                type="datetime-local"
                value={createdAtLocal}
                onChange={(e) => setCreatedAtLocal(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl px-3 py-2 text-xs font-mono font-bold text-gray-900 outline-none"
              />
            </div>
          </div>

          {/* Busca para adicionar produto */}
          <div className="relative">
            <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
              Adicionar Produto à Venda
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={prodQuery}
                onChange={(e) => setProdQuery(e.target.value)}
                placeholder="Digite nome ou código de barras para incluir..."
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl pl-8 pr-3 py-2 text-xs font-medium outline-none"
              />
            </div>
            {matchingProducts.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-gray-100">
                {matchingProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleAddProduct(p)}
                    className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between text-xs cursor-pointer"
                  >
                    <span className="font-bold text-gray-900">{p.name}</span>
                    <span className="font-mono font-bold text-blue-600">
                      R$ {Number(p.price).toFixed(2)}/{p.unit || "UN"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tabela de itens */}
          <div className="border border-gray-200 rounded-2xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px]">
                <tr>
                  <th className="px-3 py-2 text-left">Produto</th>
                  <th className="px-3 py-2 text-right w-24">Qtd</th>
                  <th className="px-3 py-2 text-right w-28">Preço Un. (R$)</th>
                  <th className="px-3 py-2 text-right w-28">Subtotal</th>
                  <th className="px-2 py-2 text-center w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map((it, idx) => (
                  <tr key={`${it.productId}-${idx}`}>
                    <td className="px-3 py-2 font-bold text-gray-900">
                      {it.productName}{" "}
                      <span className="text-[10px] font-normal text-gray-400">({it.unit})</span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={it.quantity}
                        onChange={(e) => {
                          const v = Math.max(0.001, Number(e.target.value || 0));
                          setItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, quantity: v } : row))
                          );
                        }}
                        className="w-20 text-right bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 font-mono font-bold"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={it.unitPrice}
                        onChange={(e) => {
                          const v = Math.max(0, Number(e.target.value || 0));
                          setItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, unitPrice: v } : row))
                          );
                        }}
                        className="w-24 text-right bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 font-mono font-bold"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-gray-800">
                      R$ {(it.quantity * it.unitPrice).toFixed(2)}
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                        title="Remover item"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
                Motivo da Edição (Auditoria)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl px-3 py-2 text-xs font-medium outline-none"
                placeholder="Ex: Correção de pagamento / quantidade lançada errada"
              />
            </div>

            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal:</span>
                <span className="font-mono font-bold">R$ {subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center text-gray-600">
                <span>Desconto (R$):</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-24 text-right bg-white border border-gray-300 rounded-lg px-2 py-1 font-mono font-bold"
                />
              </div>
              <div className="flex justify-between text-sm font-black text-gray-900 pt-1.5 border-t border-gray-200">
                <span>Total Atualizado:</span>
                <span className="font-mono text-blue-700">R$ {total.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-gray-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || items.length === 0}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-black text-xs flex items-center gap-2 cursor-pointer"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              Salvar Alterações da Venda
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SaleDeleteCancelModal({
  sale,
  initialMode = "DELETE",
  onClose,
  onDone,
}: {
  sale: SaleAdminRecord;
  initialMode?: "CANCEL" | "DELETE";
  onClose: () => void;
  onDone: () => Promise<void> | void;
}) {
  const [mode, setMode] = useState<"CANCEL" | "DELETE">(initialMode);
  const [reason, setReason] = useState(
    initialMode === "CANCEL"
      ? "Cancelamento solicitado por erro operacional."
      : "Exclusão administrativa de lançamento."
  );
  const [cancelInvoiceOnSefaz, setCancelInvoiceOnSefaz] = useState(true);
  const [forceWithoutInvoiceCancel, setForceWithoutInvoiceCancel] = useState(false);
  const [needsForceConfirm, setNeedsForceConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const hasProdAuthorizedNf =
    sale.invoice?.status === "AUTHORIZED" && sale.invoice?.environment === "producao";

  const handleConfirm = async () => {
    setError("");
    setSubmitting(true);
    const res = await cancelOrDeleteSaleAdmin({
      saleId: sale.id,
      mode,
      reason,
      cancelInvoiceOnSefaz: hasProdAuthorizedNf ? cancelInvoiceOnSefaz : false,
      forceWithoutInvoiceCancel,
    });
    setSubmitting(false);

    if (!res.success) {
      setError(res.error || "Falha ao processar venda.");
      if ((res as any).requiresFiscalHandling) {
        setNeedsForceConfirm(true);
      }
      return;
    }
    await onDone();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-gray-100 bg-red-50/70 flex items-center justify-between">
          <h3 className="text-base font-black text-red-900 flex items-center gap-2">
            {mode === "DELETE" ? <Trash2 size={18} /> : <Ban size={18} />}
            {mode === "DELETE" ? "Excluir Venda Definitivamente" : "Cancelar Venda"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-red-100 text-red-700 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("CANCEL")}
              className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                mode === "CANCEL"
                  ? "bg-amber-600 text-white border-amber-600"
                  : "bg-gray-50 text-gray-700 border-gray-200"
              }`}
            >
              Cancelar (Mantém histórico)
            </button>
            <button
              type="button"
              onClick={() => setMode("DELETE")}
              className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                mode === "DELETE"
                  ? "bg-red-600 text-white border-red-600"
                  : "bg-gray-50 text-gray-700 border-gray-200"
              }`}
            >
              Apagar do Sistema
            </button>
          </div>

          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3.5 text-xs space-y-1">
            <div className="font-black text-gray-900">
              Venda #{sale.id.slice(0, 8).toUpperCase()} — R$ {sale.total.toFixed(2)}
            </div>
            <div className="text-gray-600">
              Cliente: <strong>{sale.customerName}</strong> • Pagamento:{" "}
              <strong>{sale.paymentMethod}</strong>
            </div>
            <div className="text-gray-500">
              Itens ({sale.items.length}) serão devolvidos ao estoque e títulos vinculados (boletos/crediário) serão estornados.
            </div>
          </div>

          {hasProdAuthorizedNf && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs text-amber-900">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                Possui {sale.invoice?.type} #{sale.invoice?.number} AUTORIZADA na SEFAZ (Produção)
              </div>
              <label className="flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={cancelInvoiceOnSefaz}
                  onChange={(e) => setCancelInvoiceOnSefaz(e.target.checked)}
                  className="rounded text-amber-600"
                />
                Cancelar a Nota Fiscal na SEFAZ automaticamente antes
              </label>
              {needsForceConfirm && (
                <label className="flex items-center gap-2 cursor-pointer font-bold text-red-700 pt-1">
                  <input
                    type="checkbox"
                    checked={forceWithoutInvoiceCancel}
                    onChange={(e) => setForceWithoutInvoiceCancel(e.target.checked)}
                    className="rounded text-red-600"
                  />
                  Mesmo com recusa/aviso da SEFAZ, excluir/cancelar esta venda no ERP
                </label>
              )}
            </div>
          )}

          <div>
            <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
              Motivo / Justificativa (Auditoria)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium outline-none"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs cursor-pointer"
            >
              Voltar
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className={`px-5 py-2.5 rounded-xl text-white font-black text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
                mode === "DELETE" ? "bg-red-600 hover:bg-red-700" : "bg-amber-600 hover:bg-amber-700"
              }`}
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              {mode === "DELETE" ? "Confirmar Exclusão" : "Confirmar Cancelamento"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BulkSalesEditModal({
  selectedSales,
  customers,
  onClose,
  onSaved,
}: {
  selectedSales: SaleAdminRecord[];
  customers: SimpleCustomer[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [customerId, setCustomerId] = useState<string>("__KEEP__");
  const [paymentMethod, setPaymentMethod] = useState<string>("__KEEP__");
  const [reason, setReason] = useState("Correção administrativa em lote");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const res = await bulkUpdateSalesAdmin({
      saleIds: selectedSales.map((s) => s.id),
      customerId,
      paymentMethod,
      reason,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || "Erro ao editar vendas marcadas.");
      return;
    }
    await onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-gray-100 bg-blue-50/70 flex items-center justify-between">
          <h3 className="text-base font-black text-gray-900">
            Editar {selectedSales.length} Venda(s) Marcada(s)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-gray-200 text-gray-500 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSave} className="p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
              Alterar Cliente
            </label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
            >
              <option value="__KEEP__">-- Manter cliente atual de cada venda --</option>
              <option value="">Consumidor Final (Sem vínculo)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.document ? `(${c.document})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
              Alterar Forma de Pagamento
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
            >
              <option value="__KEEP__">-- Manter pagamento atual de cada venda --</option>
              {PAYMENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
              Motivo (Auditoria)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold cursor-pointer"
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Aplicar em {selectedSales.length} venda(s)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function BulkSalesActionModal({
  selectedSales,
  initialMode = "DELETE",
  onClose,
  onDone,
}: {
  selectedSales: SaleAdminRecord[];
  initialMode?: "CANCEL" | "DELETE";
  onClose: () => void;
  onDone: () => Promise<void> | void;
}) {
  const [mode, setMode] = useState<"CANCEL" | "DELETE">(initialMode);
  const [reason, setReason] = useState(
    initialMode === "CANCEL"
      ? "Cancelamento em lote por erro operacional."
      : "Exclusão em lote de lançamentos selecionados."
  );
  const [cancelInvoiceOnSefaz, setCancelInvoiceOnSefaz] = useState(true);
  const [forceWithoutInvoiceCancel, setForceWithoutInvoiceCancel] = useState(false);
  const [needsForceConfirm, setNeedsForceConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorList, setErrorList] = useState<string[]>([]);

  const prodAuthorizedCount = selectedSales.filter(
    (s) => s.invoice?.status === "AUTHORIZED" && s.invoice?.environment === "producao"
  ).length;
  const totalSelectedValue = selectedSales.reduce((acc, s) => acc + s.total, 0);

  const handleConfirm = async () => {
    setErrorList([]);
    setSubmitting(true);
    const res = await bulkCancelOrDeleteSalesAdmin({
      saleIds: selectedSales.map((s) => s.id),
      mode,
      reason,
      cancelInvoiceOnSefaz: prodAuthorizedCount > 0 ? cancelInvoiceOnSefaz : false,
      forceWithoutInvoiceCancel,
    });
    setSubmitting(false);

    if (res.errors && res.errors.length > 0) {
      setErrorList(res.errors);
      if (res.requiresFiscalHandling) setNeedsForceConfirm(true);
      if (res.successCount > 0) await onDone();
      return;
    }

    await onDone();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-gray-100 bg-red-50/70 flex items-center justify-between">
          <h3 className="text-base font-black text-red-900 flex items-center gap-2">
            {mode === "DELETE" ? <Trash2 size={18} /> : <Ban size={18} />}
            {mode === "DELETE"
              ? `Excluir ${selectedSales.length} Venda(s) Marcada(s)`
              : `Cancelar ${selectedSales.length} Venda(s) Marcada(s)`}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-red-100 text-red-700 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("CANCEL")}
              className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                mode === "CANCEL"
                  ? "bg-amber-600 text-white border-amber-600"
                  : "bg-gray-50 text-gray-700 border-gray-200"
              }`}
            >
              Cancelar em Lote
            </button>
            <button
              type="button"
              onClick={() => setMode("DELETE")}
              className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                mode === "DELETE"
                  ? "bg-red-600 text-white border-red-600"
                  : "bg-gray-50 text-gray-700 border-gray-200"
              }`}
            >
              Apagar em Lote
            </button>
          </div>

          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3.5 space-y-1">
            <div className="font-black text-gray-900">
              {selectedSales.length} venda(s) selecionada(s) — Soma: R$ {totalSelectedValue.toFixed(2)}
            </div>
            <div className="text-gray-500">
              Todos os itens serão devolvidos ao estoque e os títulos financeiros/crediário vinculados serão estornados.
            </div>
          </div>

          {prodAuthorizedCount > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-amber-900">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                {prodAuthorizedCount} venda(s) marcada(s) possui(em) NF-e/NFC-e AUTORIZADA em Produção
              </div>
              <label className="flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={cancelInvoiceOnSefaz}
                  onChange={(e) => setCancelInvoiceOnSefaz(e.target.checked)}
                  className="rounded text-amber-600"
                />
                Cancelar essas Notas Fiscais na SEFAZ automaticamente antes
              </label>
              {needsForceConfirm && (
                <label className="flex items-center gap-2 cursor-pointer font-bold text-red-700 pt-1">
                  <input
                    type="checkbox"
                    checked={forceWithoutInvoiceCancel}
                    onChange={(e) => setForceWithoutInvoiceCancel(e.target.checked)}
                    className="rounded text-red-600"
                  />
                  Mesmo com recusa/aviso da SEFAZ, excluir/cancelar no ERP
                </label>
              )}
            </div>
          )}

          <div>
            <label className="block text-[10px] font-black text-gray-500 uppercase mb-1">
              Motivo (Auditoria)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2"
            />
          </div>

          {errorList.length > 0 && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold max-h-28 overflow-y-auto space-y-1">
              {errorList.map((e, idx) => (
                <div key={idx}>{e}</div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold cursor-pointer"
            >
              Voltar
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className={`px-5 py-2.5 rounded-xl text-white font-black flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
                mode === "DELETE" ? "bg-red-600 hover:bg-red-700" : "bg-amber-600 hover:bg-amber-700"
              }`}
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              {mode === "DELETE" ? `Excluir ${selectedSales.length}` : `Cancelar ${selectedSales.length}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

