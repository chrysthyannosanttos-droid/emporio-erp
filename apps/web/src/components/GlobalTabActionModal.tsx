"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  Search,
  Pencil,
  Trash2,
  Loader2,
  RotateCcw,
  RefreshCw,
  ShoppingBag,
  Wallet,
  Package,
  Users,
  Truck,
  AlertTriangle,
  ClipboardList,
  Receipt,
} from "lucide-react";
import {
  listSalesAdmin,
  getSaleByIdAdmin,
  SaleAdminRecord,
} from "@/actions/salesAdmin";
import {
  getFinanceData,
  updateFinanceTransaction,
  reopenFinanceTransaction,
  deleteFinanceTransaction,
  updateCashRegisterClosing,
  deleteCashRegisterClosing,
} from "@/actions/finance";
import {
  getProducts,
  updateProduct,
  deleteProductSafe,
} from "@/actions/product";
import {
  getCustomers,
  updateCustomer,
  deleteCustomer,
} from "@/actions/customer";
import {
  getSuppliers,
  updateSupplier,
  deleteSupplier,
} from "@/actions/supplier";
import {
  getLossesAndExpirationsData,
  updateLossRecord,
  deleteLossRecord,
  type LossTypeValue,
} from "@/actions/losses";
import {
  getB2BOrders,
  updateB2BOrder,
  deleteB2BOrder,
} from "@/actions/distributionOrder";
import {
  SaleEditModal,
  SaleDeleteCancelModal,
  BulkSalesEditModal,
  BulkSalesActionModal,
} from "@/components/SaleAdminModals";

export type EntitySection =
  | "vendas"
  | "transacoes"
  | "fechamentos"
  | "produtos"
  | "clientes"
  | "fornecedores"
  | "avarias"
  | "pedidos";

function detectSectionFromPath(pathname: string): EntitySection {
  if (pathname.startsWith("/finance/cash-closings")) return "fechamentos";
  if (pathname.startsWith("/finance")) return "transacoes";
  if (
    pathname.startsWith("/stock") ||
    pathname.startsWith("/pricing") ||
    pathname.startsWith("/labels") ||
    pathname.startsWith("/scales")
  )
    return "produtos";
  if (pathname.startsWith("/customers") || pathname.startsWith("/crm"))
    return "clientes";
  if (pathname.startsWith("/suppliers")) return "fornecedores";
  if (pathname.startsWith("/losses") || pathname.startsWith("/expirations"))
    return "avarias";
  if (
    pathname.startsWith("/distribution/orders") ||
    pathname.startsWith("/telesales") ||
    pathname.startsWith("/comandas") ||
    pathname.startsWith("/ecommerce")
  )
    return "pedidos";
  return "vendas";
}

const SECTION_TABS: Array<{ key: EntitySection; label: string; icon: React.ReactNode }> = [
  { key: "vendas", label: "Vendas", icon: <ShoppingBag size={13} /> },
  { key: "transacoes", label: "Transações", icon: <Wallet size={13} /> },
  { key: "fechamentos", label: "Fechamentos", icon: <Receipt size={13} /> },
  { key: "produtos", label: "Produtos", icon: <Package size={13} /> },
  { key: "clientes", label: "Clientes", icon: <Users size={13} /> },
  { key: "fornecedores", label: "Fornecedores", icon: <Truck size={13} /> },
  { key: "avarias", label: "Avarias", icon: <AlertTriangle size={13} /> },
  { key: "pedidos", label: "Pedidos", icon: <ClipboardList size={13} /> },
];

