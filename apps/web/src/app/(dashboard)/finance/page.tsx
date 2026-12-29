"use client";

import { useState, useEffect } from "react";
import {
  Wallet,
  Plus,
  X,
  DollarSign,
  BarChart2,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Receipt,
  Download,
  Landmark,
  Briefcase,
  Pencil,
  Trash2,
  RotateCcw,
  Printer,
} from "lucide-react";
import { RealReconciliationPanel } from "./_components/RealReconciliationPanel";
import { ChartOfAccountsView } from "./_components/ChartOfAccountsView";
import { FolderTree } from "lucide-react";
import {
  getFinanceData,
  createFinanceTransaction,
  updateFinanceTransaction,
  updateFinanceTransactionStatus,
  batchSettleFinanceTransactions,
  reopenFinanceTransaction,
  deleteFinanceTransaction,
  updateCashRegisterClosing,
  deleteCashRegisterClosing,
  getEmployeeCrediarioData,
  settleEmployeeCrediario,
} from "@/actions/finance";
import {
  getSaleByIdAdmin,
  cancelOrDeleteSaleAdmin,
  SaleAdminRecord,
} from "@/actions/salesAdmin";
import { SaleEditModal, SaleDeleteCancelModal } from "@/components/SaleAdminModals";

// ─── Types ───────────────────────────────────────
type TabKey = "cashflow" | "reconciliation" | "closings" | "payable" | "receivable" | "crediario" | "chart-of-accounts";

interface Transaction {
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
  saleId?: string;
}

interface CashClosing {
  id: string;
  date: string;
  cashier: number;
  operator: string;
  totalSales: number;
  money: number;
  pix: number;
  credit: number;
  debit: number;
  withdrawals: number;
  initialValue?: number;
  expected: number;
  counted: number;
  rawStatus?: "OPEN" | "CLOSED";
  status: "OK" | "DIFF";
}

