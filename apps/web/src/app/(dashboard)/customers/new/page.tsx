"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, User, AlertCircle, Store, UserCheck, Briefcase, Search, Loader2 } from "lucide-react";
import Link from "next/link";
import { createCustomer, checkCustomerDuplicate } from "@/actions/customer";
import { lookupDocumentAction } from "@/actions/cnpjLookup";

export default function NewCustomerPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dupWarning, setDupWarning] = useState("");
  const [nameVal, setNameVal] = useState("");
  const [docVal, setDocVal] = useState("");
  const [phoneVal, setPhoneVal] = useState("");
  const [emailVal, setEmailVal] = useState("");
  const [ieVal, setIeVal] = useState("");
  const [addressVal, setAddressVal] = useState("");
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [cnpjStatusMsg, setCnpjStatusMsg] = useState("");
  const submittingRef = useRef(false);
  const [customerType, setCustomerType] = useState<"CONSUMIDOR_FINAL" | "REVENDA" | "FUNCIONARIO">(
    "CONSUMIDOR_FINAL"
  );
  const [creditLimit, setCreditLimit] = useState("");

  async function verifyDuplicatePreview(next?: { name?: string; document?: string; phone?: string }) {
    const res = await checkCustomerDuplicate({
      name: next?.name ?? nameVal,
      document: next?.document ?? docVal,
      phone: next?.phone ?? phoneVal,
    });
    setDupWarning(res.duplicate && res.message ? res.message : "");
  }

  async function handleCnpjLookup() {
    setError("");
    setCnpjStatusMsg("");
    setCnpjLoading(true);
    try {
      const res = await lookupDocumentAction(docVal);
      if (!res.ok || !res.data) {
        setError(res.error || "Não foi possível validar/consultar este documento.");
        return;
      }
      const d = res.data;
      if (d.document) setDocVal(d.document);
      if (d.name) setNameVal(d.name);
      if (d.phone) setPhoneVal(d.phone);
      if (d.email) setEmailVal(d.email);
      if (d.ie) setIeVal(d.ie);
      if (d.address) setAddressVal(d.address);

      if (res.kind === "CPF") {
        setCnpjStatusMsg(
          res.foundInDb
            ? "CPF válido · Dados carregados do cadastro existente."
            : "CPF válido · Preencha o nome e os dados do cliente."
        );
      } else {
        if (customerType === "CONSUMIDOR_FINAL") setCustomerType("REVENDA");
        setCnpjStatusMsg(
          [
            d.situacaoCadastral ? `Situação: ${d.situacaoCadastral}` : null,
            d.taxRegime ? `Regime: ${d.taxRegime}` : null,
            d.ie ? `IE: ${d.ie}` : "IE não localizada na SEFAZ/CNPJ.ws (verifique se é Isento)",
          ]
            .filter(Boolean)
            .join(" · ")
        );
      }
      await verifyDuplicatePreview({
        name: d.name || nameVal,
        document: d.document || docVal,
        phone: d.phone || phoneVal,
      });
    } finally {
      setCnpjLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    submittingRef.current = true;
    setLoading(true);
    setError("");

    try {
      const formData = new FormData(e.currentTarget);
      formData.set("customerType", customerType);
      if (customerType === "FUNCIONARIO") {
        formData.set("creditLimit", creditLimit || "0");
      }
      const result = await createCustomer(formData);

      if (result.error) {
        setError(result.error);
        setLoading(false);
      } else {
        router.push("/customers");
      }
    } catch {
      setError("Falha de conexão ao salvar cliente. Verifique sua internet antes de tentar novamente.");
      setLoading(false);
    } finally {
      submittingRef.current = false;
    }
  }

  return (
    <div className="max-w-2xl mx-auto h-full flex flex-col gap-5 select-none pb-12">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href="/customers"
            className="p-2.5 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 text-gray-700 shadow-sm transition-colors"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-gray-900 tracking-tight">Novo Cliente</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Cadastre clientes Consumidor Final ou parceiros de Revenda / Atacado.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8">
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-600 rounded-xl text-sm font-semibold flex items-center gap-2">
            <AlertCircle size={20} className="shrink-0" />
            {error}
          </div>
        )}

        {!error && dupWarning && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-300 text-amber-800 rounded-xl text-sm font-semibold flex items-center gap-2">
            <AlertCircle size={20} className="shrink-0 text-amber-600" />
            <span>Atenção: {dupWarning}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="flex items-center gap-4 pb-6 border-b border-gray-100">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 flex items-center justify-center text-blue-600 border border-blue-100 shrink-0">
              <User size={28} />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">Dados e Perfil Comercial</h2>
              <p className="text-xs text-gray-500">
                Defina se o cliente compra para consumo próprio ou para revenda.
              </p>
            </div>
          </div>

          {/* FLAG: CONSUMIDOR FINAL vs CLIENTE REVENDA vs FUNCIONÁRIO */}
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
              Tipo / Classificação do Cliente *
            </label>
            <input type="hidden" name="customerType" value={customerType} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setCustomerType("CONSUMIDOR_FINAL")}
                className={`p-4 rounded-2xl border-2 text-left transition-all flex items-start gap-3 cursor-pointer ${
                  customerType === "CONSUMIDOR_FINAL"
                    ? "border-blue-600 bg-blue-50/70 shadow-xs"
                    : "border-gray-200 bg-gray-50/60 hover:border-gray-300"
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    customerType === "CONSUMIDOR_FINAL"
                      ? "bg-blue-600 text-white"
                      : "bg-white text-gray-500 border border-gray-200"
                  }`}
                >
                  <UserCheck size={20} />
                </div>
                <div>
                  <span className="block text-sm font-black text-gray-900">Consumidor Final</span>
                  <span className="block text-[11px] text-gray-500 mt-0.5">
                    Compra para uso/consumo próprio no varejo e balcão.
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCustomerType("REVENDA")}
                className={`p-4 rounded-2xl border-2 text-left transition-all flex items-start gap-3 cursor-pointer ${
                  customerType === "REVENDA"
                    ? "border-indigo-600 bg-indigo-50/70 shadow-xs"
                    : "border-gray-200 bg-gray-50/60 hover:border-gray-300"
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    customerType === "REVENDA"
                      ? "bg-indigo-600 text-white"
                      : "bg-white text-gray-500 border border-gray-200"
                  }`}
                >
                  <Store size={20} />
                </div>
                <div>
                  <span className="block text-sm font-black text-gray-900">
                    Cliente Revenda / Parceiro
                  </span>
                  <span className="block text-[11px] text-gray-500 mt-0.5">
                    Compra mercadorias para revender (Relatório de Revenda).
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCustomerType("FUNCIONARIO")}
                className={`p-4 rounded-2xl border-2 text-left transition-all flex items-start gap-3 cursor-pointer ${
                  customerType === "FUNCIONARIO"
                    ? "border-amber-600 bg-amber-50/80 shadow-xs"
                    : "border-gray-200 bg-gray-50/60 hover:border-gray-300"
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    customerType === "FUNCIONARIO"
                      ? "bg-amber-600 text-white"
                      : "bg-white text-gray-500 border border-gray-200"
                  }`}
                >
                  <Briefcase size={20} />
                </div>
                <div>
                  <span className="block text-sm font-black text-gray-900">
                    Funcionário (Crediário)
                  </span>
                  <span className="block text-[11px] text-gray-500 mt-0.5">
                    Libera compra em aberto no Crediário pelo PDV.
                  </span>
                </div>
              </button>
            </div>

            {customerType === "FUNCIONARIO" && (
              <div className="mt-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                <div>
                  <span className="block text-xs font-black text-amber-900 uppercase">
                    Limite de Crediário (Opcional)
                  </span>
                  <span className="text-[11px] text-amber-700">
                    Deixe 0 ou vazio para permitir compras sem teto fixo.
                  </span>
                </div>
                <div className="flex items-center gap-2 bg-white border border-amber-300 rounded-xl px-3 py-2">
                  <span className="text-xs font-bold text-amber-800">R$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value.replace(/[^0-9.,]/g, ""))}
                    placeholder="0,00"
                    className="w-28 text-right font-mono font-black text-sm text-gray-900 outline-none bg-transparent"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                Nome Completo / Razão Social *
              </label>
              <input
                name="name"
                type="text"
                required
                value={nameVal}
                onChange={(e) => setNameVal(e.target.value)}
                onBlur={() => void verifyDuplicatePreview()}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none transition-all text-sm font-medium placeholder:text-gray-400"
                placeholder="Ex: João da Silva ou Mercadinho São José LTDA"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Documento (CPF / CNPJ)
                </label>
                <div className="flex gap-2">
                  <input
                    name="document"
                    type="text"
                    value={docVal}
                    onChange={(e) => setDocVal(e.target.value)}
                    onBlur={() => void verifyDuplicatePreview()}
                    className="flex-1 bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none transition-all text-sm font-mono placeholder:text-gray-400"
                    placeholder="000.000.000-00 ou 00.000.000/0001-00"
                  />
                  <button
                    type="button"
                    disabled={
                      cnpjLoading ||
                      ![11, 14].includes(docVal.replace(/\D/g, "").length)
                    }
                    onClick={() => void handleCnpjLookup()}
                    className="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                    title="Validar CPF ou consultar CNPJ completo (Razão Social, IE, Endereço, E-mail e Telefone)"
                  >
                    {cnpjLoading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                    <span>{cnpjLoading ? "Buscando..." : "Buscar"}</span>
                  </button>
                </div>
                {cnpjStatusMsg && (
                  <p className="text-[11px] font-semibold text-indigo-700 mt-1.5">{cnpjStatusMsg}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Telefone / WhatsApp
                </label>
                <input
                  name="phone"
                  type="text"
                  value={phoneVal}
                  onChange={(e) => setPhoneVal(e.target.value)}
                  onBlur={() => void verifyDuplicatePreview()}
                  className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none transition-all text-sm font-mono placeholder:text-gray-400"
                  placeholder="(00) 00000-0000"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Email de Contato
                </label>
                <input
                  name="email"
                  type="email"
                  value={emailVal}
                  onChange={(e) => setEmailVal(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none transition-all text-sm font-medium placeholder:text-gray-400"
                  placeholder="cliente@email.com"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Inscrição Estadual (Opcional)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ieVal.trim().toUpperCase() === "ISENTO"}
                      onChange={(e) => setIeVal(e.target.checked ? "ISENTO" : "")}
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Contribuinte Isento</span>
                  </label>
                </div>
                <input
                  name="ie"
                  type="text"
                  value={ieVal}
                  readOnly={ieVal.trim().toUpperCase() === "ISENTO"}
                  onChange={(e) => setIeVal(e.target.value)}
                  className={`w-full border border-gray-200 focus:border-blue-500 text-gray-900 px-4 py-2.5 rounded-xl outline-none transition-all text-sm font-mono placeholder:text-gray-400 ${
                    ieVal.trim().toUpperCase() === "ISENTO" ? "bg-indigo-50 text-indigo-800 font-bold" : "bg-gray-50 focus:bg-white"
                  }`}
                  placeholder="Nº da IE ou marque Isento"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                Endereço de Entrega / Ponto Comercial
              </label>
              <input
                name="address"
                type="text"
                value={addressVal}
                onChange={(e) => setAddressVal(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none transition-all text-sm font-medium placeholder:text-gray-400"
                placeholder="Rua, Número, Bairro, Cidade - UF"
              />
            </div>
          </div>

          <div className="pt-6 border-t border-gray-100 flex justify-end gap-3">
            <Link
              href="/customers"
              className="px-5 py-2.5 rounded-xl font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors text-sm"
            >
              Cancelar
            </Link>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-700 transition-all flex items-center gap-2 shadow-md shadow-blue-500/20 disabled:opacity-50 text-sm cursor-pointer"
            >
              <Save size={18} />
              {loading ? "Salvando..." : "Salvar Cliente"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
