"use client";

import { useState, useEffect } from "react";
import { Users, Search, Plus, Store, UserCheck, FileText, Handshake, Briefcase, Wallet, Pencil, Trash2, X, Loader2 } from "lucide-react";
import Link from "next/link";
import { getCustomers, updateCustomerType, updateCustomerCreditLimit, updateCustomer, deleteCustomer, toggleCustomerActive } from "@/actions/customer";
import { lookupDocumentAction } from "@/actions/cnpjLookup";

export default function CustomersPage() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "REVENDA" | "CONSUMIDOR_FINAL" | "FUNCIONARIO">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [editingCustomer, setEditingCustomer] = useState<{
    id: string;
    name: string;
    document: string;
    email: string;
    phone: string;
    address: string;
    ie: string;
    customerType: "REVENDA" | "CONSUMIDOR_FINAL" | "FUNCIONARIO";
    creditLimit: string;
    active: boolean;
  } | null>(null);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<string[]>([]);
  const [bulkCustomerBusy, setBulkCustomerBusy] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    const res = await getCustomers();
    if (res.error) setError(res.error);
    else setCustomers(res.customers || []);
    setLoading(false);
  }

  async function handleChangeType(c: any, nextType: "REVENDA" | "CONSUMIDOR_FINAL" | "FUNCIONARIO") {
    await updateCustomerType(c.id, nextType);
    await loadData();
  }

  async function handleEditLimit(c: any) {
    const raw = prompt(`Definir limite de crediário (R$) para ${c.name} (0 = sem limite fixo):`, String(c.creditLimit || 0));
    if (raw === null) return;
    const val = parseFloat(raw.replace(",", "."));
    if (!Number.isFinite(val) || val < 0) return;
    await updateCustomerCreditLimit(c.id, val);
    await loadData();
  }

  async function handleSaveCustomerEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCustomer) return;
    setSavingCustomer(true);
    const res = await updateCustomer({
      id: editingCustomer.id,
      name: editingCustomer.name,
      document: editingCustomer.document,
      email: editingCustomer.email,
      phone: editingCustomer.phone,
      address: editingCustomer.address,
      ie: editingCustomer.ie,
      customerType: editingCustomer.customerType,
      creditLimit: parseFloat(editingCustomer.creditLimit.replace(",", ".")) || 0,
      active: editingCustomer.active,
    });
    setSavingCustomer(false);
    if (!res.success) {
      alert(res.error || "Erro ao editar cliente.");
      return;
    }
    setEditingCustomer(null);
    await loadData();
  }

  async function handleDeleteCustomer(c: any) {
    if (!confirm(`Excluir definitivamente o cliente "${c.name}"? As vendas existentes serão preservadas sem vínculo.`)) return;
    const res = await deleteCustomer(c.id);
    if (!res.success) {
      alert(res.error || "Erro ao excluir cliente.");
      return;
    }
    await loadData();
  }

  async function handleBulkDeleteCustomers() {
    if (selectedCustomerIds.length === 0) return;
    if (!confirm(`Excluir definitivamente ${selectedCustomerIds.length} cliente(s) marcado(s)?`)) return;
    setBulkCustomerBusy(true);
    for (const id of selectedCustomerIds) {
      await deleteCustomer(id);
    }
    setBulkCustomerBusy(false);
    setSelectedCustomerIds([]);
    await loadData();
  }

  async function handleBulkChangeCustomerType(nextType: "REVENDA" | "CONSUMIDOR_FINAL" | "FUNCIONARIO") {
    if (selectedCustomerIds.length === 0) return;
    setBulkCustomerBusy(true);
    for (const id of selectedCustomerIds) {
      await updateCustomerType(id, nextType);
    }
    setBulkCustomerBusy(false);
    setSelectedCustomerIds([]);
    await loadData();
  }

  const filtered = customers.filter((c) => {
    const matchesSearch =
      c.name?.toLowerCase().includes(search.toLowerCase()) ||
      (c.document || "").toLowerCase().includes(search.toLowerCase()) ||
      (c.email || "").toLowerCase().includes(search.toLowerCase());
    const matchesType = typeFilter === "ALL" || c.customerType === typeFilter;
    const isActive = c.active !== false;
    const matchesStatus =
      statusFilter === "ALL" || (statusFilter === "ACTIVE" ? isActive : !isActive);
    return matchesSearch && matchesType && matchesStatus;
  });

  const revendaCount = customers.filter((c) => c.customerType === "REVENDA").length;
  const funcionarioCount = customers.filter((c) => c.customerType === "FUNCIONARIO").length;
  const finalCount = customers.filter((c) => c.customerType === "CONSUMIDOR_FINAL").length;

  return (
    <div className="w-full flex flex-col gap-5 select-none pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight">
            Clientes (Consumidor Final & Revenda)
          </h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Classifique clientes entre Consumidor Final e Revenda e acompanhe suas compras e comodatos.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Link
            href="/finance?tab=crediario"
            className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-all text-xs"
          >
            <Wallet size={15} /> Crediário Funcionários
          </Link>
          <Link
            href="/reports?tab=resale-sales"
            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-all text-xs"
          >
            <FileText size={15} /> Relatório de Vendas Revenda
          </Link>
          <Link
            href="/reports?tab=comodatos"
            className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-all text-xs"
          >
            <Handshake size={15} /> Comodatos em Clientes
          </Link>
          <Link
            href="/customers/new"
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-all shadow-md shadow-blue-500/20 text-xs"
          >
            <Plus size={16} /> Novo Cliente
          </Link>
        </div>
      </div>

      {/* Filtros Rápidos */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex-1 flex flex-col min-h-0">
        <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, CPF/CNPJ ou email..."
              className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-800 rounded-xl outline-none text-sm font-medium placeholder:text-gray-400 transition-all"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl border border-gray-200">
            <button
              type="button"
              onClick={() => setTypeFilter("ALL")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                typeFilter === "ALL"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Todos ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter("REVENDA")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                typeFilter === "REVENDA"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Store size={13} /> Clientes Revenda ({revendaCount})
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter("CONSUMIDOR_FINAL")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                typeFilter === "CONSUMIDOR_FINAL"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <UserCheck size={13} /> Consumidor Final ({finalCount})
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter("FUNCIONARIO")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                typeFilter === "FUNCIONARIO"
                  ? "bg-amber-600 text-white shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Briefcase size={13} /> Funcionários ({funcionarioCount})
            </button>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-gray-100 text-gray-700 border border-gray-200 outline-none cursor-pointer"
            >
              <option value="ALL">Status: Todos</option>
              <option value="ACTIVE">Somente Ativos</option>
              <option value="INACTIVE">Somente Inativos</option>
            </select>
          </div>
        </div>

        {error ? (
          <div className="flex-1 flex items-center justify-center text-red-500 text-sm p-8">
            {error}
          </div>
        ) : (
          <div className="flex-1 overflow-auto min-h-0 flex flex-col">
            {selectedCustomerIds.length > 0 && (
              <div className="px-5 py-2.5 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                <span className="font-black text-blue-900">
                  {selectedCustomerIds.length} cliente(s) marcado(s)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    defaultValue=""
                    disabled={bulkCustomerBusy}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      handleBulkChangeCustomerType(e.target.value as any);
                      e.target.value = "";
                    }}
                    className="bg-white border border-blue-300 text-blue-700 font-bold rounded-xl px-3 py-1.5 cursor-pointer"
                  >
                    <option value="">Alterar Tipo em Lote...</option>
                    <option value="CONSUMIDOR_FINAL">Consumidor Final</option>
                    <option value="REVENDA">Revenda</option>
                    <option value="FUNCIONARIO">Funcionário</option>
                  </select>
                  <button
                    type="button"
                    disabled={bulkCustomerBusy}
                    onClick={handleBulkDeleteCustomers}
                    className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={12} /> Excluir Marcados
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerIds([])}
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
                      checked={filtered.length > 0 && filtered.every((c: any) => selectedCustomerIds.includes(c.id))}
                      onChange={(e) =>
                        setSelectedCustomerIds(e.target.checked ? filtered.map((c: any) => c.id) : [])
                      }
                      className="rounded text-blue-600 cursor-pointer"
                    />
                  </th>
                  <th className="px-5 py-3 font-bold uppercase tracking-wider text-[11px]">
                    Nome / Razão Social
                  </th>
                  <th className="px-5 py-3 font-bold uppercase tracking-wider text-[11px]">
                    Tipo de Cliente (Flag)
                  </th>
                  <th className="px-5 py-3 font-bold uppercase tracking-wider text-[11px]">
                    CPF / CNPJ
                  </th>
                  <th className="px-5 py-3 font-bold uppercase tracking-wider text-[11px]">
                    Contato
                  </th>
                  <th className="px-5 py-3 font-bold uppercase tracking-wider text-[11px] text-right">
                    Total Comprado
                  </th>
                  <th className="px-5 py-3 font-bold uppercase tracking-wider text-[11px] text-right">
                    Alternar Tipo
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-gray-400 font-bold">
                      Carregando clientes do banco...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-gray-400">
                      Nenhum cliente encontrado para este filtro.
                    </td>
                  </tr>
                ) : (
                  filtered.map((c: any) => {
                    const isRevenda = c.customerType === "REVENDA";
                    const isFuncionario = c.customerType === "FUNCIONARIO";
                    const isChecked = selectedCustomerIds.includes(c.id);
                    return (
                      <tr key={c.id} className={`hover:bg-blue-50/40 transition-colors ${isChecked ? "bg-blue-50/60" : ""}`}>
                        <td className="px-4 py-3.5 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) =>
                              setSelectedCustomerIds((prev) =>
                                e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                              )
                            }
                            className="rounded text-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-5 py-3.5 font-bold text-gray-900 flex items-center gap-3">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs border shrink-0 ${
                              isFuncionario
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : isRevenda
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : "bg-blue-50 text-blue-600 border-blue-100"
                            }`}
                          >
                            {c.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className={c.active === false ? "line-through text-gray-400" : ""}>{c.name}</span>
                              {c.active === false && (
                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                                  INATIVO
                                </span>
                              )}
                            </div>
                            {isFuncionario && (
                              <div className="text-[11px] font-mono text-amber-700 font-semibold">
                                Em aberto: R$ {Number(c.creditUsed || 0).toFixed(2).replace(".", ",")}
                                {Number(c.creditLimit || 0) > 0
                                  ? ` / Limite: R$ ${Number(c.creditLimit).toFixed(2).replace(".", ",")}`
                                  : " (Sem teto fixo)"}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          {isFuncionario ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                              <Briefcase size={12} /> FUNCIONÁRIO (CREDIÁRIO)
                            </span>
                          ) : isRevenda ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold bg-indigo-100 text-indigo-800 border border-indigo-200">
                              <Store size={12} /> CLIENTE REVENDA
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-700 border border-gray-200">
                              <UserCheck size={12} /> CONSUMIDOR FINAL
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-gray-500 font-mono text-xs">
                          {c.document || "---"}
                        </td>
                        <td className="px-5 py-3.5 text-gray-500 text-xs">
                          {c.phone || c.email || "---"}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-bold text-emerald-700">
                          R$ {Number(c.totalBought || 0).toFixed(2).replace(".", ",")}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isFuncionario && (
                              <button
                                type="button"
                                onClick={() => handleEditLimit(c)}
                                className="text-amber-700 hover:text-amber-900 text-xs font-bold bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                              >
                                Limite
                              </button>
                            )}
                            <select
                              value={c.customerType}
                              onChange={(e) => handleChangeType(c, e.target.value as any)}
                              className="text-blue-700 text-xs font-bold bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1.5 rounded-lg outline-none cursor-pointer"
                            >
                              <option value="CONSUMIDOR_FINAL">Consumidor Final</option>
                              <option value="REVENDA">Revenda</option>
                              <option value="FUNCIONARIO">Funcionário (Crediário)</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingCustomer({
                                  id: c.id,
                                  name: c.name || "",
                                  document: c.document || "",
                                  email: c.email || "",
                                  phone: c.phone || "",
                                  address: c.address || "",
                                  ie: c.ie || "",
                                  customerType: c.customerType,
                                  creditLimit: String(c.creditLimit || 0),
                                  active: c.active !== false,
                                })
                              }
                              className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 cursor-pointer"
                              title="Editar cadastro do cliente"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const nextActive = c.active === false;
                                const res = await toggleCustomerActive(c.id, nextActive);
                                if (!res.success) alert(res.error || "Erro ao alterar status");
                                else await loadData();
                              }}
                              className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                                c.active === false
                                  ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                                  : "bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-800 border-slate-200"
                              }`}
                              title={c.active === false ? "Reativar cliente" : "Inativar cliente"}
                            >
                              {c.active === false ? "Ativar" : "Inativar"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomer(c)}
                              className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                              title="Excluir cliente"
                            >
                              <Trash2 size={13} />
                            </button>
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
      </div>

      {editingCustomer && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="text-base font-black text-gray-900">Editar Cliente</h3>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="p-1 rounded-lg hover:bg-gray-200 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveCustomerEdit} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-600 uppercase mb-1">Nome / Razão Social *</label>
                <input
                  type="text"
                  required
                  value={editingCustomer.name}
                  onChange={(e) => setEditingCustomer({ ...editingCustomer, name: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-medium"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">CPF / CNPJ</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editingCustomer.document}
                      onChange={(e) => setEditingCustomer({ ...editingCustomer, document: e.target.value })}
                      className="flex-1 min-w-0 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono"
                    />
                    <button
                      type="button"
                      disabled={
                        cnpjLoading ||
                        ![11, 14].includes(editingCustomer.document.replace(/\D/g, "").length)
                      }
                      onClick={async () => {
                        setCnpjLoading(true);
                        const res = await lookupDocumentAction(editingCustomer.document);
                        setCnpjLoading(false);
                        if (!res.ok || !res.data) {
                          alert(res.error || "Não foi possível validar/consultar o documento.");
                          return;
                        }
                        const d = res.data;
                        setEditingCustomer((prev) =>
                          prev
                            ? {
                                ...prev,
                                document: d.document || prev.document,
                                name: d.name || prev.name,
                                ie: d.ie || prev.ie,
                                phone: d.phone || prev.phone,
                                email: d.email || prev.email,
                                address: d.address || prev.address,
                              }
                            : prev
                        );
                        if (res.kind === "CPF" && !res.foundInDb) {
                          alert("CPF válido! Nenhum cadastro anterior encontrado no sistema.");
                        }
                      }}
                      className="px-2.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
                      title="Validar CPF ou buscar CNPJ completo (Razão Social, IE, Endereço, E-mail e Telefone)"
                    >
                      {cnpjLoading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                      <span>Buscar</span>
                    </button>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-gray-600 uppercase">Inscrição Estadual (IE)</label>
                    <label className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingCustomer.ie.trim().toUpperCase() === "ISENTO"}
                        onChange={(e) =>
                          setEditingCustomer({
                            ...editingCustomer,
                            ie: e.target.checked ? "ISENTO" : "",
                          })
                        }
                        className="rounded border-gray-300 text-indigo-600"
                      />
                      <span>Isento</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={editingCustomer.ie}
                    readOnly={editingCustomer.ie.trim().toUpperCase() === "ISENTO"}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, ie: e.target.value })}
                    className={`w-full border border-gray-200 rounded-xl px-3 py-2 font-mono ${
                      editingCustomer.ie.trim().toUpperCase() === "ISENTO"
                        ? "bg-indigo-50 text-indigo-800 font-bold"
                        : "bg-gray-50"
                    }`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Telefone / WhatsApp</label>
                  <input
                    type="text"
                    value={editingCustomer.phone}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, phone: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">E-mail</label>
                  <input
                    type="email"
                    value={editingCustomer.email}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, email: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-600 uppercase mb-1">Endereço</label>
                <input
                  type="text"
                  value={editingCustomer.address}
                  onChange={(e) => setEditingCustomer({ ...editingCustomer, address: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2"
                />
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-200">
                <div>
                  <div className="font-bold text-gray-800 text-xs">Cliente Ativo</div>
                  <div className="text-[11px] text-gray-500">Clientes inativos não aparecem para novas vendas no caixa</div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCustomer.active}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, active: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-gray-300 rounded-full peer peer-checked:bg-emerald-600 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Tipo</label>
                  <select
                    value={editingCustomer.customerType}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, customerType: e.target.value as any })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="CONSUMIDOR_FINAL">Consumidor Final</option>
                    <option value="REVENDA">Revenda</option>
                    <option value="FUNCIONARIO">Funcionário (Crediário)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Limite Crediário (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingCustomer.creditLimit}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, creditLimit: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-gray-100 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 rounded-xl cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={savingCustomer}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {savingCustomer ? "Salvando..." : "Salvar Cliente"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