interface Payable {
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

interface Receivable {
  id: string;
  desc: string;
  customer: string;
  due: string;
  dueDate: string;
  amount: number;
  status: "PENDING" | "RECEIVED" | "OVERDUE";
  category?: string;
  paymentMethod?: string;
  daysLeft: number;
}

function addDaysIso(offset: number): { iso: string; br: string } {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return { iso: `${y}-${m}-${day}`, br: `${day}/${m}/${y}` };
}

function fmt(v: number) {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    PAID: "text-emerald-700 bg-emerald-50 border-emerald-200",
    PENDING: "text-amber-700 bg-amber-50 border-amber-200",
    OVERDUE: "text-red-700 bg-red-50 border-red-200",
    OK: "text-emerald-700 bg-emerald-50 border-emerald-200",
    DIFF: "text-red-700 bg-red-50 border-red-200",
    RECEIVED: "text-emerald-700 bg-emerald-50 border-emerald-200",
  };
  const labels: Record<string, string> = {
    PAID: "Pago",
    PENDING: "Pendente",
    OVERDUE: "Vencido",
    OK: "Conferido",
    DIFF: "Divergência",
    RECEIVED: "Recebido",
  };
  return (
    <span
      className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
        map[status] || "text-gray-600 bg-gray-100 border-gray-200"
      }`}
    >
      {labels[status] || status}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────
export default function FinancePage() {
  const [tab, setTab] = useState<TabKey>("cashflow");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [payables, setPayables] = useState<Payable[]>([]);
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [closings, setClosings] = useState<CashClosing[]>([]);
  const [crediarioEmployees, setCrediarioEmployees] = useState<any[]>([]);
  const [crediarioSummary, setCrediarioSummary] = useState({ totalOpen: 0, totalSettled: 0, employeesWithDebt: 0 });
  const [activeCrediarioEmp, setActiveCrediarioEmp] = useState<any | null>(null);
  const [selectedCrediarioTxIds, setSelectedCrediarioTxIds] = useState<string[]>([]);
  const [settlementMethod, setSettlementMethod] = useState<"FOLHA" | "DINHEIRO" | "PIX" | "CARTAO">("FOLHA");
  const [settlingCrediario, setSettlingCrediario] = useState(false);
  const [lastCrediarioReceipt, setLastCrediarioReceipt] = useState<{
    customerName: string;
    method: string;
    totalPaid: number;
    entries: Array<{ description: string; date: string; amount: number }>;
    paidAt: string;
  } | null>(null);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [showNewCatInput, setShowNewCatInput] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("CYBERTECH_FINANCE_CUSTOM_CATEGORIES") || "[]");
      if (Array.isArray(saved)) setCustomCategories(saved.filter((x) => typeof x === "string" && x.trim()));
    } catch {}
  }, []);

  // Filtro de Data Definida pelo Usuário (De / Até) para A Pagar e A Receber
  const [payableStart, setPayableStart] = useState<string>(addDaysIso(0).iso);
  const [payableEnd, setPayableEnd] = useState<string>(addDaysIso(3).iso);
  const [receivableStart, setReceivableStart] = useState<string>(addDaysIso(0).iso);
  const [receivableEnd, setReceivableEnd] = useState<string>(addDaysIso(3).iso);

  // New transaction modal
  const [isOpen, setIsOpen] = useState(false);
  const [desc, setDesc] = useState("");
  const [provider, setProvider] = useState("");
  const [cat, setCat] = useState("Vendas");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(addDaysIso(0).iso);
  const [type, setType] = useState<"INFLOW" | "OUTFLOW" | "PAYABLE" | "RECEIVABLE">("INFLOW");
  const [txPaymentMethod, setTxPaymentMethod] = useState("PIX");
  const [recurrenceMode, setRecurrenceMode] = useState<"SINGLE" | "FIXED" | "INSTALLMENTS">("SINGLE");
  const [recurrenceCount, setRecurrenceCount] = useState("6");
  const [submitting, setSubmitting] = useState(false);

  // Modal de Baixa / Pagamento
  const [settleModal, setSettleModal] = useState<{
    ids: string[];
    title: string;
    totalAmount: number;
    status: "PAID" | "RECEIVED";
    paymentDate: string;
    paymentMethod: string;
    interestOrFine: string;
    discount: string;
    saving: boolean;
  } | null>(null);

  // Edit transaction state
  const [editingTx, setEditingTx] = useState<{
    id: string;
    type: "INFLOW" | "OUTFLOW" | "PAYABLE" | "RECEIVABLE";
    description: string;
    provider: string;
    category: string;
    paymentMethod: string;
    amount: string;
    dueDate: string;
    status: "PENDING" | "PAID" | "RECEIVED" | "OVERDUE";
  } | null>(null);
  const [savingEditTx, setSavingEditTx] = useState(false);

  // Edit closing state
  const [editingClosing, setEditingClosing] = useState<{
    id: string;
    operator: string;
    initialValue: string;
    expectedValue: string;
    finalValue: string;
    status: "OPEN" | "CLOSED";
  } | null>(null);
  const [savingClosing, setSavingClosing] = useState(false);

  // Linked sale edit/delete modals
  const [saleModalData, setSaleModalData] = useState<{
    mode: "edit" | "delete";
    sale: SaleAdminRecord;
    customers: any[];
    products: any[];
  } | null>(null);
  const [selectedCashflowIds, setSelectedCashflowIds] = useState<string[]>([]);
  const [selectedPayableIds, setSelectedPayableIds] = useState<string[]>([]);
  const [selectedReceivableIds, setSelectedReceivableIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search).get("tab");
      if (p === "crediario") setTab("crediario");
    }
    loadFinance();
    const onUpdated = () => {
      loadFinance();
    };
    window.addEventListener("erp-data-updated", onUpdated);
    return () => window.removeEventListener("erp-data-updated", onUpdated);
  }, []);

  async function loadFinance() {
    setLoading(true);
    try {
      const [res, credRes] = await Promise.all([getFinanceData(), getEmployeeCrediarioData()]);
      if (res.success) {
        setTransactions(res.transactions || []);
        setPayables(res.payables || []);
        setReceivables(res.receivables || []);
        setClosings(res.closings || []);
      }
      if (credRes.success) {
        setCrediarioEmployees(credRes.employees || []);
        setCrediarioSummary(credRes.summary || { totalOpen: 0, totalSettled: 0, employeesWithDebt: 0 });
        if (activeCrediarioEmp) {
          const updatedEmp = (credRes.employees || []).find((e: any) => e.id === activeCrediarioEmp.id);
          setActiveCrediarioEmp(updatedEmp || null);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  const openCrediarioModal = (emp: any) => {
    setActiveCrediarioEmp(emp);
    const pendingIds = (emp.entries || [])
      .filter((e: any) => e.status !== "RECEIVED")
      .map((e: any) => e.transactionId);
    setSelectedCrediarioTxIds(pendingIds);
  };

  const printCrediarioReceipt = (receipt: {
    customerName: string;
    method: string;
    totalPaid: number;
    entries: Array<{ description: string; date: string; amount: number }>;
    paidAt: string;
  }) => {
    const methodLabel =
      receipt.method === "FOLHA"
        ? "Desconto em Folha"
        : receipt.method === "CARTAO"
        ? "Cartão"
        : receipt.method === "PIX"
        ? "PIX"
        : "Dinheiro";
    const rowsHtml = receipt.entries
      .map(
        (en) => `
        <tr>
          <td style="padding:2px 0;font-size:10px;">${en.description || "Compra Crediário"}<br/><span style="font-size:9px;">${en.date}</span></td>
          <td style="padding:2px 0;font-size:10px;text-align:right;font-weight:900;">R$ ${fmt(en.amount)}</td>
        </tr>`
      )
      .join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cupom de Baixa de Crediário</title>
<style>
@page{size:80mm auto;margin:0}
*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;color:#000!important}
body{font-family:'Courier New',monospace;font-size:11px;font-weight:700;width:80mm;padding:4mm 3mm;margin:0;background:#fff;line-height:1.3}
.center{text-align:center}
.sep{border-top:1px dashed #000;margin:6px 0}
.sep-solid{border-top:1px solid #000;margin:6px 0}
table{width:100%;border-collapse:collapse}
</style>
</head><body>
<div class="center" style="font-size:13px;font-weight:900;">EMPÓRIO AGROBELÉM</div>
<div class="center" style="font-size:10px;">COMPROVANTE DE BAIXA DE CREDIÁRIO</div>
<div class="sep-solid"></div>
<div><strong>Cliente/Func.:</strong> ${receipt.customerName}</div>
<div><strong>Data da Baixa:</strong> ${receipt.paidAt}</div>
<div><strong>Forma Pagto:</strong> ${methodLabel}</div>
<div class="sep"></div>
<table>
  <thead><tr><th style="text-align:left;font-size:9.5px;border-bottom:1px solid #000;">LANÇAMENTO</th><th style="text-align:right;font-size:9.5px;border-bottom:1px solid #000;">VALOR</th></tr></thead>
  <tbody>${rowsHtml}</tbody>
</table>
<div class="sep-solid"></div>
<div style="display:flex;justify-content:space-between;font-size:13px;font-weight:900;">
  <span>TOTAL PAGO:</span>
  <span>R$ ${fmt(receipt.totalPaid)}</span>
</div>
<div class="sep"></div>
<div style="margin-top:14mm;border-top:1px solid #000;padding-top:3px;" class="center">
  Assinatura do Cliente / Responsável
</div>
<div class="center" style="font-size:9px;margin-top:6px;">Documento não fiscal · Recibo de quitação</div>
<div style="height:6mm"></div>
</body></html>`;
    const win = window.open("", "_blank", "width=360,height=600");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      setTimeout(() => {
        win.focus();
        win.print();
      }, 250);
    }
  };

  const handleSettleCrediario = async () => {
    if (!activeCrediarioEmp || selectedCrediarioTxIds.length === 0) return;
    const settledEntries = (activeCrediarioEmp.entries || []).filter((e: any) =>
      selectedCrediarioTxIds.includes(e.transactionId)
    );
    const totalPaid = settledEntries.reduce((a: number, b: any) => a + Number(b.amount || 0), 0);
    setSettlingCrediario(true);
    const res = await settleEmployeeCrediario({
      customerId: activeCrediarioEmp.id,
      transactionIds: selectedCrediarioTxIds,
      settlementMethod,
    });
    setSettlingCrediario(false);
    if (!res.success) {
      alert(res.error || "Erro ao quitar crediário");
      return;
    }
    const receipt = {
      customerName: activeCrediarioEmp.name,
      method: settlementMethod,
      totalPaid,
      entries: settledEntries.map((e: any) => ({
        description: e.description || "Compra no Crediário",
        date: e.date ? new Date(e.date).toLocaleDateString("pt-BR") : "",
        amount: Number(e.amount || 0),
      })),
      paidAt: new Date().toLocaleString("pt-BR"),
    };
    setLastCrediarioReceipt(receipt);
    printCrediarioReceipt(receipt);
    await loadFinance();
    setSelectedCrediarioTxIds([]);
  };

  const openQuickExpenseModal = () => {
    setType("PAYABLE");
    setCat("Despesas Fixas");
    setDesc("");
    setProvider("");
    setAmount("");
    setDueDate(addDaysIso(0).iso);
    setRecurrenceMode("SINGLE");
    setRecurrenceCount("6");
    setTxPaymentMethod("PIX");
    setIsOpen(true);
  };

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc || !amount) return;
    setSubmitting(true);
    const res = await createFinanceTransaction({
      type,
      description: desc,
      category: cat,
      amount: parseFloat(amount),
      dueDate,
      provider: provider.trim() || undefined,
      paymentMethod: type === "INFLOW" || type === "OUTFLOW" ? txPaymentMethod : undefined,
      recurrenceMode: type === "PAYABLE" || type === "RECEIVABLE" ? recurrenceMode : "SINGLE",
      recurrenceCount:
        (type === "PAYABLE" || type === "RECEIVABLE") && recurrenceMode !== "SINGLE"
          ? parseInt(recurrenceCount, 10) || 1
          : 1,
    });
    setSubmitting(false);

    if (res.success) {
      setDesc("");
      setProvider("");
      setAmount("");
      setRecurrenceMode("SINGLE");
      setIsOpen(false);
      await loadFinance();
    } else {
      alert(res.error || "Erro ao salvar lançamento.");
    }
  };

  const openSettlePayableModal = (p: Payable) => {
    setSettleModal({
      ids: [p.id],
      title: p.desc,
      totalAmount: p.amount,
      status: "PAID",
      paymentDate: addDaysIso(0).iso,
      paymentMethod: p.paymentMethod || "PIX",
      interestOrFine: "0",
      discount: "0",
      saving: false,
    });
  };

  const handleConfirmSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleModal || settleModal.ids.length === 0) return;
    setSettleModal((prev) => (prev ? { ...prev, saving: true } : null));

    let res: { success: boolean; error?: string };
    if (settleModal.ids.length === 1) {
      res = await updateFinanceTransactionStatus({
        id: settleModal.ids[0],
        status: settleModal.status,
        paymentDate: settleModal.paymentDate,
        paymentMethod: settleModal.paymentMethod,
        interestOrFine: parseFloat(settleModal.interestOrFine) || 0,
        discount: parseFloat(settleModal.discount) || 0,
      });
    } else {
      res = await batchSettleFinanceTransactions({
        ids: settleModal.ids,
        status: settleModal.status,
        paymentDate: settleModal.paymentDate,
        paymentMethod: settleModal.paymentMethod,
      });
    }

    if (!res.success) {
      alert(res.error || "Erro ao confirmar baixa.");
      setSettleModal((prev) => (prev ? { ...prev, saving: false } : null));
      return;
    }

    setSettleModal(null);
    setSelectedPayableIds([]);
    await loadFinance();
  };

  const markReceivableReceived = async (id: string) => {
    await updateFinanceTransactionStatus({ id, status: "RECEIVED" });
    await loadFinance();
  };

  const handleReopenTx = async (id: string) => {
    if (!confirm("Estornar baixa e voltar este título para PENDENTE?")) return;
    const res = await reopenFinanceTransaction(id);
    if (!res.success) alert(res.error || "Erro ao reabrir título.");
    await loadFinance();
  };

  const handleDeleteTx = async (id: string, label: string) => {
    if (!confirm(`Excluir definitivamente "${label}"? Essa ação não pode ser desfeita.`)) return;
    const res = await deleteFinanceTransaction(id);
    if (!res.success) alert(res.error || "Erro ao excluir lançamento.");
    await loadFinance();
  };

  const handleSaveEditTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    setSavingEditTx(true);
    const res = await updateFinanceTransaction({
      id: editingTx.id,
      type: editingTx.type,
      description: editingTx.description,
      provider: editingTx.provider,
      category: editingTx.category,
      paymentMethod: editingTx.paymentMethod,
      amount: parseFloat(editingTx.amount),
      dueDate: editingTx.dueDate,
      status: editingTx.status,
    });
    setSavingEditTx(false);
    if (!res.success) {
      alert(res.error || "Erro ao atualizar lançamento.");
      return;
    }
    setEditingTx(null);
    await loadFinance();
  };

  const handleSaveClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClosing) return;
    setSavingClosing(true);
    const res = await updateCashRegisterClosing({
      id: editingClosing.id,
      initialValue: parseFloat(editingClosing.initialValue || "0"),
      expectedValue: parseFloat(editingClosing.expectedValue || "0"),
      finalValue: parseFloat(editingClosing.finalValue || "0"),
      status: editingClosing.status,
    });
    setSavingClosing(false);
    if (!res.success) {
      alert(res.error || "Erro ao atualizar fechamento.");
      return;
    }
    setEditingClosing(null);
    await loadFinance();
  };

  const handleDeleteClosing = async (id: string, op: string) => {
    if (!confirm(`Excluir fechamento de caixa de "${op}"? As vendas permanecerão no histórico sem vínculo a este caixa.`)) return;
    const res = await deleteCashRegisterClosing(id);
    if (!res.success) alert(res.error || "Erro ao excluir fechamento.");
    await loadFinance();
  };

  const openLinkedSaleModal = async (saleId: string, mode: "edit" | "delete") => {
    const res = await getSaleByIdAdmin(saleId);
    if (!res.success || !res.sale) {
      alert(res.error || "Venda não encontrada.");
      return;
    }
    setSaleModalData({
      mode,
      sale: res.sale,
      customers: res.customers || [],
      products: res.products || [],
    });
  };

  const handleBulkDeleteCashflow = async () => {
    if (selectedCashflowIds.length === 0) return;
    if (!confirm(`Excluir definitivamente ${selectedCashflowIds.length} lançamento(s) marcado(s)? Se houver vendas do PDV marcadas, os itens serão devolvidos ao estoque.`)) return;
    setBulkBusy(true);
    let ok = 0;
    const errs: string[] = [];
    for (const id of selectedCashflowIds) {
      if (id.startsWith("sale-")) {
        const res = await cancelOrDeleteSaleAdmin({
          saleId: id.replace(/^sale-/, ""),
          mode: "DELETE",
          reason: "Exclusão em lote pelo Fluxo de Caixa",
        });
        if (res.success) ok++;
        else errs.push(res.error || id);
      } else {
        const res = await deleteFinanceTransaction(id);
        if (res.success) ok++;
        else errs.push(res.error || id);
      }
    }
    setBulkBusy(false);
    setSelectedCashflowIds([]);
    if (errs.length > 0) alert(`${ok} excluído(s). Avisos/erros:\n${errs.join("\n")}`);
    await loadFinance();
  };

  const handleBulkPayables = async (action: "PAID" | "PENDING" | "DELETE") => {
    if (selectedPayableIds.length === 0) return;
    if (action === "PAID") {
      const selected = payables.filter((p) => selectedPayableIds.includes(p.id));
      const total = selected.reduce((acc, p) => acc + p.amount, 0);
      setSettleModal({
        ids: selectedPayableIds,
        title: `${selectedPayableIds.length} conta(s) selecionada(s)`,
        totalAmount: total,
        status: "PAID",
        paymentDate: addDaysIso(0).iso,
        paymentMethod: "PIX",
        interestOrFine: "0",
        discount: "0",
        saving: false,
      });
      return;
    }
    const verb = action === "PENDING" ? "reabrir" : "excluir";
    if (!confirm(`Confirmar ${verb} ${selectedPayableIds.length} conta(s) a pagar marcada(s)?`)) return;
    setBulkBusy(true);
    for (const id of selectedPayableIds) {
      if (action === "PENDING") await reopenFinanceTransaction(id);
      else await deleteFinanceTransaction(id);
    }
    setBulkBusy(false);
    setSelectedPayableIds([]);
    await loadFinance();
  };

  const handleBulkReceivables = async (action: "RECEIVED" | "PENDING" | "DELETE") => {
    if (selectedReceivableIds.length === 0) return;
    const verb = action === "RECEIVED" ? "confirmar recebimento de" : action === "PENDING" ? "reabrir" : "excluir";
    if (!confirm(`Confirmar ${verb} ${selectedReceivableIds.length} conta(s) a receber marcada(s)?`)) return;
    setBulkBusy(true);
    for (const id of selectedReceivableIds) {
      if (action === "RECEIVED") await updateFinanceTransactionStatus({ id, status: "RECEIVED" });
      else if (action === "PENDING") await reopenFinanceTransaction(id);
      else await deleteFinanceTransaction(id);
    }
    setBulkBusy(false);
    setSelectedReceivableIds([]);
    await loadFinance();
  };

  const handleExportCsv = () => {
    const header = "Data;Descricao;Categoria;Status;Valor\n";
    const rows = transactions
      .map((t) => `"${t.date}";"${t.desc}";"${t.cat}";"${t.status}";${t.amount.toFixed(2).replace(".", ",")}`)
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fluxo_caixa_${addDaysIso(0).iso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // KPIs
  const inflow = transactions.filter((t) => t.amount > 0).reduce((a, t) => a + t.amount, 0);
  const outflow = Math.abs(transactions.filter((t) => t.amount < 0).reduce((a, t) => a + t.amount, 0));
  const balance = inflow - outflow;
  const todayBr = addDaysIso(0).br;
  const todaySales = transactions
    .filter((t) => t.date === todayBr && t.amount > 0)
    .reduce((a, t) => a + t.amount, 0);

  // Cálculos de A Pagar filtrados pela data definida pelo usuário
  const openPayables = payables.filter((p) => p.status !== "PAID");
  const filteredPayablesByDate = openPayables.filter((p) => {
    const afterStart = !payableStart || p.dueDate >= payableStart;
    const beforeEnd = !payableEnd || p.dueDate <= payableEnd;
    return afterStart && beforeEnd;
  });
  const displayedPayableAmount = filteredPayablesByDate.reduce((a, p) => a + p.amount, 0);

  // Cálculos de A Receber filtrados pela data definida pelo usuário
  const openReceivables = receivables.filter((r) => r.status !== "RECEIVED");
  const filteredReceivablesByDate = openReceivables.filter((r) => {
    const afterStart = !receivableStart || r.dueDate >= receivableStart;
    const beforeEnd = !receivableEnd || r.dueDate <= receivableEnd;
    return afterStart && beforeEnd;
  });
  const displayedReceivableAmount = filteredReceivablesByDate.reduce((a, r) => a + r.amount, 0);

  const tabs: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: "cashflow", label: "Fluxo de Caixa", icon: <BarChart2 size={16} /> },
    { key: "reconciliation", label: "Conciliação & Mês", icon: <Landmark size={16} /> },
    { key: "closings", label: "Fechamentos PDV", icon: <Receipt size={16} /> },
    { key: "payable", label: `Contas a Pagar (${openPayables.length})`, icon: <TrendingDown size={16} /> },
    { key: "receivable", label: `Contas a Receber (${openReceivables.length})`, icon: <TrendingUp size={16} /> },
    { key: "crediario", label: `Crediário Funcionários (${crediarioSummary.employeesWithDebt})`, icon: <Briefcase size={16} /> },
    { key: "chart-of-accounts", label: "Plano de Contas", icon: <FolderTree size={16} /> },
  ];

  return (
    <div className="w-full flex flex-col gap-5 select-none pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight">Financeiro Integrado</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Conectado ao banco de dados — fluxo de caixa, vendas PDV, fechamentos e contas a pagar/receber
          </p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <a
            href="/reports"
            className="bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 px-4 py-2 rounded-xl font-bold flex items-center gap-2 transition-colors text-sm shadow-xs"
          >
            <BarChart2 size={16} /> Relatórios Financeiros
          </a>
          <button
            onClick={handleExportCsv}
            className="bg-gray-50 border border-gray-200 text-gray-700 hover:bg-gray-100 px-4 py-2 rounded-xl font-bold flex items-center gap-2 transition-colors text-sm shadow-sm cursor-pointer"
          >
            <Download size={16} /> Exportar (.CSV)
          </button>
          <button
            onClick={openQuickExpenseModal}
            className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-xl font-bold flex items-center gap-2 transition-all shadow-md shadow-amber-500/20 active:scale-95 text-sm cursor-pointer"
          >
            <Plus size={16} /> Lançar Despesa / Conta
          </button>
          <button
            onClick={() => setIsOpen(true)}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl font-bold flex items-center gap-2 transition-all shadow-md shadow-blue-500/20 active:scale-95 text-sm cursor-pointer"
          >
            <Plus size={16} /> Novo Lançamento
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Entradas / Vendas Hoje */}
        <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center border bg-emerald-50 text-emerald-600 border-emerald-100">
                <DollarSign size={20} />
              </div>
              <span className="text-gray-500 text-xs font-bold">Entradas / Vendas Hoje</span>
            </div>
            <div className="text-2xl font-black font-mono text-emerald-600">
              R$ {fmt(Math.abs(todaySales))}
            </div>
          </div>
          <div className="text-gray-400 text-xs mt-2 font-medium">
            Sincronizado com o PDV e Caixa
          </div>
        </div>

        {/* Card 2: Saldo do Mês */}
        <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                  balance >= 0
                    ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                    : "bg-red-50 text-red-600 border-red-100"
                }`}
              >
                <Wallet size={20} />
              </div>
              <span className="text-gray-500 text-xs font-bold">Saldo Realizado</span>
            </div>
            <div
              className={`text-2xl font-black font-mono ${
                balance >= 0 ? "text-emerald-600" : "text-red-600"
              }`}
            >
              R$ {fmt(Math.abs(balance))}
            </div>
          </div>
          <div className="text-gray-400 text-xs mt-2 font-medium">Entradas - Saídas realizadas</div>
        </div>

        {/* Card 3: A Pagar (Filtro por Data Definida pelo Usuário) */}
        <div
          onClick={() => setTab("payable")}
          className="bg-white rounded-2xl p-4 border border-red-200/80 hover:border-red-400 shadow-sm transition-all cursor-pointer flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center border bg-red-50 text-red-600 border-red-100 shrink-0">
                  <TrendingDown size={18} />
                </div>
                <div>
                  <span className="text-gray-800 text-xs font-black block leading-tight">A Pagar</span>
                  <span className="text-[10px] font-bold text-red-600">
                    {filteredPayablesByDate.length} título(s) no período
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPayableStart("");
                  setPayableEnd("");
                }}
                className="text-[10px] font-bold text-gray-500 hover:text-red-600 bg-gray-100 hover:bg-red-50 px-2 py-0.5 rounded-md border border-gray-200 transition-colors cursor-pointer"
                title="Mostrar todos os títulos em aberto"
              >
                Ver Tudo
              </button>
            </div>

            <div className="text-2xl font-black font-mono text-red-600 my-1">
              R$ {fmt(displayedPayableAmount)}
            </div>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-2 pt-2 border-t border-gray-100 grid grid-cols-2 gap-1.5"
          >
            <div>
              <label className="block text-[9px] font-black text-gray-400 uppercase mb-0.5">De (Início)</label>
              <input
                type="date"
                value={payableStart}
                onChange={(e) => setPayableStart(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-red-500 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-gray-800 outline-none"
              />
            </div>
            <div>
              <label className="block text-[9px] font-black text-gray-400 uppercase mb-0.5">Até (Fim)</label>
              <input
                type="date"
                value={payableEnd}
                onChange={(e) => setPayableEnd(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-red-500 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-gray-800 outline-none"
              />
            </div>
          </div>
        </div>

        {/* Card 4: A Receber (Filtro por Data Definida pelo Usuário) */}
        <div
          onClick={() => setTab("receivable")}
          className="bg-white rounded-2xl p-4 border border-blue-200/80 hover:border-blue-400 shadow-sm transition-all cursor-pointer flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center border bg-blue-50 text-blue-600 border-blue-100 shrink-0">
                  <TrendingUp size={18} />
                </div>
                <div>
                  <span className="text-gray-800 text-xs font-black block leading-tight">A Receber</span>
                  <span className="text-[10px] font-bold text-blue-600">
                    {filteredReceivablesByDate.length} título(s) no período
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setReceivableStart("");
                  setReceivableEnd("");
                }}
                className="text-[10px] font-bold text-gray-500 hover:text-blue-600 bg-gray-100 hover:bg-blue-50 px-2 py-0.5 rounded-md border border-gray-200 transition-colors cursor-pointer"
                title="Mostrar todos os recebíveis em aberto"
              >
                Ver Tudo
              </button>
            </div>

            <div className="text-2xl font-black font-mono text-blue-600 my-1">
              R$ {fmt(displayedReceivableAmount)}
            </div>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-2 pt-2 border-t border-gray-100 grid grid-cols-2 gap-1.5"
          >
            <div>
              <label className="block text-[9px] font-black text-gray-400 uppercase mb-0.5">De (Início)</label>
              <input
                type="date"
                value={receivableStart}
                onChange={(e) => setReceivableStart(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-gray-800 outline-none"
              />
            </div>
            <div>
              <label className="block text-[9px] font-black text-gray-400 uppercase mb-0.5">Até (Fim)</label>
              <input
                type="date"
                value={receivableEnd}
                onChange={(e) => setReceivableEnd(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-gray-800 outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex-1 flex flex-col min-h-0">
        <div className="flex border-b border-gray-200 bg-gray-50/70 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-6 py-3.5 text-xs font-bold transition-all border-b-2 whitespace-nowrap cursor-pointer ${
                tab === t.key
                  ? "border-blue-600 text-blue-600 bg-white"
                  : "border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-100/50"
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {/* ── Tab: Fluxo de Caixa ── */}
        {tab === "cashflow" && (
          <div className="flex-1 flex flex-col min-h-0">
            {selectedCashflowIds.length > 0 && (
              <div className="px-6 py-2.5 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                <span className="font-black text-blue-900">
                  {selectedCashflowIds.length} movimentação(ões) marcada(s)
                </span>
                <div className="flex items-center gap-2">
                  {selectedCashflowIds.length === 1 && (() => {
                    const row = transactions.find((t) => t.id === selectedCashflowIds[0]);
                    if (!row) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (row.isSale && row.saleId) {
                            openLinkedSaleModal(row.saleId, "edit");
                          } else {
                            setEditingTx({
                              id: row.id,
                              type: row.rawType || (row.amount < 0 ? "OUTFLOW" : "INFLOW"),
                              description: row.desc,
                              provider: row.provider || "",
                              category: row.cat || "Outros",
                              paymentMethod: row.method || "",
                              amount: Math.abs(row.amount).toFixed(2),
                              dueDate: row.dueDateIso || addDaysIso(0).iso,
                              status: (row.rawStatus as any) || row.status || "PAID",
                            });
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil size={12} /> Editar Marcada
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={handleBulkDeleteCashflow}
                    className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={12} /> Excluir Marcadas ({selectedCashflowIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCashflowIds([])}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-300 text-gray-700 font-bold cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-auto min-h-0">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={
                          transactions.length > 0 &&
                          transactions.every((t) => selectedCashflowIds.includes(t.id))
                        }
                        onChange={(e) =>
                          setSelectedCashflowIds(e.target.checked ? transactions.map((t) => t.id) : [])
                        }
                        className="rounded text-blue-600 cursor-pointer"
                      />
                    </th>
                    {["Data", "Descrição", "Categoria", "Status", "Valor", "Ações"].map((h) => (
                      <th
                        key={h}
                        className="px-6 py-3 font-bold uppercase tracking-wider text-[11px] text-right first:text-left"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-gray-400 font-bold">
                        Carregando movimentações financeiras...
                      </td>
                    </tr>
                  ) : transactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-gray-400">
                        Nenhuma movimentação registrada.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((t) => {
                      const isChecked = selectedCashflowIds.includes(t.id);
                      return (
                      <tr key={t.id} className={`hover:bg-blue-50/40 transition-colors ${isChecked ? "bg-blue-50/60" : ""}`}>
                        <td className="px-4 py-3.5 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) =>
                              setSelectedCashflowIds((prev) =>
                                e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                              )
                            }
                            className="rounded text-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-6 py-3.5 text-gray-500 font-mono text-xs">{t.date}</td>
                        <td className="px-6 py-3.5 font-bold text-gray-900">{t.desc}</td>
                        <td className="px-6 py-3.5 text-right">
                          <span className="bg-gray-100 text-gray-700 px-2.5 py-1 rounded-lg text-xs font-semibold">
                            {t.cat}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <StatusBadge status={t.status} />
                        </td>
                        <td
                          className={`px-6 py-3.5 text-right font-black text-base font-mono ${
                            t.amount < 0 ? "text-red-600" : "text-emerald-600"
                          }`}
                        >
                          {t.amount < 0 ? "- " : "+ "}R$ {fmt(Math.abs(t.amount))}
                        </td>
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {t.isSale && t.saleId ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openLinkedSaleModal(t.saleId!, "edit")}
                                  className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="Editar venda vinculada"
                                >
                                  <Pencil size={11} /> Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openLinkedSaleModal(t.saleId!, "delete")}
                                  className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="Cancelar / Excluir venda"
                                >
                                  <Trash2 size={11} /> Excluir
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingTx({
                                      id: t.id,
                                      type: t.rawType || (t.amount < 0 ? "OUTFLOW" : "INFLOW"),
                                      description: t.desc,
                                      provider: t.provider || "",
                                      category: t.cat || "Outros",
                                      paymentMethod: t.method || "",
                                      amount: Math.abs(t.amount).toFixed(2),
                                      dueDate: t.dueDateIso || addDaysIso(0).iso,
                                      status: (t.rawStatus as any) || t.status || "PAID",
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="Editar lançamento"
                                >
                                  <Pencil size={11} /> Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTx(t.id, t.desc)}
                                  className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="Excluir lançamento"
                                >
                                  <Trash2 size={11} /> Excluir
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab: Conciliação Bancária & Conferência Mensal ── */}
        {tab === "reconciliation" && (
          <RealReconciliationPanel
            transactions={transactions}
            payables={payables}
            onRefresh={loadFinance}
          />
        )}

        {/* ── Tab: Fechamentos ── */}
        {tab === "closings" && (
          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 sticky top-0">
                <tr>
                  {[
                    "Data/Hora",
                    "Caixa",
                    "Operador",
                    "Vendas",
                    "Dinheiro",
                    "PIX",
                    "Crédito",
                    "Débito",
                    "Sangrias",
                    "Esperado",
                    "Contado",
                    "Status",
                    "Ações",
                  ].map((h) => (
                    <th key={h} className="px-4 py-3 font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {closings.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="px-6 py-12 text-center text-gray-400">
                      Nenhum fechamento de caixa registrado ainda.
                    </td>
                  </tr>
                ) : (
                  closings.map((c) => (
                    <tr key={c.id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="px-4 py-3 text-gray-500 font-mono text-xs whitespace-nowrap">{c.date}</td>
                      <td className="px-4 py-3">
                        <span className="font-bold text-blue-600">CX {String(c.cashier).padStart(2, "0")}</span>
                      </td>
                      <td className="px-4 py-3 text-gray-800 font-semibold whitespace-nowrap">{c.operator}</td>
                      <td className="px-4 py-3 font-black font-mono text-emerald-600">R$ {fmt(c.totalSales)}</td>
                      <td className="px-4 py-3 font-mono text-gray-700 text-xs">R$ {fmt(c.money)}</td>
                      <td className="px-4 py-3 font-mono text-blue-600 text-xs">R$ {fmt(c.pix)}</td>
                      <td className="px-4 py-3 font-mono text-purple-600 text-xs">R$ {fmt(c.credit)}</td>
                      <td className="px-4 py-3 font-mono text-sky-600 text-xs">R$ {fmt(c.debit)}</td>
                      <td className="px-4 py-3 font-mono text-red-600 text-xs">- R$ {fmt(c.withdrawals)}</td>
                      <td className="px-4 py-3 font-mono text-gray-500 text-xs">R$ {fmt(c.expected)}</td>
                      <td className="px-4 py-3 font-mono text-gray-900 text-xs font-bold">R$ {fmt(c.counted)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={c.status} />
                          {c.status === "DIFF" && (
                            <span className="text-red-600 text-xs font-mono">({fmt(c.counted - c.expected)})</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingClosing({
                                id: c.id,
                                operator: c.operator,
                                initialValue: String(c.initialValue ?? 0),
                                expectedValue: String(c.expected),
                                finalValue: String(c.counted),
                                status: c.rawStatus || "CLOSED",
                              })
                            }
                            className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 cursor-pointer"
                            title="Editar fechamento"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteClosing(c.id, c.operator)}
                            className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                            title="Excluir fechamento"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Tab: Contas a Pagar ── */}
        {tab === "payable" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-gray-50/30">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-gray-600 uppercase">Filtrar Vencimento:</span>
                <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-1.5">
                  <span className="text-[11px] font-bold text-gray-400">De:</span>
                  <input
                    type="date"
                    value={payableStart}
                    onChange={(e) => setPayableStart(e.target.value)}
                    className="text-xs font-mono font-bold text-gray-800 outline-none"
                  />
                  <span className="text-[11px] font-bold text-gray-400 ml-1">Até:</span>
                  <input
                    type="date"
                    value={payableEnd}
                    onChange={(e) => setPayableEnd(e.target.value)}
                    className="text-xs font-mono font-bold text-gray-800 outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPayableStart("");
                    setPayableEnd(addDaysIso(-1).iso);
                  }}
                  className="text-xs font-bold px-2.5 py-1.5 rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  Vencidas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const t = addDaysIso(0).iso;
                    setPayableStart(t);
                    setPayableEnd(t);
                  }}
                  className="text-xs font-bold px-2.5 py-1.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPayableStart(addDaysIso(0).iso);
                    setPayableEnd(addDaysIso(6).iso);
                  }}
                  className="text-xs font-bold px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                >
                  Esta Semana
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const y = now.getFullYear();
                    const m = String(now.getMonth() + 1).padStart(2, "0");
                    const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
                    setPayableStart(`${y}-${m}-01`);
                    setPayableEnd(`${y}-${m}-${String(lastDay).padStart(2, "0")}`);
                  }}
                  className="text-xs font-bold px-2.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                >
                  Este Mês
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPayableStart("");
                    setPayableEnd("");
                  }}
                  className="text-xs font-bold px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Todas
                </button>
              </div>
              <span className="text-xs font-bold text-gray-500">
                Total em aberto filtrado:{" "}
                <strong className="text-red-600 font-mono">R$ {fmt(displayedPayableAmount)}</strong>
              </span>
            </div>
            {selectedPayableIds.length > 0 && (
              <div className="px-6 py-2.5 bg-red-50/70 border-b border-red-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                <span className="font-black text-red-900">{selectedPayableIds.length} conta(s) marcada(s)</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkPayables("PAID")}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 size={12} /> Baixar Marcadas
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkPayables("PENDING")}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={12} /> Reabrir Marcadas
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkPayables("DELETE")}
                    className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={12} /> Excluir Marcadas
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPayableIds([])}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-300 text-gray-700 font-bold cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-auto min-h-0">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={(() => {
                          const vis = payables.filter(
                            (p) => (!payableStart || p.dueDate >= payableStart) && (!payableEnd || p.dueDate <= payableEnd)
                          );
                          return vis.length > 0 && vis.every((p) => selectedPayableIds.includes(p.id));
                        })()}
                        onChange={(e) => {
                          const vis = payables.filter(
                            (p) => (!payableStart || p.dueDate >= payableStart) && (!payableEnd || p.dueDate <= payableEnd)
                          );
                          setSelectedPayableIds(e.target.checked ? vis.map((p) => p.id) : []);
                        }}
                        className="rounded text-blue-600 cursor-pointer"
                      />
                    </th>
                    {[
                      "Descrição",
                      "Fornecedor",
                      "Categoria",
                      "Vencimento",
                      "Prazo",
                      "Status",
                      "Valor",
                      "Ação",
                    ].map((h) => (
                      <th key={h} className="px-6 py-3 font-bold uppercase tracking-wider text-[11px]">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {payables
                    .filter((p) => {
                      const afterStart = !payableStart || p.dueDate >= payableStart;
                      const beforeEnd = !payableEnd || p.dueDate <= payableEnd;
                      return afterStart && beforeEnd;
                    })
                    .map((p) => {
                      const isChecked = selectedPayableIds.includes(p.id);
                      return (
                      <tr key={p.id} className={`hover:bg-blue-50/40 transition-colors ${isChecked ? "bg-blue-50/60" : ""}`}>
                        <td className="px-4 py-3.5 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) =>
                              setSelectedPayableIds((prev) =>
                                e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)
                              )
                            }
                            className="rounded text-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-6 py-3.5 font-bold text-gray-900">{p.desc}</td>
                        <td className="px-6 py-3.5 text-gray-500">{p.supplier}</td>
                        <td className="px-6 py-3.5">
                          <span className="bg-gray-100 text-gray-700 px-2.5 py-1 rounded-lg text-xs font-semibold">
                            {p.category}
                          </span>
                        </td>
                        <td
                          className={`px-6 py-3.5 font-mono text-xs ${
                            p.daysLeft <= 0 && p.status !== "PAID" ? "text-red-600 font-bold" : "text-gray-500"
                          }`}
                        >
                          {p.due}
                        </td>
                        <td className="px-6 py-3.5">
                          {p.status === "PAID" ? (
                            <span className="text-gray-400 text-xs">—</span>
                          ) : (
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded ${
                                p.daysLeft <= 0
                                  ? "bg-red-50 text-red-700 border border-red-200"
                                  : p.daysLeft <= 3
                                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                                  : "bg-gray-100 text-gray-600"
                              }`}
                            >
                              {p.daysLeft === 0
                                ? "Vence Hoje"
                                : p.daysLeft < 0
                                ? `Atrasado ${Math.abs(p.daysLeft)}d`
                                : `${p.daysLeft}d restantes`}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3.5">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={p.status} />
                            {p.status === "PAID" && p.paymentMethod && (
                              <span className="text-[10px] font-bold text-gray-500 uppercase">
                                via {p.paymentMethod}
                              </span>
                            )}
                            {p.status === "PAID" && (
                              <span
                                className={`text-[10px] font-bold ${
                                  p.reconciled ? "text-emerald-700" : "text-amber-700"
                                }`}
                              >
                                {p.reconciled ? "Conciliado ✅" : "Aguard. Conciliação"}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-3.5 font-black font-mono text-red-600 text-base">
                          R$ {fmt(p.amount)}
                        </td>
                        <td className="px-6 py-3.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {p.status !== "PAID" ? (
                              <button
                                type="button"
                                onClick={() => openSettlePayableModal(p)}
                                className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 size={12} /> Baixar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleReopenTx(p.id)}
                                className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors flex items-center gap-1 cursor-pointer"
                                title="Estornar pagamento"
                              >
                                <RotateCcw size={12} /> Reabrir
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setEditingTx({
                                  id: p.id,
                                  type: "PAYABLE",
                                  description: p.desc,
                                  provider: p.supplier || "",
                                  category: p.category || "Fornecedores",
                                  paymentMethod: p.paymentMethod || "",
                                  amount: p.amount.toFixed(2),
                                  dueDate: p.dueDate,
                                  status: p.status,
                                })
                              }
                              className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 cursor-pointer"
                              title="Editar conta a pagar"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTx(p.id, p.desc)}
                              className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                              title="Excluir conta a pagar"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab: Contas a Receber ── */}
        {tab === "receivable" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-gray-50/30">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-gray-600 uppercase">Filtrar Recebimento:</span>
                <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-1.5">
                  <span className="text-[11px] font-bold text-gray-400">De:</span>
                  <input
                    type="date"
                    value={receivableStart}
                    onChange={(e) => setReceivableStart(e.target.value)}
                    className="text-xs font-mono font-bold text-gray-800 outline-none"
                  />
                  <span className="text-[11px] font-bold text-gray-400 ml-1">Até:</span>
                  <input
                    type="date"
                    value={receivableEnd}
                    onChange={(e) => setReceivableEnd(e.target.value)}
                    className="text-xs font-mono font-bold text-gray-800 outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReceivableStart("");
                    setReceivableEnd("");
                  }}
                  className="text-xs font-bold px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Limpar Filtro (Todos)
                </button>
              </div>
              <span className="text-xs font-bold text-gray-500">
                Total a receber filtrado:{" "}
                <strong className="text-blue-600 font-mono">R$ {fmt(displayedReceivableAmount)}</strong>
              </span>
            </div>
            {selectedReceivableIds.length > 0 && (
              <div className="px-6 py-2.5 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                <span className="font-black text-blue-900">{selectedReceivableIds.length} conta(s) marcada(s)</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkReceivables("RECEIVED")}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 size={12} /> Receber Marcadas
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkReceivables("PENDING")}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={12} /> Reabrir Marcadas
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkReceivables("DELETE")}
                    className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={12} /> Excluir Marcadas
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedReceivableIds([])}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-300 text-gray-700 font-bold cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-auto min-h-0">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={(() => {
                          const vis = receivables.filter(
                            (r) => (!receivableStart || r.dueDate >= receivableStart) && (!receivableEnd || r.dueDate <= receivableEnd)
                          );
                          return vis.length > 0 && vis.every((r) => selectedReceivableIds.includes(r.id));
                        })()}
                        onChange={(e) => {
                          const vis = receivables.filter(
                            (r) => (!receivableStart || r.dueDate >= receivableStart) && (!receivableEnd || r.dueDate <= receivableEnd)
                          );
                          setSelectedReceivableIds(e.target.checked ? vis.map((r) => r.id) : []);
                        }}
                        className="rounded text-blue-600 cursor-pointer"
                      />
                    </th>
                    {[
                      "Descrição",
                      "Cliente / Adquirente",
                      "Vencimento",
                      "Prazo",
                      "Status",
                      "Valor",
                      "Ação",
                    ].map((h) => (
                      <th key={h} className="px-6 py-3 font-bold uppercase tracking-wider text-[11px]">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {receivables
                    .filter((r) => {
                      const afterStart = !receivableStart || r.dueDate >= receivableStart;
                      const beforeEnd = !receivableEnd || r.dueDate <= receivableEnd;
                      return afterStart && beforeEnd;
                    })
                    .map((r) => {
                      const isChecked = selectedReceivableIds.includes(r.id);
                      return (
                      <tr key={r.id} className={`hover:bg-blue-50/40 transition-colors ${isChecked ? "bg-blue-50/60" : ""}`}>
                        <td className="px-4 py-3.5 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) =>
                              setSelectedReceivableIds((prev) =>
                                e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)
                              )
                            }
                            className="rounded text-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-6 py-3.5 font-bold text-gray-900">{r.desc}</td>
                        <td className="px-6 py-3.5 text-gray-500">{r.customer}</td>
                        <td className="px-6 py-3.5 font-mono text-gray-500 text-xs">{r.due}</td>
                        <td className="px-6 py-3.5">
                          {r.status === "RECEIVED" ? (
                            <span className="text-gray-400 text-xs">—</span>
                          ) : (
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded ${
                                r.daysLeft <= 0
                                  ? "bg-blue-50 text-blue-700 border border-blue-200"
                                  : r.daysLeft <= 3
                                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                                  : "bg-gray-100 text-gray-600"
                              }`}
                            >
                              {r.daysLeft === 0 ? "Recebe Hoje" : `${r.daysLeft}d restantes`}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3.5">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-6 py-3.5 font-black font-mono text-blue-600 text-base">
                          R$ {fmt(r.amount)}
                        </td>
                        <td className="px-6 py-3.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {r.status !== "RECEIVED" ? (
                              <button
                                type="button"
                                onClick={() => markReceivableReceived(r.id)}
                                className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 size={12} /> Receber
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleReopenTx(r.id)}
                                className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors flex items-center gap-1 cursor-pointer"
                                title="Estornar recebimento"
                              >
                                <RotateCcw size={12} /> Reabrir
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setEditingTx({
                                  id: r.id,
                                  type: "RECEIVABLE",
                                  description: r.desc,
                                  provider: r.customer || "",
                                  category: r.category || "Vendas",
                                  paymentMethod: r.paymentMethod || "",
                                  amount: r.amount.toFixed(2),
                                  dueDate: r.dueDate,
                                  status: r.status,
                                })
                              }
                              className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 cursor-pointer"
                              title="Editar conta a receber"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTx(r.id, r.desc)}
                              className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                              title="Excluir conta a receber"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab: Crediário Funcionários ── */}
        {tab === "crediario" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="p-4 border-b border-gray-100 bg-amber-50/40 grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
              <div className="bg-white border border-amber-200 rounded-xl p-3.5">
                <span className="text-[11px] font-bold text-amber-800 uppercase block">Total em Aberto</span>
                <span className="text-xl font-black font-mono text-amber-700">
                  R$ {fmt(crediarioSummary.totalOpen)}
                </span>
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-3.5">
                <span className="text-[11px] font-bold text-gray-500 uppercase block">Funcionários c/ Débito</span>
                <span className="text-xl font-black font-mono text-gray-900">
                  {crediarioSummary.employeesWithDebt} / {crediarioEmployees.length}
                </span>
              </div>
              <div className="bg-white border border-emerald-200 rounded-xl p-3.5">
                <span className="text-[11px] font-bold text-emerald-700 uppercase block">Total Já Quitado</span>
                <span className="text-xl font-black font-mono text-emerald-600">
                  R$ {fmt(crediarioSummary.totalSettled)}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-auto min-h-0">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 sticky top-0">
                  <tr>
                    <th className="px-6 py-3 font-bold uppercase tracking-wider text-[11px]">Funcionário</th>
                    <th className="px-6 py-3 font-bold uppercase tracking-wider text-[11px]">CPF / Contato</th>
                    <th className="px-6 py-3 font-bold uppercase tracking-wider text-[11px] text-center">Compras em Aberto</th>
                    <th className="px-6 py-3 font-bold uppercase tracking-wider text-[11px] text-right">Saldo em Aberto</th>
                    <th className="px-6 py-3 font-bold uppercase tracking-wider text-[11px] text-right">Limite</th>
                    <th className="px-6 py-3 font-bold uppercase tracking-wider text-[11px] text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {crediarioEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-gray-400">
                        Nenhum funcionário cadastrado. Cadastre em <strong>Clientes → Novo Cliente → Funcionário</strong>.
                      </td>
                    </tr>
                  ) : (
                    crediarioEmployees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-amber-50/30 transition-colors">
                        <td className="px-6 py-3.5 font-bold text-gray-900">{emp.name}</td>
                        <td className="px-6 py-3.5 text-xs text-gray-500 font-mono">
                          {emp.document || emp.phone || "---"}
                        </td>
                        <td className="px-6 py-3.5 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            emp.openCount > 0 ? "bg-amber-100 text-amber-800" : "bg-gray-100 text-gray-500"
                          }`}>
                            {emp.openCount} compra(s)
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono font-black text-amber-700">
                          R$ {fmt(emp.openTotal)}
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono text-xs text-gray-500">
                          {emp.creditLimit > 0 ? `R$ ${fmt(emp.creditLimit)}` : "Sem teto"}
                        </td>
                        <td className="px-6 py-3.5 text-center">
                          <button
                            type="button"
                            onClick={() => openCrediarioModal(emp)}
                            className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs cursor-pointer"
                          >
                            Ver Extrato / Quitar
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab: Plano de Contas ── */}
        {tab === "chart-of-accounts" && (
          <div className="p-6 flex-1 overflow-auto min-h-0 bg-gray-50/40">
            <ChartOfAccountsView />
          </div>
        )}
      </div>

      {/* ── Modal: Extrato e Quitação Crediário Funcionário ── */}
      {activeCrediarioEmp && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]">
            <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-amber-50">
              <div>
                <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                  <Briefcase className="text-amber-700" size={19} /> Extrato Crediário — {activeCrediarioEmp.name}
                </h3>
                <p className="text-xs text-amber-800 font-semibold mt-0.5">
                  Saldo em aberto: <strong className="font-mono">R$ {fmt(activeCrediarioEmp.openTotal)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveCrediarioEmp(null)}
                className="p-1.5 rounded-xl hover:bg-amber-100 text-gray-500"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-3">
              {(activeCrediarioEmp.entries || []).length === 0 ? (
                <p className="text-center text-gray-400 text-sm py-8">
                  Nenhuma compra registrada no crediário para este funcionário.
                </p>
              ) : (
                activeCrediarioEmp.entries.map((entry: any) => {
                  const isPaid = entry.status === "RECEIVED";
                  const checked = selectedCrediarioTxIds.includes(entry.transactionId);
                  return (
                    <div
                      key={entry.transactionId}
                      className={`border rounded-2xl p-3.5 space-y-2 ${
                        isPaid ? "bg-gray-50 border-gray-200 opacity-75" : checked ? "bg-amber-50/70 border-amber-400" : "bg-white border-gray-200"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 cursor-pointer flex-1">
                          {!isPaid && (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setSelectedCrediarioTxIds((prev) =>
                                  e.target.checked
                                    ? [...prev, entry.transactionId]
                                    : prev.filter((id) => id !== entry.transactionId)
                                );
                              }}
                              className="mt-1 rounded text-amber-600"
                            />
                          )}
                          <div>
                            <div className="text-xs font-black text-gray-900">{entry.description}</div>
                            <div className="text-[11px] text-gray-500 font-mono">
                              Compra: {new Date(entry.createdAt).toLocaleString("pt-BR")}
                              {entry.paymentDate ? ` • Quitado em: ${new Date(entry.paymentDate).toLocaleDateString("pt-BR")}` : ""}
                            </div>
                          </div>
                        </label>
                        <div className="text-right shrink-0 flex items-center gap-2">
                          <div>
                            <div className="font-mono font-black text-sm text-gray-900">
                              R$ {fmt(entry.amount)}
                            </div>
                            <StatusBadge status={entry.status} />
                          </div>
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (entry.saleId) {
                                  openLinkedSaleModal(entry.saleId, "edit");
                                } else {
                                  setEditingTx({
                                    id: entry.transactionId,
                                    type: "RECEIVABLE",
                                    description: entry.description,
                                    provider: activeCrediarioEmp.name,
                                    category: "Crediário Funcionários",
                                    paymentMethod: entry.paymentMethod || "CREDIARIO",
                                    amount: Number(entry.amount).toFixed(2),
                                    dueDate: String(entry.dueDate).slice(0, 10),
                                    status: entry.status,
                                  });
                                }
                              }}
                              className="p-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 cursor-pointer"
                              title={entry.saleId ? "Editar venda completa (itens / pagamento / valor)" : "Editar compra no crediário"}
                            >
                              <Pencil size={11} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (entry.saleId) {
                                  openLinkedSaleModal(entry.saleId, "delete");
                                } else {
                                  handleDeleteTx(entry.transactionId, entry.description);
                                }
                              }}
                              className="p-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                              title={entry.saleId ? "Cancelar / Excluir venda e estornar do crediário" : "Excluir lançamento do crediário"}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      </div>

                      {entry.items && entry.items.length > 0 && (
                        <div className="bg-white/80 border border-gray-100 rounded-xl p-2 space-y-1 text-[11px]">
                          {entry.items.map((it: any, idx: number) => (
                            <div key={idx} className="flex justify-between gap-2 text-gray-700">
                              <span className="truncate">
                                {String(Math.round(it.quantity * 1000) / 1000).replace(".", ",")} {it.unit} × {it.name}
                              </span>
                              <span className="font-mono font-bold shrink-0">R$ {fmt(it.total)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {selectedCrediarioTxIds.length > 0 && (
              <div className="p-4 border-t border-gray-200 bg-gray-50 space-y-3 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-700">
                    Forma de Baixa / Quitação ({selectedCrediarioTxIds.length} selecionada(s)):
                  </span>
                  <div className="flex gap-1.5 flex-wrap">
                    {(["FOLHA", "DINHEIRO", "PIX", "CARTAO"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSettlementMethod(m)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                          settlementMethod === m
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-white text-gray-700 border-gray-200"
                        }`}
                      >
                        {m === "FOLHA" ? "Desconto em Folha" : m === "CARTAO" ? "Cartão" : m === "PIX" ? "PIX" : "Dinheiro"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={settlingCrediario}
                    onClick={handleSettleCrediario}
                    className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider shadow-md cursor-pointer"
                  >
                    {settlingCrediario
                      ? "Registrando quitação..."
                      : `Quitar R$ ${fmt(
                          (activeCrediarioEmp.entries || [])
                            .filter((e: any) => selectedCrediarioTxIds.includes(e.transactionId))
                            .reduce((a: number, b: any) => a + b.amount, 0)
                        )} agora`}
                  </button>
                  <button
                    type="button"
                    disabled={settlingCrediario}
                    onClick={async () => {
                      const entries = (activeCrediarioEmp.entries || []).filter((e: any) =>
                        selectedCrediarioTxIds.includes(e.transactionId)
                      );
                      if (!confirm(`Excluir/Estornar ${entries.length} compra(s) marcada(s) no crediário (e vendas vinculadas com reposição de estoque)?`)) return;
                      setSettlingCrediario(true);
                      const errs: string[] = [];
                      for (const en of entries) {
                        if (en.saleId) {
                          const r = await cancelOrDeleteSaleAdmin({
                            saleId: en.saleId,
                            mode: "DELETE",
                            reason: "Exclusão de crediário duplicado/errado",
                          });
                          if (!r.success) errs.push(r.error || en.description);
                        } else {
                          const r = await deleteFinanceTransaction(en.transactionId);
                          if (!r.success) errs.push(r.error || en.description);
                        }
                      }
                      setSettlingCrediario(false);
                      setSelectedCrediarioTxIds([]);
                      if (errs.length > 0) alert(`Avisos:\n${errs.join("\n")}`);
                      await loadFinance();
                    }}
                    className="px-4 py-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider shadow-md cursor-pointer inline-flex items-center gap-1.5"
                    title="Apagar compras marcadas (devolvendo estoque e abatendo dívida)"
                  >
                    <Trash2 size={14} /> Excluir Marcadas
                  </button>
                </div>
              </div>
            )}
            {lastCrediarioReceipt && (
              <div className="px-5 py-3 bg-emerald-50 border-t border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-900">
                  Baixa de R$ {fmt(lastCrediarioReceipt.totalPaid)} registrada para {lastCrediarioReceipt.customerName}.
                </span>
                <button
                  type="button"
                  onClick={() => printCrediarioReceipt(lastCrediarioReceipt)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={14} /> Reimprimir Cupom de Baixa
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── New Transaction Modal ── */}
      {isOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                <Wallet className="text-blue-600" /> Novo Lançamento Financeiro
              </h3>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-lg hover:bg-gray-200 text-gray-400 hover:text-gray-700 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleAddTransaction} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Tipo de Lançamento
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: "INFLOW", label: "Entrada no Caixa", activeClass: "border-emerald-500 bg-emerald-50 text-emerald-700" },
                    { key: "OUTFLOW", label: "Saída do Caixa", activeClass: "border-red-500 bg-red-50 text-red-700" },
                    { key: "PAYABLE", label: "Conta a Pagar", activeClass: "border-amber-500 bg-amber-50 text-amber-800" },
                    { key: "RECEIVABLE", label: "Conta a Receber", activeClass: "border-blue-500 bg-blue-50 text-blue-700" },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setType(opt.key as any)}
                      className={`py-2.5 px-3 rounded-xl border font-bold text-xs transition-all cursor-pointer ${
                        type === opt.key
                          ? opt.activeClass
                          : "border-gray-200 bg-gray-50 text-gray-600 hover:border-gray-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              {(type === "PAYABLE" || type === "OUTFLOW") && (
                <div>
                  <span className="block text-[10px] font-bold text-gray-500 uppercase mb-1.5">
                    Atalhos Rápidos
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: "Internet", cat: "Internet & Telefone", desc: "Conta de Internet" },
                      { label: "Salário", cat: "Salários & Pessoal", desc: "Salário / Folha" },
                      { label: "Energia", cat: "Energia & Água", desc: "Conta de Energia Elétrica" },
                      { label: "Água", cat: "Energia & Água", desc: "Conta de Água" },
                      { label: "Aluguel", cat: "Aluguel", desc: "Aluguel do Ponto" },
                      { label: "Contabilidade", cat: "Despesas Fixas", desc: "Honorários Contabilidade" },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setDesc(preset.desc);
                          setCat(preset.cat);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        + {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">Descrição</label>
                <input
                  type="text"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none transition-all text-xs font-medium"
                  placeholder="Ex: Conta de Internet, Salário Colaborador, Energia..."
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                    Fornecedor / Colaborador
                  </label>
                  <input
                    type="text"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-3 py-2.5 rounded-xl outline-none text-xs font-medium"
                    placeholder="Opcional"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                    Data / Vencimento
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-3 py-2.5 rounded-xl outline-none text-xs font-mono font-bold"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">Categoria</label>
                  <div className="flex gap-1.5">
                    <select
                      value={cat}
                      onChange={(e) => setCat(e.target.value)}
                      className="flex-1 min-w-0 bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-3 py-2.5 rounded-xl outline-none text-xs font-medium"
                    >
                      {Array.from(
                        new Set([
                          "Despesas Fixas",
                          "Internet & Telefone",
                          "Salários & Pessoal",
                          "Energia & Água",
                          "Aluguel",
                          "Impostos & Taxas",
                          "Manutenção",
                          "Fornecedores",
                          "Vendas",
                          "Cartões",
                          "Outras Despesas",
                          ...customCategories,
                        ])
                      ).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowNewCatInput((v) => !v)}
                      className="px-3 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-black text-sm shrink-0 cursor-pointer"
                      title="Adicionar nova categoria"
                    >
                      +
                    </button>
                  </div>
                  {showNewCatInput && (
                    <div className="flex gap-1.5 mt-2">
                      <input
                        type="text"
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        placeholder="Nome da nova categoria..."
                        className="flex-1 min-w-0 bg-white border border-blue-300 rounded-xl px-3 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const trimmed = newCatName.trim();
                          if (!trimmed) return;
                          const next = Array.from(new Set([...customCategories, trimmed]));
                          setCustomCategories(next);
                          try {
                            localStorage.setItem("CYBERTECH_FINANCE_CUSTOM_CATEGORIES", JSON.stringify(next));
                          } catch {}
                          setCat(trimmed);
                          setNewCatName("");
                          setShowNewCatInput(false);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Salvar
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                    {recurrenceMode === "INSTALLMENTS" && (type === "PAYABLE" || type === "RECEIVABLE")
                      ? "Valor Total (R$)"
                      : "Valor (R$)"}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none text-xs font-mono font-bold text-right"
                    placeholder="0,00"
                    required
                  />
                </div>
              </div>
              {(type === "PAYABLE" || type === "RECEIVABLE") ? (
                <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3 space-y-2.5">
                  <label className="block text-[11px] font-bold text-gray-700 uppercase">
                    Frequência do Lançamento
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { key: "SINGLE", label: "Conta Única" },
                      { key: "FIXED", label: "Fixa Mensal" },
                      { key: "INSTALLMENTS", label: "Parcelada" },
                    ].map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setRecurrenceMode(m.key as any)}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          recurrenceMode === m.key
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {recurrenceMode !== "SINGLE" && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-xs font-semibold text-gray-600">
                        {recurrenceMode === "FIXED" ? "Gerar quantos meses?" : "Número de parcelas:"}
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={2}
                          max={24}
                          value={recurrenceCount}
                          onChange={(e) => setRecurrenceCount(e.target.value)}
                          className="w-16 bg-white border border-gray-300 rounded-lg px-2 py-1 text-xs font-mono font-bold text-center"
                        />
                        <span className="text-[11px] text-gray-500 font-medium">
                          {amount && parseFloat(amount) > 0
                            ? recurrenceMode === "FIXED"
                              ? `${recurrenceCount || 2}x de R$ ${fmt(parseFloat(amount))}`
                              : `${recurrenceCount || 2}x de R$ ${fmt(
                                  parseFloat(amount) / Math.max(2, parseInt(recurrenceCount || "2", 10))
                                )}`
                            : "meses"}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                    Forma de Pagamento / Origem
                  </label>
                  <select
                    value={txPaymentMethod}
                    onChange={(e) => setTxPaymentMethod(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-3 py-2.5 rounded-xl outline-none text-xs font-bold"
                  >
                    <option value="PIX">PIX</option>
                    <option value="Dinheiro (Caixa)">Dinheiro (Caixa)</option>
                    <option value="Transferência / Banco">Transferência / Banco</option>
                    <option value="Boleto / Débito">Boleto / Débito em Conta</option>
                    <option value="Cartão">Cartão</option>
                  </select>
                </div>
              )}
              <div className="pt-4 border-t border-gray-100 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 rounded-xl text-xs transition-colors"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-xl shadow-md shadow-blue-500/20 active:scale-95 transition-all text-xs disabled:opacity-50"
                >
                  {submitting ? "Salvando..." : "Confirmar Lançamento"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Settle / Baixa Modal ── */}
      {settleModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-emerald-50">
              <h3 className="text-base font-black text-emerald-950 flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-600" /> Confirmar Baixa de Pagamento
              </h3>
              <button
                type="button"
                onClick={() => setSettleModal(null)}
                className="p-1 rounded-lg hover:bg-emerald-100 text-emerald-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleConfirmSettle} className="p-5 space-y-4 text-xs">
              <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3">
                <span className="text-[10px] font-bold uppercase text-gray-400 block">Conta(s)</span>
                <p className="font-bold text-gray-900 text-sm mt-0.5">{settleModal.title}</p>
                <p className="text-xs text-gray-500 mt-1">
                  Valor Original:{" "}
                  <strong className="font-mono text-gray-900">R$ {fmt(settleModal.totalAmount)}</strong>
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Data do Pagamento</label>
                  <input
                    type="date"
                    required
                    value={settleModal.paymentDate}
                    onChange={(e) => setSettleModal({ ...settleModal, paymentDate: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Forma / Origem</label>
                  <select
                    value={settleModal.paymentMethod}
                    onChange={(e) => setSettleModal({ ...settleModal, paymentMethod: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="PIX">PIX</option>
                    <option value="Dinheiro (Caixa)">Dinheiro (Caixa)</option>
                    <option value="Transferência / Banco">Transferência / Banco</option>
                    <option value="Boleto / Débito">Boleto / Débito em Conta</option>
                    <option value="Cartão">Cartão Corporativo</option>
                  </select>
                </div>
              </div>
              {settleModal.ids.length === 1 && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-gray-600 uppercase mb-1">Juros / Multa (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={settleModal.interestOrFine}
                      onChange={(e) => setSettleModal({ ...settleModal, interestOrFine: e.target.value })}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold text-right"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 uppercase mb-1">Desconto (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={settleModal.discount}
                      onChange={(e) => setSettleModal({ ...settleModal, discount: e.target.value })}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold text-right"
                    />
                  </div>
                </div>
              )}
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-center justify-between">
                <span className="font-bold text-emerald-900">Valor Final Pago:</span>
                <span className="text-lg font-black font-mono text-emerald-700">
                  R${" "}
                  {fmt(
                    Math.max(
                      0.01,
                      settleModal.totalAmount +
                        (settleModal.ids.length === 1 ? parseFloat(settleModal.interestOrFine) || 0 : 0) -
                        (settleModal.ids.length === 1 ? parseFloat(settleModal.discount) || 0 : 0)
                    )
                  )}
                </span>
              </div>
              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setSettleModal(null)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={settleModal.saving}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl shadow-md shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
                >
                  {settleModal.saving ? "Baixando..." : "Confirmar Baixa"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Edit Transaction Modal ── */}
      {editingTx && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
                <Pencil size={17} className="text-blue-600" /> Editar Lançamento Financeiro
              </h3>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="p-1 rounded-lg hover:bg-gray-200 text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEditTx} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Tipo</label>
                  <select
                    value={editingTx.type}
                    onChange={(e) => setEditingTx({ ...editingTx, type: e.target.value as any })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="INFLOW">Entrada Caixa</option>
                    <option value="OUTFLOW">Saída Caixa</option>
                    <option value="PAYABLE">Conta a Pagar</option>
                    <option value="RECEIVABLE">Conta a Receber</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Status</label>
                  <select
                    value={editingTx.status}
                    onChange={(e) => setEditingTx({ ...editingTx, status: e.target.value as any })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="PENDING">Pendente</option>
                    <option value="PAID">Pago</option>
                    <option value="RECEIVED">Recebido</option>
                    <option value="OVERDUE">Vencido</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-600 uppercase mb-1">Descrição</label>
                <input
                  type="text"
                  required
                  value={editingTx.description}
                  onChange={(e) => setEditingTx({ ...editingTx, description: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-medium"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Fornecedor / Cliente</label>
                  <input
                    type="text"
                    value={editingTx.provider}
                    onChange={(e) => setEditingTx({ ...editingTx, provider: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Data / Vencimento</label>
                  <input
                    type="date"
                    required
                    value={editingTx.dueDate}
                    onChange={(e) => setEditingTx({ ...editingTx, dueDate: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Categoria</label>
                  <input
                    type="text"
                    value={editingTx.category}
                    onChange={(e) => setEditingTx({ ...editingTx, category: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Valor (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={editingTx.amount}
                    onChange={(e) => setEditingTx({ ...editingTx, amount: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold text-right"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-gray-100 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEditTx}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {savingEditTx ? "Salvando..." : "Salvar Alterações"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Edit Cash Register Closing Modal ── */}
      {editingClosing && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="text-base font-black text-gray-900">
                Editar Fechamento — {editingClosing.operator}
              </h3>
              <button
                type="button"
                onClick={() => setEditingClosing(null)}
                className="p-1 rounded-lg hover:bg-gray-200 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveClosing} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Abertura (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingClosing.initialValue}
                    onChange={(e) => setEditingClosing({ ...editingClosing, initialValue: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Status Caixa</label>
                  <select
                    value={editingClosing.status}
                    onChange={(e) => setEditingClosing({ ...editingClosing, status: e.target.value as any })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="OPEN">Aberto</option>
                    <option value="CLOSED">Fechado</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Esperado (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingClosing.expectedValue}
                    onChange={(e) => setEditingClosing({ ...editingClosing, expectedValue: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Contado (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingClosing.finalValue}
                    onChange={(e) => setEditingClosing({ ...editingClosing, finalValue: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-gray-100 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingClosing(null)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 rounded-xl cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={savingClosing}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {savingClosing ? "Salvando..." : "Salvar Fechamento"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {saleModalData?.mode === "edit" && (
        <SaleEditModal
          sale={saleModalData.sale}
          customers={saleModalData.customers}
          products={saleModalData.products}
          onClose={() => setSaleModalData(null)}
          onSaved={loadFinance}
        />
      )}

      {saleModalData?.mode === "delete" && (
        <SaleDeleteCancelModal
          sale={saleModalData.sale}
          initialMode="DELETE"
          onClose={() => setSaleModalData(null)}
          onDone={loadFinance}
        />
      )}
    </div>
  );
}
