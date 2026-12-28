"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Save,
  User,
  AlertCircle,
  Store,
  UserCheck,
  Briefcase,
  Search,
  Loader2,
  MapPin,
  Wallet,
  Building2,
  CheckCircle2,
} from "lucide-react";
import { createCustomer, checkCustomerDuplicate, updateCustomer } from "@/actions/customer";
import { lookupDocumentAction } from "@/actions/cnpjLookup";

export interface CustomerFormInitialData {
  id?: string;
  name?: string;
  document?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  ie?: string | null;
  customerType?: "CONSUMIDOR_FINAL" | "REVENDA" | "FUNCIONARIO";
  creditLimit?: number;
  active?: boolean;
  region?: string | null;
  notes?: string | null;
}

interface CustomerFormTabsProps {
  mode: "create" | "edit";
  initialCustomer?: CustomerFormInitialData;
}

type TabKey = "geral" | "endereco" | "comercial";

export function CustomerFormTabs({ mode, initialCustomer }: CustomerFormTabsProps) {
  const router = useRouter();
  const submittingRef = useRef(false);

  const [activeTab, setActiveTab] = useState<TabKey>("geral");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [dupWarning, setDupWarning] = useState("");

  // Aba 1: Dados Gerais & Fiscais
  const [customerType, setCustomerType] = useState<"CONSUMIDOR_FINAL" | "REVENDA" | "FUNCIONARIO">(
    initialCustomer?.customerType || "CONSUMIDOR_FINAL"
  );
  const [active, setActive] = useState(initialCustomer?.active !== false);
  const [docVal, setDocVal] = useState(initialCustomer?.document || "");
  const [nameVal, setNameVal] = useState(initialCustomer?.name || "");
  const [ieVal, setIeVal] = useState(initialCustomer?.ie || "");
  const [docLoading, setDocLoading] = useState(false);
  const [docStatusMsg, setDocStatusMsg] = useState("");

  // Aba 2: Endereço & Contato
  const [phoneVal, setPhoneVal] = useState(initialCustomer?.phone || "");
  const [emailVal, setEmailVal] = useState(initialCustomer?.email || "");
  const [cepVal, setCepVal] = useState("");
  const [cepLoading, setCepLoading] = useState(false);
  const [streetVal, setStreetVal] = useState("");
  const [numberVal, setNumberVal] = useState("");
  const [complementVal, setComplementVal] = useState("");
  const [districtVal, setDistrictVal] = useState("");
  const [cityVal, setCityVal] = useState("");
  const [stateVal, setStateVal] = useState("");
  const [addressVal, setAddressVal] = useState(initialCustomer?.address || "");

  // Aba 3: Comercial & Crédito
  const [creditLimit, setCreditLimit] = useState(
    initialCustomer?.creditLimit ? String(initialCustomer.creditLimit) : ""
  );
  const [regionVal, setRegionVal] = useState(initialCustomer?.region || "");
  const [notesVal, setNotesVal] = useState(initialCustomer?.notes || "");

  const rebuildFullAddress = (parts: {
    street?: string;
    number?: string;
    complement?: string;
    district?: string;
    city?: string;
    state?: string;
    cep?: string;
  }) => {
    const built = [
      parts.street?.trim(),
      parts.number?.trim() ? `Nº ${parts.number.trim()}` : null,
      parts.complement?.trim() || null,
      parts.district?.trim() || null,
      parts.city?.trim() && parts.state?.trim()
        ? `${parts.city.trim()} - ${parts.state.trim().toUpperCase()}`
        : parts.city?.trim() || parts.state?.trim(),
      parts.cep?.replace(/\D/g, "") ? `CEP ${parts.cep.replace(/\D/g, "")}` : null,
    ]
      .filter(Boolean)
      .join(", ");
    if (built) setAddressVal(built);
  };

  async function verifyDuplicatePreview(next?: { name?: string; document?: string; phone?: string }) {
    if (mode === "edit") return;
    const res = await checkCustomerDuplicate({
      name: next?.name ?? nameVal,
      document: next?.document ?? docVal,
      phone: next?.phone ?? phoneVal,
    });
    setDupWarning(res.duplicate && res.message ? res.message : "");
  }

  async function handleDocumentLookup() {
    setError("");
    setDocStatusMsg("");
    setDocLoading(true);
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
      if (d.street) setStreetVal(d.street);
      if (d.number) setNumberVal(d.number);
      if (d.complement) setComplementVal(d.complement);
      if (d.district) setDistrictVal(d.district);
      if (d.city) setCityVal(d.city);
      if (d.state) setStateVal(d.state);
      if (d.zipCode) setCepVal(d.zipCode);
      if (d.address) setAddressVal(d.address);

      if (res.kind === "CPF") {
        setDocStatusMsg(
          res.foundInDb
            ? "CPF válido · Dados carregados do cadastro existente."
            : "CPF válido · Preencha o nome e os dados do cliente."
        );
      } else {
        if (customerType === "CONSUMIDOR_FINAL") setCustomerType("REVENDA");
        setDocStatusMsg(
          [
            d.situacaoCadastral ? `Situação: ${d.situacaoCadastral}` : null,
            d.taxRegime ? `Regime: ${d.taxRegime}` : null,
            d.ie ? `IE: ${d.ie}` : "IE não localizada (verifique se é Contribuinte Isento)",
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
      setDocLoading(false);
    }
  }

  async function handleCepLookup() {
    const cleanCep = cepVal.replace(/\D/g, "");
    if (cleanCep.length !== 8) return;
    setCepLoading(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.erro) return;
      const nextStreet = data.logradouro || streetVal;
      const nextDistrict = data.bairro || districtVal;
      const nextCity = data.localidade || cityVal;
      const nextState = data.uf || stateVal;
      setStreetVal(nextStreet);
      setDistrictVal(nextDistrict);
      setCityVal(nextCity);
      setStateVal(nextState);
      rebuildFullAddress({
        street: nextStreet,
        number: numberVal,
        complement: complementVal,
        district: nextDistrict,
        city: nextCity,
        state: nextState,
        cep: cleanCep,
      });
    } catch {
      // ignora erro de rede ViaCEP
    } finally {
      setCepLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    if (!nameVal.trim()) {
      setError("Informe o Nome Completo / Razão Social.");
      setActiveTab("geral");
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    setError("");
    setSuccessMsg("");

    try {
      if (mode === "edit" && initialCustomer?.id) {
        const res = await updateCustomer({
          id: initialCustomer.id,
          name: nameVal,
          document: docVal || null,
          email: emailVal || null,
          phone: phoneVal || null,
          address: addressVal || null,
          ie: ieVal || null,
          customerType,
          creditLimit: parseFloat(creditLimit.replace(",", ".")) || 0,
          active,
          region: regionVal || null,
          notes: notesVal || null,
        });
        if (!res.success) {
          setError(res.error || "Erro ao atualizar cliente.");
          return;
        }
        setSuccessMsg("Cliente atualizado com sucesso!");
        router.push("/customers");
        router.refresh();
      } else {
        const fd = new FormData();
        fd.set("name", nameVal);
        fd.set("document", docVal);
        fd.set("email", emailVal);
        fd.set("phone", phoneVal);
        fd.set("address", addressVal);
        fd.set("ie", ieVal);
        fd.set("customerType", customerType);
        fd.set("creditLimit", creditLimit || "0");
        fd.set("region", regionVal);
        fd.set("notes", notesVal);
        fd.set("active", String(active));

        const res = await createCustomer(fd);
        if (res.error) {
          setError(res.error);
          return;
        }
        setSuccessMsg("Cliente cadastrado com sucesso!");
        router.push("/customers");
        router.refresh();
      }
    } catch {
      setError("Falha de conexão ao salvar cliente. Tente novamente.");
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-16">
      {/* Cabeçalho da Aba */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/customers"
            className="p-2.5 rounded-xl bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 transition-colors shadow-2xs"
            title="Voltar para lista de clientes"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-gray-900 tracking-tight">
              {mode === "edit" ? `Editar Cliente: ${initialCustomer?.name || ""}` : "Novo Cadastro de Cliente"}
            </h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Cadastro completo organizado em abas (Dados Fiscais, Endereço/Contato e Comercial).
            </p>
          </div>
        </div>

        {/* Status Ativo / Inativo no topo */}
        <div className="flex items-center gap-3 bg-white border border-gray-200 rounded-2xl px-4 py-2.5 shadow-2xs self-start sm:self-auto">
          <span className={`text-xs font-extrabold ${active ? "text-emerald-700" : "text-rose-700"}`}>
            {active ? "CLIENTE ATIVO" : "CLIENTE INATIVO"}
          </span>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-10 h-5.5 bg-gray-300 rounded-full peer peer-checked:bg-emerald-600 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:after:translate-x-4.5" />
          </label>
        </div>
      </div>

      {/* Barra de Abas */}
      <div className="bg-white border border-gray-200 rounded-2xl p-1.5 flex flex-wrap gap-1.5 shadow-2xs">
        {[
          { key: "geral" as TabKey, label: "1. Dados Gerais & Fiscais", icon: <Building2 size={15} /> },
          { key: "endereco" as TabKey, label: "2. Endereço & Contato", icon: <MapPin size={15} /> },
          { key: "comercial" as TabKey, label: "3. Comercial, Crédito & Obs.", icon: <Wallet size={15} /> },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 min-w-[160px] py-2.5 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === tab.key
                ? "bg-blue-600 text-white shadow-sm"
                : "text-gray-600 hover:bg-gray-100"
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Formulário */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-5"
      >
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2">
            <AlertCircle size={18} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2">
            <CheckCircle2 size={18} className="shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {dupWarning && (
          <div className="bg-amber-50 border border-amber-300 text-amber-800 px-4 py-3 rounded-xl text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{dupWarning}</span>
          </div>
        )}

        {/* ── ABA 1: DADOS GERAIS & FISCAIS ── */}
        {activeTab === "geral" && (
          <div className="space-y-5">
            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 space-y-3">
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                Tipo / Classificação do Cliente *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setCustomerType("CONSUMIDOR_FINAL")}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-3 ${
                    customerType === "CONSUMIDOR_FINAL"
                      ? "border-blue-600 bg-blue-50 text-blue-900"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                  }`}
                >
                  <UserCheck size={18} />
                  <div>
                    <div className="font-bold text-sm">Consumidor Final</div>
                    <div className="text-[11px] opacity-75">Compra para uso próprio (PF)</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCustomerType("REVENDA")}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-3 ${
                    customerType === "REVENDA"
                      ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                  }`}
                >
                  <Store size={18} />
                  <div>
                    <div className="font-bold text-sm">Cliente Revenda / PJ</div>
                    <div className="text-[11px] opacity-75">CNPJ, Atacado & NF-e (DANFE)</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCustomerType("FUNCIONARIO")}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-3 ${
                    customerType === "FUNCIONARIO"
                      ? "border-amber-600 bg-amber-50 text-amber-900"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                  }`}
                >
                  <Briefcase size={18} />
                  <div>
                    <div className="font-bold text-sm">Funcionário</div>
                    <div className="text-[11px] opacity-75">Crediário interno folha</div>
                  </div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Documento (CPF / CNPJ)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={docVal}
                    onChange={(e) => setDocVal(e.target.value)}
                    onBlur={() => void verifyDuplicatePreview()}
                    className="flex-1 bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none text-sm font-mono"
                    placeholder="000.000.000-00 ou 00.000.000/0001-00"
                  />
                  <button
                    type="button"
                    disabled={docLoading || ![11, 14].includes(docVal.replace(/\D/g, "").length)}
                    onClick={() => void handleDocumentLookup()}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                    title="Validar CPF ou buscar CNPJ completo na SEFAZ/Receita"
                  >
                    {docLoading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                    <span>{docLoading ? "Buscando..." : "Buscar"}</span>
                  </button>
                </div>
                {docStatusMsg && (
                  <p className="text-[11px] font-semibold text-indigo-700 mt-1.5">{docStatusMsg}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Inscrição Estadual (IE)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ieVal.trim().toUpperCase() === "ISENTO"}
                      onChange={(e) => setIeVal(e.target.checked ? "ISENTO" : "")}
                      className="rounded border-gray-300 text-indigo-600"
                    />
                    <span>Contribuinte Isento</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={ieVal}
                  readOnly={ieVal.trim().toUpperCase() === "ISENTO"}
                  onChange={(e) => setIeVal(e.target.value)}
                  className={`w-full border border-gray-200 focus:border-blue-500 text-gray-900 px-4 py-2.5 rounded-xl outline-none text-sm font-mono ${
                    ieVal.trim().toUpperCase() === "ISENTO"
                      ? "bg-indigo-50 text-indigo-800 font-bold"
                      : "bg-gray-50 focus:bg-white"
                  }`}
                  placeholder="Nº da IE ou marque Contribuinte Isento"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                Nome Completo / Razão Social *
              </label>
              <input
                type="text"
                required
                value={nameVal}
                onChange={(e) => setNameVal(e.target.value)}
                onBlur={() => void verifyDuplicatePreview()}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none text-sm font-medium"
                placeholder="Ex: João da Silva ou Panificação Jaraguá LTDA"
              />
            </div>
          </div>
        )}

        {/* ── ABA 2: ENDEREÇO & CONTATO ── */}
        {activeTab === "endereco" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Telefone / WhatsApp
                </label>
                <input
                  type="text"
                  value={phoneVal}
                  onChange={(e) => setPhoneVal(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none text-sm font-mono"
                  placeholder="(82) 99999-9999"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  E-mail (para envio automático da DANFE)
                </label>
                <input
                  type="email"
                  value={emailVal}
                  onChange={(e) => setEmailVal(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white text-gray-900 px-4 py-2.5 rounded-xl outline-none text-sm"
                  placeholder="cliente@empresa.com.br"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 border-t border-gray-100">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  CEP (Busca Automática)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={cepVal}
                    onChange={(e) => setCepVal(e.target.value)}
                    onBlur={() => void handleCepLookup()}
                    className="flex-1 min-w-0 bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl px-3 py-2.5 text-sm font-mono outline-none"
                    placeholder="57000-000"
                  />
                  <button
                    type="button"
                    disabled={cepLoading}
                    onClick={() => void handleCepLookup()}
                    className="px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer"
                  >
                    {cepLoading ? "..." : "CEP"}
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Logradouro / Rua / Avenida
                </label>
                <input
                  type="text"
                  value={streetVal}
                  onChange={(e) => {
                    setStreetVal(e.target.value);
                    rebuildFullAddress({
                      street: e.target.value,
                      number: numberVal,
                      complement: complementVal,
                      district: districtVal,
                      city: cityVal,
                      state: stateVal,
                      cep: cepVal,
                    });
                  }}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm outline-none"
                  placeholder="Av. Engenheiro Mário de Gusmão"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Número
                </label>
                <input
                  type="text"
                  value={numberVal}
                  onChange={(e) => {
                    setNumberVal(e.target.value);
                    rebuildFullAddress({
                      street: streetVal,
                      number: e.target.value,
                      complement: complementVal,
                      district: districtVal,
                      city: cityVal,
                      state: stateVal,
                      cep: cepVal,
                    });
                  }}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm outline-none"
                  placeholder="290"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Complemento
                </label>
                <input
                  type="text"
                  value={complementVal}
                  onChange={(e) => {
                    setComplementVal(e.target.value);
                    rebuildFullAddress({
                      street: streetVal,
                      number: numberVal,
                      complement: e.target.value,
                      district: districtVal,
                      city: cityVal,
                      state: stateVal,
                      cep: cepVal,
                    });
                  }}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm outline-none"
                  placeholder="Sala, Loja..."
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Bairro
                </label>
                <input
                  type="text"
                  value={districtVal}
                  onChange={(e) => {
                    setDistrictVal(e.target.value);
                    rebuildFullAddress({
                      street: streetVal,
                      number: numberVal,
                      complement: complementVal,
                      district: e.target.value,
                      city: cityVal,
                      state: stateVal,
                      cep: cepVal,
                    });
                  }}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm outline-none"
                  placeholder="Ponta Verde"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Cidade
                </label>
                <input
                  type="text"
                  value={cityVal}
                  onChange={(e) => {
                    setCityVal(e.target.value);
                    rebuildFullAddress({
                      street: streetVal,
                      number: numberVal,
                      complement: complementVal,
                      district: districtVal,
                      city: e.target.value,
                      state: stateVal,
                      cep: cepVal,
                    });
                  }}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm outline-none"
                  placeholder="Maceió"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  UF
                </label>
                <input
                  type="text"
                  maxLength={2}
                  value={stateVal}
                  onChange={(e) => {
                    setStateVal(e.target.value.toUpperCase());
                    rebuildFullAddress({
                      street: streetVal,
                      number: numberVal,
                      complement: complementVal,
                      district: districtVal,
                      city: cityVal,
                      state: e.target.value.toUpperCase(),
                      cep: cepVal,
                    });
                  }}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm uppercase font-mono outline-none"
                  placeholder="AL"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                Endereço Completo (utilizado na DANFE / Entrega)
              </label>
              <input
                type="text"
                value={addressVal}
                onChange={(e) => setAddressVal(e.target.value)}
                className="w-full bg-blue-50/40 border border-blue-200 focus:border-blue-500 text-gray-900 px-4 py-2.5 rounded-xl outline-none text-sm font-medium"
                placeholder="Rua, Número, Bairro, Cidade - UF, CEP"
              />
            </div>
          </div>
        )}

        {/* ── ABA 3: COMERCIAL, CRÉDITO & OBSERVAÇÕES ── */}
        {activeTab === "comercial" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Limite de Crédito / Crediário (R$)
                </label>
                <input
                  type="text"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm font-mono outline-none"
                  placeholder="0,00 (0 = sem teto fixo)"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Região / Rota de Atendimento
                </label>
                <input
                  type="text"
                  value={regionVal}
                  onChange={(e) => setRegionVal(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm outline-none"
                  placeholder="Ex: Maceió - Ponta Verde / Rota Agreste"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                Observações Gerais
              </label>
              <textarea
                rows={4}
                value={notesVal}
                onChange={(e) => setNotesVal(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm outline-none"
                placeholder="Condições de pagamento, horários de entrega, referências comerciais..."
              />
            </div>
          </div>
        )}

        {/* Rodapé */}
        <div className="pt-5 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-gray-500 flex items-center gap-1.5">
            <User size={14} />
            <span>Navegue pelas 3 abas acima antes de salvar.</span>
          </div>
          <div className="flex items-center gap-3">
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
              <span>{loading ? "Salvando..." : mode === "edit" ? "Salvar Alterações" : "Salvar Cliente"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
