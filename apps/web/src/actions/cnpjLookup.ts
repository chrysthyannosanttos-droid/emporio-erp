"use server";

import { prisma } from "@emporio/database";
import { getSession } from "@/lib/session";
import { querySefazCadastroContribuinte } from "@/lib/sefazClient";

export interface CnpjLookupResult {
  name: string;
  tradeName: string;
  document: string;
  ie: string;
  taxRegime: string;
  situacaoCadastral: string;
  email: string;
  phone: string;
  address: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  zipCode: string;
  isIcmsContributor: boolean;
}

function formatCnpjDisplay(clean: string): string {
  return clean.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

function formatPhone(ddd?: string | null, tel?: string | null): string {
  const d = (ddd || "").replace(/\D/g, "");
  const t = (tel || "").replace(/\D/g, "");
  if (!d && !t) return "";
  if (d && t) return `(${d}) ${t}`;
  const full = d || t;
  if (full.length >= 10) {
    return `(${full.slice(0, 2)}) ${full.slice(2)}`;
  }
  return full;
}

/**
 * Consulta unificada de CNPJ (CNPJ.ws + BrasilAPI):
 * Traz Razão Social, Nome Fantasia, Inscrição Estadual (IE) ativa,
 * Regime Tributário, Situação Cadastral, Telefone, E-mail e Endereço completo.
 */
export async function lookupCnpjAction(rawCnpj: string): Promise<{
  ok: boolean;
  data?: CnpjLookupResult;
  error?: string;
}> {
  const clean = (rawCnpj || "").replace(/\D/g, "");
  if (clean.length !== 14) {
    return { ok: false, error: "Informe um CNPJ válido com 14 dígitos." };
  }

  let cnpjWsData: any = null;
  let brasilApiData: any = null;

  // 1. Consulta CNPJ.ws (principal: traz Inscrições Estaduais ativas + Simples/MEI + endereço)
  try {
    const res = await fetch(`https://publica.cnpj.ws/cnpj/${clean}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      cnpjWsData = await res.json();
    }
  } catch {
    // fallback abaixo
  }

  // 2. Consulta BrasilAPI (complemento ou fallback caso CNPJ.ws limite requisições)
  if (!cnpjWsData || !cnpjWsData.razao_social) {
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${clean}`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        brasilApiData = await res.json();
      }
    } catch {
      // ignora se ambas falharem
    }
  }

  if (!cnpjWsData && !brasilApiData) {
    return {
      ok: false,
      error: "Não foi possível consultar o CNPJ agora. Tente novamente em instantes.",
    };
  }

  const est = cnpjWsData?.estabelecimento || {};
  const ies: any[] = Array.isArray(est.inscricoes_estaduais) ? est.inscricoes_estaduais : [];
  const activeIeObj = ies.find((x) => x?.ativo === true) || ies[0];
  let ie = String(
    activeIeObj?.inscricao_estadual || brasilApiData?.inscricao_estadual || ""
  ).trim();

  const stateHint = est.estado?.sigla || brasilApiData?.uf || "AL";
  if (!ie) {
    try {
      const session = await getSession();
      if (session?.companyId) {
        const ccc = await querySefazCadastroContribuinte(session.companyId, clean, stateHint);
        if (ccc.found && ccc.ie) {
          ie = ccc.ie;
        }
      }
    } catch {}
  }

  const isMei =
    cnpjWsData?.simples?.mei === "Sim" || Boolean(brasilApiData?.opcao_pelo_mei);
  const isSimples =
    cnpjWsData?.simples?.simples === "Sim" ||
    cnpjWsData?.simples?.optante === "Sim" ||
    Boolean(brasilApiData?.opcao_pelo_simples);

  const taxRegime = isMei
    ? "MEI"
    : isSimples
    ? "Simples Nacional"
    : "Lucro Presumido";

  const street = [est.tipo_logradouro, est.logradouro]
    .filter(Boolean)
    .join(" ")
    .trim() || brasilApiData?.logradouro || "";
  const number = est.numero || brasilApiData?.numero || "S/N";
  const complement = est.complemento || brasilApiData?.complemento || "";
  const district = est.bairro || brasilApiData?.bairro || "";
  const city = est.cidade?.nome || brasilApiData?.municipio || "";
  const state = est.estado?.sigla || brasilApiData?.uf || "";
  const zipCode = (est.cep || brasilApiData?.cep || "").replace(/\D/g, "");

  const fullAddress = [
    street,
    number ? `Nº ${number}` : null,
    complement || null,
    district || null,
    city && state ? `${city} - ${state}` : city || state,
    zipCode ? `CEP ${zipCode}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  const phone =
    formatPhone(est.ddd1, est.telefone1) ||
    (brasilApiData?.ddd_telefone_1
      ? formatPhone(
          brasilApiData.ddd_telefone_1.slice(0, 2),
          brasilApiData.ddd_telefone_1.slice(2)
        )
      : "");

  const name = (
    cnpjWsData?.razao_social ||
    brasilApiData?.razao_social ||
    ""
  ).trim();
  const tradeName = (
    est.nome_fantasia ||
    brasilApiData?.nome_fantasia ||
    name
  ).trim();
  const email = (est.email || brasilApiData?.email || "").trim().toLowerCase();
  const situacaoCadastral = (
    est.situacao_cadastral ||
    brasilApiData?.descricao_situacao_cadastral ||
    ""
  ).trim();

  return {
    ok: true,
    data: {
      name,
      tradeName,
      document: formatCnpjDisplay(clean),
      ie,
      taxRegime,
      situacaoCadastral,
      email,
      phone,
      address: fullAddress,
      street,
      number,
      complement,
      district,
      city,
      state,
      zipCode,
      isIcmsContributor: Boolean(ie) || !isMei,
    },
  };
}

function isValidCpf(cpf: string): boolean {
  const clean = cpf.replace(/\D/g, "");
  if (clean.length !== 11 || /^(\d)\1{10}$/.test(clean)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(clean[i], 10) * (10 - i);
  let d1 = 11 - (sum % 11);
  if (d1 >= 10) d1 = 0;
  if (d1 !== parseInt(clean[9], 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(clean[i], 10) * (11 - i);
  let d2 = 11 - (sum % 11);
  if (d2 >= 10) d2 = 0;
  return d2 === parseInt(clean[10], 10);
}

function formatCpfDisplay(clean: string): string {
  return clean.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}

/**
 * Busca unificada sem custo para CPF (11 dígitos: validação oficial + busca no banco)
 * e CNPJ (14 dígitos: CNPJ.ws + BrasilAPI com IE ativa).
 */
export async function lookupDocumentAction(rawDoc: string): Promise<{
  ok: boolean;
  kind?: "CPF" | "CNPJ";
  foundInDb?: boolean;
  data?: Partial<CnpjLookupResult>;
  error?: string;
}> {
  const clean = (rawDoc || "").replace(/\D/g, "");

  if (clean.length === 14) {
    const res = await lookupCnpjAction(clean);
    return { ...res, kind: "CNPJ" };
  }

  if (clean.length === 11) {
    if (!isValidCpf(clean)) {
      return { ok: false, kind: "CPF", error: "CPF inválido. Verifique os dígitos informados." };
    }
    const formatted = formatCpfDisplay(clean);
    const session = await getSession();

    if (session?.companyId) {
      const existing = await prisma.customer.findFirst({
        where: {
          companyId: session.companyId,
          OR: [{ document: clean }, { document: formatted }],
        },
        select: {
          name: true,
          email: true,
          phone: true,
          address: true,
          ie: true,
        },
      });
      if (existing) {
        return {
          ok: true,
          kind: "CPF",
          foundInDb: true,
          data: {
            document: formatted,
            name: existing.name || "",
            email: existing.email || "",
            phone: existing.phone || "",
            address: existing.address || "",
            ie: existing.ie || "",
          },
        };
      }
    }

    return {
      ok: true,
      kind: "CPF",
      foundInDb: false,
      data: {
        document: formatted,
      },
    };
  }

  return {
    ok: false,
    error: "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.",
  };
}