function fmtMoney(v: number) {
  return Number((v || 0).toFixed(2)).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function GlobalTabActionModal({
  mode,
  pathname,
  onClose,
}: {
  mode: "edit" | "delete";
  pathname: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [section, setSection] = useState<EntitySection>(() => detectSectionFromPath(pathname));
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Loaded datasets
  const [sales, setSales] = useState<SaleAdminRecord[]>([]);
  const [saleCustomers, setSaleCustomers] = useState<any[]>([]);
  const [saleProducts, setSaleProducts] = useState<any[]>([]);
  const [txItems, setTxItems] = useState<any[]>([]);
  const [closings, setClosings] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [losses, setLosses] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);

  // Active sub-modals / inline edit forms
  const [saleEdit, setSaleEdit] = useState<SaleAdminRecord | null>(null);
  const [saleDel, setSaleDel] = useState<SaleAdminRecord | null>(null);
  const [bulkSaleEdit, setBulkSaleEdit] = useState(false);
  const [bulkSaleAction, setBulkSaleAction] = useState<"CANCEL" | "DELETE" | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [inlineEdit, setInlineEdit] = useState<any | null>(null);
  const [savingInline, setSavingInline] = useState(false);

  const notifyRefresh = () => {
    router.refresh();
    try {
      window.dispatchEvent(new CustomEvent("erp-data-updated"));
    } catch {}
  };

  const loadSection = async (target: EntitySection) => {
    setLoading(true);
    setFeedback(null);
    try {
      if (target === "vendas") {
        const res = await listSalesAdmin({ take: 120 });
        setSales(res.sales || []);
        setSaleCustomers(res.customers || []);
        setSaleProducts(res.products || []);
      } else if (target === "transacoes") {
        const res = await getFinanceData();
        const combined = [
          ...(res.payables || []).map((p: any) => ({
            id: p.id,
            kind: "PAYABLE" as const,
            title: p.desc,
            subtitle: `Pagar • ${p.supplier} • Venc: ${p.due}`,
            amount: -Math.abs(p.amount),
            status: p.status,
            dueDate: p.dueDate,
            category: p.category,
            provider: p.supplier,
            paymentMethod: p.paymentMethod || "",
          })),
          ...(res.receivables || []).map((r: any) => ({
            id: r.id,
            kind: "RECEIVABLE" as const,
            title: r.desc,
            subtitle: `Receber • ${r.customer} • Venc: ${r.due}`,
            amount: Math.abs(r.amount),
            status: r.status,
            dueDate: r.dueDate,
            category: r.category || "Vendas",
            provider: r.customer,
            paymentMethod: r.paymentMethod || "",
          })),
          ...(res.transactions || [])
            .filter((t: any) => !t.isSale && (t.rawType === "INFLOW" || t.rawType === "OUTFLOW"))
            .map((t: any) => ({
              id: t.id,
              kind: t.rawType as "INFLOW" | "OUTFLOW",
              title: t.desc,
              subtitle: `Caixa • ${t.cat} • ${t.date}`,
              amount: t.amount,
              status: t.rawStatus || t.status,
              dueDate: t.dueDateIso || t.isoDate,
              category: t.cat,
              provider: t.provider || "",
              paymentMethod: t.method || "",
            })),
        ];
        setTxItems(combined);
      } else if (target === "fechamentos") {
        const res = await getFinanceData();
        setClosings(res.closings || []);
      } else if (target === "produtos") {
        const res = await getProducts();
        setProducts(res.products || []);
      } else if (target === "clientes") {
        const res = await getCustomers();
        setCustomers(res.customers || []);
      } else if (target === "fornecedores") {
        const res = await getSuppliers();
        setSuppliers(res.suppliers || []);
      } else if (target === "avarias") {
        const res = await getLossesAndExpirationsData();
        setLosses(res.losses || []);
      } else if (target === "pedidos") {
        const res = await getB2BOrders();
        setOrders(res.orders || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setInlineEdit(null);
    setSelectedIds([]);
    loadSection(section);
  }, [section]);

  const q = search.trim().toLowerCase();

  const filteredList = useMemo(() => {
    if (section === "vendas") {
      return sales.filter(
        (s) =>
          !q ||
          s.id.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.paymentMethod.toLowerCase().includes(q) ||
          s.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    }
    if (section === "transacoes") {
      return txItems.filter(
        (t) =>
          !q ||
          t.title?.toLowerCase().includes(q) ||
          t.subtitle?.toLowerCase().includes(q) ||
          t.category?.toLowerCase().includes(q)
      );
    }
    if (section === "fechamentos") {
      return closings.filter(
        (c) => !q || c.operator?.toLowerCase().includes(q) || c.date?.includes(q)
      );
    }
    if (section === "produtos") {
      return products.filter(
        (p) =>
          !q ||
          p.name?.toLowerCase().includes(q) ||
          (p.barcode && String(p.barcode).toLowerCase().includes(q)) ||
          (p.ncm && String(p.ncm).includes(q))
      );
    }
    if (section === "clientes") {
      return customers.filter(
        (c) =>
          !q ||
          c.name?.toLowerCase().includes(q) ||
          (c.document && c.document.toLowerCase().includes(q))
      );
    }
    if (section === "fornecedores") {
      return suppliers.filter(
        (s) =>
          !q ||
          s.name?.toLowerCase().includes(q) ||
          (s.document && s.document.toLowerCase().includes(q))
      );
    }
    if (section === "avarias") {
      return losses.filter(
        (l) =>
          !q ||
          l.product?.toLowerCase().includes(q) ||
          l.reason?.toLowerCase().includes(q) ||
          (l.receiptCode && l.receiptCode.toLowerCase().includes(q))
      );
    }
    return orders.filter(
      (o) =>
        !q ||
        (o.orderNumber && o.orderNumber.toLowerCase().includes(q)) ||
        (o.customer?.name && o.customer.name.toLowerCase().includes(q)) ||
        (o.customerName && o.customerName.toLowerCase().includes(q))
    );
  }, [section, q, sales, txItems, closings, products, customers, suppliers, losses, orders]);

  const handleSaveInline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineEdit) return;
    setSavingInline(true);
    setFeedback(null);
    let res: any = { success: false, error: "Tipo não suportado." };

    if (inlineEdit.entity === "tx") {
      res = await updateFinanceTransaction({
        id: inlineEdit.id,
        type: inlineEdit.type,
        description: inlineEdit.description,
        provider: inlineEdit.provider,
        category: inlineEdit.category,
        paymentMethod: inlineEdit.paymentMethod,
        amount: parseFloat(inlineEdit.amount),
        dueDate: inlineEdit.dueDate,
        status: inlineEdit.status,
      });
    } else if (inlineEdit.entity === "closing") {
      res = await updateCashRegisterClosing({
        id: inlineEdit.id,
        initialValue: parseFloat(inlineEdit.initialValue || "0"),
        expectedValue: parseFloat(inlineEdit.expectedValue || "0"),
        finalValue: parseFloat(inlineEdit.finalValue || "0"),
        status: inlineEdit.status,
      });
    } else if (inlineEdit.entity === "product") {
      res = await updateProduct(inlineEdit.id, {
        name: inlineEdit.name,
        barcode: inlineEdit.barcode,
        price: parseFloat(inlineEdit.price || "0"),
        cost: parseFloat(inlineEdit.cost || "0"),
        stock: parseFloat(inlineEdit.stock || "0"),
        unit: inlineEdit.unit || "UN",
        ncm: inlineEdit.ncm || undefined,
      });
    } else if (inlineEdit.entity === "customer") {
      res = await updateCustomer({
        id: inlineEdit.id,
        name: inlineEdit.name,
        document: inlineEdit.document,
        phone: inlineEdit.phone,
        email: inlineEdit.email,
        customerType: inlineEdit.customerType,
        creditLimit: parseFloat(inlineEdit.creditLimit || "0"),
      });
    } else if (inlineEdit.entity === "supplier") {
      res = await updateSupplier(inlineEdit.id, {
        name: inlineEdit.name,
        document: inlineEdit.document,
        phone: inlineEdit.phone,
        email: inlineEdit.email,
        isIcmsContributor: Boolean(inlineEdit.isIcmsContributor),
      });
    } else if (inlineEdit.entity === "loss") {
      res = await updateLossRecord({
        id: inlineEdit.id,
        quantity: parseFloat(inlineEdit.quantity),
        lossType: inlineEdit.lossType,
        reason: inlineEdit.reason,
        notes: inlineEdit.notes,
      });
    } else if (inlineEdit.entity === "order") {
      res = await updateB2BOrder({
        orderId: inlineEdit.id,
        customerName: inlineEdit.customerName,
        paymentTerm: inlineEdit.paymentTerm,
        freightType: inlineEdit.freightType,
        discount: parseFloat(inlineEdit.discount || "0"),
        status: inlineEdit.status,
        notes: inlineEdit.notes,
      });
    }

    setSavingInline(false);
    if (res?.error || !res?.success) {
      setFeedback({ type: "err", text: res?.error || "Erro ao salvar alteração." });
      return;
    }
    setInlineEdit(null);
    setFeedback({ type: "ok", text: "Registro atualizado com sucesso!" });
    await loadSection(section);
    notifyRefresh();
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (section === "vendas") {
      setBulkSaleAction("DELETE");
      return;
    }
    if (!confirm(`Confirmar exclusão em lote de ${selectedIds.length} item(ns) marcado(s)?`)) return;
    setBulkProcessing(true);
    setFeedback(null);

    let okCount = 0;
    const errMsgs: string[] = [];

    for (const id of selectedIds) {
      let res: any = { success: false };
      if (section === "transacoes") res = await deleteFinanceTransaction(id);
      else if (section === "fechamentos") res = await deleteCashRegisterClosing(id);
      else if (section === "produtos") res = await deleteProductSafe(id);
      else if (section === "clientes") res = await deleteCustomer(id);
      else if (section === "fornecedores") res = await deleteSupplier(id);
      else if (section === "avarias") res = await deleteLossRecord(id);
      else if (section === "pedidos") res = await deleteB2BOrder(id);

      if (res?.success && !res?.error) okCount++;
      else errMsgs.push(res?.error || `Falha no item ${id.slice(0, 6)}`);
    }

    setBulkProcessing(false);
    setSelectedIds([]);
    setFeedback({
      type: errMsgs.length > 0 ? "err" : "ok",
      text:
        errMsgs.length > 0
          ? `${okCount} removido(s), ${errMsgs.length} erro(s): ${errMsgs[0]}`
          : `${okCount} registro(s) excluído(s) com sucesso!`,
    });
    await loadSection(section);
    notifyRefresh();
  };

  const startEditSelected = () => {
    if (selectedIds.length === 0) return;
    if (section === "vendas") {
      if (selectedIds.length === 1) {
        const s = sales.find((x) => x.id === selectedIds[0]);
        if (s) setSaleEdit(s);
      } else {
        setBulkSaleEdit(true);
      }
      return;
    }
    const first = filteredList.find((x: any) => x.id === selectedIds[0]);
    if (first) startEditRow(first);
  };

  const handleDeleteRow = async (item: any) => {
    setFeedback(null);
    if (section === "vendas") {
      const full = await getSaleByIdAdmin(item.id);
      if (full.success && full.sale) setSaleDel(full.sale);
      return;
    }

    const label =
      item.title || item.name || item.product || item.operator || item.orderNumber || item.id;
    if (!confirm(`Confirmar exclusão de "${label}"?`)) return;

    let res: any = { success: false };
    if (section === "transacoes") res = await deleteFinanceTransaction(item.id);
    else if (section === "fechamentos") res = await deleteCashRegisterClosing(item.id);
    else if (section === "produtos") res = await deleteProductSafe(item.id);
    else if (section === "clientes") res = await deleteCustomer(item.id);
    else if (section === "fornecedores") res = await deleteSupplier(item.id);
    else if (section === "avarias") res = await deleteLossRecord(item.id);
    else if (section === "pedidos") res = await deleteB2BOrder(item.id);

    if (res?.error || !res?.success) {
      setFeedback({ type: "err", text: res?.error || "Não foi possível excluir." });
      return;
    }
    setFeedback({ type: "ok", text: "Registro removido com sucesso!" });
    await loadSection(section);
    notifyRefresh();
  };

  const startEditRow = (item: any) => {
    setFeedback(null);
    if (section === "vendas") {
      setSaleEdit(item);
      return;
    }
    if (section === "transacoes") {
      setInlineEdit({
        entity: "tx",
        id: item.id,
        type: item.kind,
        description: item.title || "",
        provider: item.provider || "",
        category: item.category || "Outros",
        paymentMethod: item.paymentMethod || "",
        amount: Math.abs(Number(item.amount || 0)).toFixed(2),
        dueDate: String(item.dueDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        status: item.status || "PENDING",
      });
    } else if (section === "fechamentos") {
      setInlineEdit({
        entity: "closing",
        id: item.id,
        operator: item.operator,
        initialValue: String(item.initialValue ?? 0),
        expectedValue: String(item.expected ?? 0),
        finalValue: String(item.counted ?? 0),
        status: item.rawStatus || "CLOSED",
      });
    } else if (section === "produtos") {
      setInlineEdit({
        entity: "product",
        id: item.id,
        name: item.name || "",
        barcode: item.barcode || "",
        price: String(Number(item.price || 0).toFixed(2)),
        cost: String(Number(item.cost || 0).toFixed(2)),
        stock: String(Number(item.stock || 0)),
        unit: item.unit || "UN",
        ncm: item.ncm || "",
      });
    } else if (section === "clientes") {
      setInlineEdit({
        entity: "customer",
        id: item.id,
        name: item.name || "",
        document: item.document || "",
        phone: item.phone || "",
        email: item.email || "",
        customerType: item.customerType || "CONSUMIDOR_FINAL",
        creditLimit: String(item.creditLimit || 0),
      });
    } else if (section === "fornecedores") {
      setInlineEdit({
        entity: "supplier",
        id: item.id,
        name: item.name || "",
        document: item.document || "",
        phone: item.phone || "",
        email: item.email || "",
        isIcmsContributor: Boolean(item.isIcmsContributor),
      });
    } else if (section === "avarias") {
      setInlineEdit({
        entity: "loss",
        id: item.id,
        product: item.product,
        quantity: String(item.qty || 1),
        lossType: (item.lossType as LossTypeValue) || "DISCARD",
        reason: item.reason || "",
        notes: item.notes || "",
      });
    } else if (section === "pedidos") {
      setInlineEdit({
        entity: "order",
        id: item.id,
        customerName: item.customer?.name || item.customerName || "",
        paymentTerm: item.paymentTerm || "30 dias",
        freightType: item.freightType || "CIF",
        discount: String(item.discount || 0),
        status: item.status || "CONFIRMED",
        notes: item.notes || "",
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div
          className={`px-6 py-4 border-b flex items-center justify-between shrink-0 ${
            mode === "delete"
              ? "bg-red-50/70 border-red-100"
              : "bg-blue-50/70 border-blue-100"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                mode === "delete" ? "bg-red-600 text-white" : "bg-blue-600 text-white"
              }`}
            >
              {mode === "delete" ? <Trash2 size={18} /> : <Pencil size={18} />}
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900">
                {mode === "delete"
                  ? "Excluir / Apagar Registros do Sistema"
                  : "Editar Registros do Sistema"}
              </h3>
              <p className="text-[11px] text-gray-500">
                Escolha o módulo abaixo ou pesquise diretamente o item que deseja editar ou excluir.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-gray-200 text-gray-500 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Selector de módulos */}
        <div className="px-5 py-2.5 border-b border-gray-100 bg-gray-50/60 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {SECTION_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSection(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                section === t.key
                  ? mode === "delete"
                    ? "bg-red-600 text-white shadow-xs"
                    : "bg-blue-600 text-white shadow-xs"
                  : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-100"
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {/* Busca + Marcar Tudo + Refresh */}
        <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center gap-2 shrink-0">
          <label className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={
                filteredList.slice(0, 80).length > 0 &&
                filteredList.slice(0, 80).every((it: any) => selectedIds.includes(it.id))
              }
              onChange={(e) => {
                const visibleIds = filteredList.slice(0, 80).map((it: any) => it.id);
                setSelectedIds(e.target.checked ? visibleIds : []);
              }}
              className="rounded text-blue-600 cursor-pointer"
            />
            Marcar Tudo
          </label>
          <div className="relative flex-1 min-w-[180px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar em ${SECTION_TABS.find((t) => t.key === section)?.label}...`}
              className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl text-xs font-medium outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => loadSection(section)}
            className="px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Atualizar
          </button>
        </div>

        {/* Barra de Seleção em Lote */}
        {selectedIds.length > 0 && (
          <div className="mx-5 mt-3 px-4 py-2.5 rounded-2xl bg-blue-50 border-2 border-blue-300 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <span className="font-black text-blue-900">
              {selectedIds.length} marcado(s)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(section === "vendas" || selectedIds.length === 1) && (
                <button
                  type="button"
                  onClick={startEditSelected}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil size={12} /> Editar Marcado(s)
                </button>
              )}
              <button
                type="button"
                disabled={bulkProcessing}
                onClick={handleDeleteSelected}
                className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                {bulkProcessing ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                Excluir Marcados ({selectedIds.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-300 text-gray-700 font-bold cursor-pointer"
              >
                Limpar
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`mx-5 mt-3 px-4 py-2.5 rounded-xl text-xs font-bold border shrink-0 ${
              feedback.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Formulário inline de edição rápida */}
        {inlineEdit && (
          <form
            onSubmit={handleSaveInline}
            className="mx-5 mt-3 p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-3 text-xs shrink-0"
          >
            <div className="flex items-center justify-between font-black text-blue-900">
              <span>Editando registro</span>
              <button
                type="button"
                onClick={() => setInlineEdit(null)}
                className="text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {inlineEdit.entity === "tx" && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  value={inlineEdit.description}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, description: e.target.value })}
                  placeholder="Descrição"
                  className="col-span-2 bg-white border border-blue-200 rounded-xl px-3 py-2 font-medium"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  value={inlineEdit.amount}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, amount: e.target.value })}
                  placeholder="Valor"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono font-bold"
                />
                <input
                  type="date"
                  value={inlineEdit.dueDate}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, dueDate: e.target.value })}
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={inlineEdit.provider}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, provider: e.target.value })}
                  placeholder="Fornecedor / Cliente"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2"
                />
                <input
                  type="text"
                  value={inlineEdit.category}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, category: e.target.value })}
                  placeholder="Categoria"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2"
                />
                <select
                  value={inlineEdit.status}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, status: e.target.value })}
                  className="col-span-2 bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                >
                  <option value="PENDING">Pendente</option>
                  <option value="PAID">Pago</option>
                  <option value="RECEIVED">Recebido</option>
                  <option value="OVERDUE">Vencido</option>
                </select>
              </div>
            )}

            {inlineEdit.entity === "closing" && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <input
                  type="number"
                  step="0.01"
                  value={inlineEdit.initialValue}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, initialValue: e.target.value })}
                  placeholder="Abertura"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono font-bold"
                />
                <input
                  type="number"
                  step="0.01"
                  value={inlineEdit.expectedValue}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, expectedValue: e.target.value })}
                  placeholder="Esperado"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono font-bold"
                />
                <input
                  type="number"
                  step="0.01"
                  value={inlineEdit.finalValue}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, finalValue: e.target.value })}
                  placeholder="Contado"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono font-bold"
                />
                <select
                  value={inlineEdit.status}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, status: e.target.value })}
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                >
                  <option value="OPEN">Aberto</option>
                  <option value="CLOSED">Fechado</option>
                </select>
              </div>
            )}

            {inlineEdit.entity === "product" && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={inlineEdit.name}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, name: e.target.value })}
                  placeholder="Nome do produto"
                  className="col-span-2 bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                />
                <input
                  type="text"
                  value={inlineEdit.barcode}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, barcode: e.target.value })}
                  placeholder="Código de Barras"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  value={inlineEdit.price}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, price: e.target.value })}
                  placeholder="Preço Venda"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono font-bold"
                />
                <input
                  type="number"
                  step="0.01"
                  value={inlineEdit.cost}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, cost: e.target.value })}
                  placeholder="Custo"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono"
                />
                <input
                  type="number"
                  step="0.001"
                  value={inlineEdit.stock}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, stock: e.target.value })}
                  placeholder="Estoque"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={inlineEdit.ncm}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, ncm: e.target.value })}
                  placeholder="NCM (8 dígitos)"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={inlineEdit.unit}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, unit: e.target.value })}
                  placeholder="Unidade (UN/KG)"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 uppercase"
                />
              </div>
            )}

            {inlineEdit.entity === "customer" && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={inlineEdit.name}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, name: e.target.value })}
                  placeholder="Nome"
                  className="col-span-2 bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                />
                <input
                  type="text"
                  value={inlineEdit.document}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, document: e.target.value })}
                  placeholder="CPF/CNPJ"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={inlineEdit.phone}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, phone: e.target.value })}
                  placeholder="Telefone"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2"
                />
                <select
                  value={inlineEdit.customerType}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, customerType: e.target.value })}
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                >
                  <option value="CONSUMIDOR_FINAL">Consumidor Final</option>
                  <option value="REVENDA">Revenda</option>
                  <option value="FUNCIONARIO">Funcionário</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  value={inlineEdit.creditLimit}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, creditLimit: e.target.value })}
                  placeholder="Limite (R$)"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono"
                />
              </div>
            )}

            {inlineEdit.entity === "supplier" && (
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={inlineEdit.name}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, name: e.target.value })}
                  placeholder="Nome / Razão Social"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                />
                <input
                  type="text"
                  value={inlineEdit.document}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, document: e.target.value })}
                  placeholder="CNPJ"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={inlineEdit.phone}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, phone: e.target.value })}
                  placeholder="Telefone"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2"
                />
                <input
                  type="email"
                  value={inlineEdit.email}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, email: e.target.value })}
                  placeholder="E-mail"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2"
                />
              </div>
            )}

            {inlineEdit.entity === "loss" && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <input
                  type="number"
                  step="0.001"
                  required
                  value={inlineEdit.quantity}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, quantity: e.target.value })}
                  placeholder="Quantidade"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-mono font-bold"
                />
                <select
                  value={inlineEdit.lossType}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, lossType: e.target.value })}
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                >
                  <option value="DISCARD">Descarte</option>
                  <option value="SUPPLIER_EXCHANGE">Troca Fornecedor</option>
                  <option value="EXPIRED">Vencido</option>
                  <option value="OTHER">Outros</option>
                </select>
                <input
                  type="text"
                  required
                  value={inlineEdit.reason}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, reason: e.target.value })}
                  placeholder="Motivo"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2"
                />
              </div>
            )}

            {inlineEdit.entity === "order" && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={inlineEdit.customerName}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, customerName: e.target.value })}
                  placeholder="Cliente"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                />
                <input
                  type="text"
                  value={inlineEdit.paymentTerm}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, paymentTerm: e.target.value })}
                  placeholder="Prazo"
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2"
                />
                <select
                  value={inlineEdit.status}
                  onChange={(e) => setInlineEdit({ ...inlineEdit, status: e.target.value })}
                  className="bg-white border border-blue-200 rounded-xl px-3 py-2 font-bold"
                >
                  <option value="DRAFT">Rascunho</option>
                  <option value="CONFIRMED">Aprovado</option>
                  <option value="PICKING">Em Separação</option>
                  <option value="INVOICED">Faturado</option>
                  <option value="DELIVERED">Entregue</option>
                  <option value="CANCELED">Cancelado</option>
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInlineEdit(null)}
                className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-600 font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingInline}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black cursor-pointer disabled:opacity-50"
              >
                {savingInline ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </form>
        )}

        {/* Lista de registros */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2">
          {loading ? (
            <div className="py-12 text-center text-gray-400 text-xs font-bold flex items-center justify-center gap-2">
              <Loader2 size={16} className="animate-spin" /> Carregando registros...
            </div>
          ) : filteredList.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-xs">
              Nenhum registro encontrado nesta seção.
            </div>
          ) : (
            filteredList.slice(0, 80).map((item: any) => {
              let title = "";
              let subtitle = "";
              let rightVal = "";

              if (section === "vendas") {
                title = `#${item.id.slice(0, 8).toUpperCase()} — ${item.customerName}`;
                subtitle = `${new Date(item.createdAt).toLocaleString("pt-BR")} • ${item.paymentMethod} • ${item.items.length} item(ns) • Status: ${item.status}`;
                rightVal = `R$ ${fmtMoney(item.total)}`;
              } else if (section === "transacoes") {
                title = item.title;
                subtitle = `${item.subtitle} • Status: ${item.status}`;
                rightVal = `${item.amount < 0 ? "- " : "+ "}R$ ${fmtMoney(Math.abs(item.amount))}`;
              } else if (section === "fechamentos") {
                title = `CX ${String(item.cashier).padStart(2, "0")} — ${item.operator}`;
                subtitle = `${item.date} • Esperado: R$ ${fmtMoney(item.expected)}`;
                rightVal = `R$ ${fmtMoney(item.counted)}`;
              } else if (section === "produtos") {
                title = item.name;
                subtitle = `EAN: ${item.barcode || "---"} • NCM: ${item.ncm || "---"} • Estoque: ${item.stock} ${item.unit || "UN"}`;
                rightVal = `R$ ${fmtMoney(Number(item.price || 0))}`;
              } else if (section === "clientes") {
                title = item.name;
                subtitle = `${item.customerType} • Doc: ${item.document || "---"} • Tel: ${item.phone || "---"}`;
                rightVal = `Compras: R$ ${fmtMoney(Number(item.totalBought || 0))}`;
              } else if (section === "fornecedores") {
                title = item.name;
                subtitle = `CNPJ: ${item.document || "---"} • ${item.phone || item.email || "---"}`;
                rightVal = item.status || "ACTIVE";
              } else if (section === "avarias") {
                title = `${item.product} (-${item.qty} ${item.unit})`;
                subtitle = `${item.dateFormatted} • ${item.reason}`;
                rightVal = item.receiptCode || "";
              } else {
                title = `${item.orderNumber || `#${item.id.slice(0, 8)}`} — ${item.customer?.name || item.customerName || "Cliente"}`;
                subtitle = `${new Date(item.createdAt).toLocaleDateString("pt-BR")} • ${item.status}`;
                rightVal = `R$ ${fmtMoney(Number(item.total || 0))}`;
              }

              const isChecked = selectedIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className={`border rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                    isChecked
                      ? "bg-blue-50/70 border-blue-300"
                      : "bg-gray-50/70 hover:bg-blue-50/40 border-gray-200"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={(e) => {
                      setSelectedIds((prev) =>
                        e.target.checked
                          ? [...prev, item.id]
                          : prev.filter((id) => id !== item.id)
                      );
                    }}
                    className="rounded text-blue-600 cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black text-gray-900 truncate">{title}</div>
                    <div className="text-[11px] text-gray-500 truncate">{subtitle}</div>
                  </div>
                  {rightVal && (
                    <div className="text-xs font-mono font-black text-gray-800 shrink-0">
                      {rightVal}
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {section === "transacoes" && (item.status === "PAID" || item.status === "RECEIVED") && (
                      <button
                        type="button"
                        onClick={async () => {
                          await reopenFinanceTransaction(item.id);
                          await loadSection("transacoes");
                          notifyRefresh();
                        }}
                        className="px-2 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        title="Reabrir / Estornar baixa"
                      >
                        <RotateCcw size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEditRow(item)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                        mode === "edit"
                          ? "bg-blue-600 hover:bg-blue-700 text-white border-blue-600"
                          : "bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200"
                      }`}
                    >
                      <Pencil size={12} /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(item)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                        mode === "delete"
                          ? "bg-red-600 hover:bg-red-700 text-white border-red-600"
                          : "bg-red-50 hover:bg-red-100 text-red-700 border-red-200"
                      }`}
                    >
                      <Trash2 size={12} /> Excluir
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {saleEdit && (
        <SaleEditModal
          sale={saleEdit}
          customers={saleCustomers}
          products={saleProducts}
          onClose={() => setSaleEdit(null)}
          onSaved={async () => {
            await loadSection("vendas");
            notifyRefresh();
          }}
        />
      )}

      {saleDel && (
        <SaleDeleteCancelModal
          sale={saleDel}
          initialMode="DELETE"
          onClose={() => setSaleDel(null)}
          onDone={async () => {
            await loadSection("vendas");
            notifyRefresh();
          }}
        />
      )}

      {bulkSaleEdit && (
        <BulkSalesEditModal
          selectedSales={sales.filter((s) => selectedIds.includes(s.id))}
          customers={saleCustomers}
          onClose={() => setBulkSaleEdit(false)}
          onSaved={async () => {
            setSelectedIds([]);
            await loadSection("vendas");
            notifyRefresh();
          }}
        />
      )}

      {bulkSaleAction && (
        <BulkSalesActionModal
          selectedSales={sales.filter((s) => selectedIds.includes(s.id))}
          initialMode={bulkSaleAction}
          onClose={() => setBulkSaleAction(null)}
          onDone={async () => {
            setSelectedIds([]);
            await loadSection("vendas");
            notifyRefresh();
          }}
        />
      )}
    </div>
  );
}

