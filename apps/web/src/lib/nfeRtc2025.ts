export interface RtcClassificationOption {
  cst: string;
  cClassTrib: string;
  label: string;
  description: string;
}

/**
 * Principais enquadramentos oficiais da NT 2025.002-RTC (LC 214/2025).
 * Os 3 primeiros dígitos do cClassTrib correspondem ao CST do IBS/CBS.
 */
export const RTC_CLASS_OPTIONS: RtcClassificationOption[] = [
  {
    cst: "000",
    cClassTrib: "000001",
    label: "000 / 000001 — Tributação Integral (IBS/CBS)",
    description: "Operações tributadas integralmente pelo IBS e pela CBS.",
  },
  {
    cst: "200",
    cClassTrib: "200001",
    label: "200 / 200001 — Alíquota Reduzida (LC 214/2025)",
    description: "Produtos com redução de alíquota (ex.: cesta básica, alimentos, insumos agro).",
  },
  {
    cst: "400",
    cClassTrib: "400001",
    label: "400 / 400001 — Isenção",
    description: "Operações isentas de IBS e CBS conforme LC 214/2025.",
  },
  {
    cst: "410",
    cClassTrib: "410001",
    label: "410 / 410001 — Imunidade / Não Incidência",
    description: "Operações imunes ou não alcançadas pela incidência do IBS/CBS.",
  },
  {
    cst: "510",
    cClassTrib: "510001",
    label: "510 / 510001 — Diferimento",
    description: "Diferimento do recolhimento do IBS/CBS para etapa posterior.",
  },
  {
    cst: "550",
    cClassTrib: "550001",
    label: "550 / 550001 — Suspensão",
    description: "Suspensão da exigibilidade do IBS/CBS na operação.",
  },
  {
    cst: "620",
    cClassTrib: "620001",
    label: "620 / 620001 — Tributação Monofásica",
    description: "Combustíveis e demais itens sujeitos à tributação monofásica.",
  },
  {
    cst: "800",
    cClassTrib: "800001",
    label: "800 / 800001 — Transferência de Crédito / Ajuste",
    description: "Operações específicas de transferência de crédito ou ajuste.",
  },
];

export interface RtcXmlTotals {
  hasRtcTags: boolean;
  vBCIBSCBS: number;
  vIBSUF: number;
  vIBSMun: number;
  vIBS: number;
  vCBS: number;
  vIS: number;
  vNFTot: number | null;
}

export interface RtcItemParsed {
  cstIbsCbs: string | null;
  cClassTrib: string | null;
  vBC: number;
  pIBSUF: number;
  vIBSUF: number;
  pIBSMun: number;
  vIBSMun: number;
  vIBS: number;
  pCBS: number;
  vCBS: number;
  cstIs: string | null;
  cClassTribIs: string | null;
  vBCIS: number;
  pIS: number;
  vIS: number;
}

function matchTagNumber(xml: string, tag: string): number {
  const m = xml.match(new RegExp(`<${tag}>\\s*([\\d.,-]+)\\s*</${tag}>`, "i"));
  if (!m) return 0;
  const n = parseFloat(m[1].replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function matchTagText(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<${tag}>\\s*([^<]+?)\\s*</${tag}>`, "i"));
  return m ? m[1].trim() : null;
}

/**
 * Extrai os totalizadores reais da Reforma Tributária (NT 2025.002-RTC) de um XML NF-e/NFC-e.
 * Se o XML for do layout anterior sem <IBSCBS>/<IBSCBSTot>/<ISTot>, retorna zeros reais sem inventar dados.
 */
export function extractRtcTotalsFromXml(xml: string): RtcXmlTotals {
  if (!xml) {
    return {
      hasRtcTags: false,
      vBCIBSCBS: 0,
      vIBSUF: 0,
      vIBSMun: 0,
      vIBS: 0,
      vCBS: 0,
      vIS: 0,
      vNFTot: null,
    };
  }

  const ibsCbsTotMatch = xml.match(/<IBSCBSTot>([\s\S]*?)<\/IBSCBSTot>/i);
  const isTotMatch = xml.match(/<ISTot>([\s\S]*?)<\/ISTot>/i);
  const vNFTotRaw = matchTagText(xml, "vNFTot");
  const hasAnyItemRtc = /<IBSCBS>|<IS>/i.test(xml);

  let vBCIBSCBS = 0;
  let vIBSUF = 0;
  let vIBSMun = 0;
  let vIBS = 0;
  let vCBS = 0;

  if (ibsCbsTotMatch) {
    const block = ibsCbsTotMatch[1];
    vBCIBSCBS = matchTagNumber(block, "vBCIBSCBS");
    vIBSUF = matchTagNumber(block, "vIBSUF");
    vIBSMun = matchTagNumber(block, "vIBSMun");
    vIBS = matchTagNumber(block, "vIBS") || Number((vIBSUF + vIBSMun).toFixed(2));
    vCBS = matchTagNumber(block, "vCBS");
  } else if (hasAnyItemRtc) {
    const detBlocks = xml.match(/<det\b[\s\S]*?<\/det>/gi) || [];
    for (const det of detBlocks) {
      const item = extractRtcItemFromDetXml(det);
      vBCIBSCBS += item.vBC;
      vIBSUF += item.vIBSUF;
      vIBSMun += item.vIBSMun;
      vIBS += item.vIBS;
      vCBS += item.vCBS;
    }
  }

  const vIS = isTotMatch ? matchTagNumber(isTotMatch[1], "vIS") : 0;

  return {
    hasRtcTags: Boolean(ibsCbsTotMatch || isTotMatch || hasAnyItemRtc),
    vBCIBSCBS: Number(vBCIBSCBS.toFixed(2)),
    vIBSUF: Number(vIBSUF.toFixed(2)),
    vIBSMun: Number(vIBSMun.toFixed(2)),
    vIBS: Number(vIBS.toFixed(2)),
    vCBS: Number(vCBS.toFixed(2)),
    vIS: Number(vIS.toFixed(2)),
    vNFTot: vNFTotRaw ? Number(parseFloat(vNFTotRaw.replace(",", ".")).toFixed(2)) : null,
  };
}

/**
 * Extrai os campos reais de IBS, CBS e IS de um bloco <det>...</det> de NF-e recebida.
 */
export function extractRtcItemFromDetXml(detXml: string): RtcItemParsed {
  const ibsCbsMatch = detXml.match(/<IBSCBS>([\s\S]*?)<\/IBSCBS>/i);
  const isMatch = detXml.match(/<IS>([\s\S]*?)<\/IS>/i);

  let cstIbsCbs: string | null = null;
  let cClassTrib: string | null = null;
  let vBC = 0;
  let pIBSUF = 0;
  let vIBSUF = 0;
  let pIBSMun = 0;
  let vIBSMun = 0;
  let vIBS = 0;
  let pCBS = 0;
  let vCBS = 0;

  if (ibsCbsMatch) {
    const b = ibsCbsMatch[1];
    cstIbsCbs = matchTagText(b, "CST");
    cClassTrib = matchTagText(b, "cClassTrib");
    vBC = matchTagNumber(b, "vBC");
    pIBSUF = matchTagNumber(b, "pIBSUF");
    vIBSUF = matchTagNumber(b, "vIBSUF");
    pIBSMun = matchTagNumber(b, "pIBSMun");
    vIBSMun = matchTagNumber(b, "vIBSMun");
    vIBS = matchTagNumber(b, "vIBS") || Number((vIBSUF + vIBSMun).toFixed(2));
    pCBS = matchTagNumber(b, "pCBS");
    vCBS = matchTagNumber(b, "vCBS");
  }

  let cstIs: string | null = null;
  let cClassTribIs: string | null = null;
  let vBCIS = 0;
  let pIS = 0;
  let vIS = 0;

  if (isMatch) {
    const b = isMatch[1];
    cstIs = matchTagText(b, "CSTIS");
    cClassTribIs = matchTagText(b, "cClassTribIS");
    vBCIS = matchTagNumber(b, "vBCIS");
    pIS = matchTagNumber(b, "pIS");
    vIS = matchTagNumber(b, "vIS");
  }

  return {
    cstIbsCbs,
    cClassTrib,
    vBC,
    pIBSUF,
    vIBSUF,
    pIBSMun,
    vIBSMun,
    vIBS,
    pCBS,
    vCBS,
    cstIs,
    cClassTribIs,
    vBCIS,
    pIS,
    vIS,
  };
}

export interface RtcItemBuildInput {
  vProdNet: number;
  cstIbsCbs?: string | null;
  cClassTrib?: string | null;
  ibsRate?: number;
  ibsUfRate?: number;
  ibsMunRate?: number;
  cbsRate?: number;
  cstIs?: string | null;
  cClassTribIs?: string | null;
  isRate?: number;
}

export interface RtcItemBuildResult {
  xmlFragment: string;
  vBC: number;
  vIBSUF: number;
  vIBSMun: number;
  vIBS: number;
  vCBS: number;
  vIS: number;
}

/**
 * Monta os grupos XML <IS> e <IBSCBS> (Grupo UB - NT 2025.002-RTC) apenas quando há
 * classificação ou alíquota configurada no item, sem gerar tags com valores fictícios.
 */
export function buildRtcItemXml(input: RtcItemBuildInput): RtcItemBuildResult {
  const vBC = Number(Math.max(0, input.vProdNet).toFixed(2));
  let xmlFragment = "";

  // 1. Imposto Seletivo (<IS>)
  const pIS = Number(input.isRate || 0);
  const hasIs = pIS > 0 || Boolean(input.cstIs && input.cClassTribIs);
  let vIS = 0;
  if (hasIs && vBC > 0) {
    const cstIs = (input.cstIs || "000").padStart(3, "0").slice(0, 3);
    const cClassIs = (input.cClassTribIs || "000001").padStart(6, "0").slice(0, 6);
    vIS = Number(((vBC * pIS) / 100).toFixed(2));
    xmlFragment +=
      `<IS>` +
      `<CSTIS>${cstIs}</CSTIS>` +
      `<cClassTribIS>${cClassIs}</cClassTribIS>` +
      `<vBCIS>${vBC.toFixed(2)}</vBCIS>` +
      `<pIS>${pIS.toFixed(4)}</pIS>` +
      `<vIS>${vIS.toFixed(2)}</vIS>` +
      `</IS>`;
  }

  // 2. IBS e CBS (<IBSCBS> - Grupo UB)
  const totalIbsInput = Number(input.ibsRate || 0);
  const pIBSUF =
    Number(input.ibsUfRate || 0) > 0
      ? Number(input.ibsUfRate)
      : totalIbsInput > 0
      ? totalIbsInput
      : 0;
  const pIBSMun = Number(input.ibsMunRate || 0);
  const pCBS = Number(input.cbsRate || 0);

  const hasIbsCbs =
    pIBSUF > 0 ||
    pIBSMun > 0 ||
    pCBS > 0 ||
    Boolean(input.cstIbsCbs && input.cClassTrib);

  let vIBSUF = 0;
  let vIBSMun = 0;
  let vIBS = 0;
  let vCBS = 0;

  if (hasIbsCbs) {
    const cst = (input.cstIbsCbs || "000").padStart(3, "0").slice(0, 3);
    const cClassTrib = (input.cClassTrib || `${cst}001`).padStart(6, "0").slice(0, 6);
    vIBSUF = Number(((vBC * pIBSUF) / 100).toFixed(2));
    vIBSMun = Number(((vBC * pIBSMun) / 100).toFixed(2));
    vIBS = Number((vIBSUF + vIBSMun).toFixed(2));
    vCBS = Number(((vBC * pCBS) / 100).toFixed(2));

    xmlFragment +=
      `<IBSCBS>` +
      `<CST>${cst}</CST>` +
      `<cClassTrib>${cClassTrib}</cClassTrib>` +
      `<gIBSCBS>` +
      `<vBC>${vBC.toFixed(2)}</vBC>` +
      `<gIBSUF>` +
      `<pIBSUF>${pIBSUF.toFixed(4)}</pIBSUF>` +
      `<vIBSUF>${vIBSUF.toFixed(2)}</vIBSUF>` +
      `</gIBSUF>` +
      `<gIBSMun>` +
      `<pIBSMun>${pIBSMun.toFixed(4)}</pIBSMun>` +
      `<vIBSMun>${vIBSMun.toFixed(2)}</vIBSMun>` +
      `</gIBSMun>` +
      `<vIBS>${vIBS.toFixed(2)}</vIBS>` +
      `<gCBS>` +
      `<pCBS>${pCBS.toFixed(4)}</pCBS>` +
      `<vCBS>${vCBS.toFixed(2)}</vCBS>` +
      `</gCBS>` +
      `</gIBSCBS>` +
      `</IBSCBS>`;
  }

  return {
    xmlFragment,
    vBC,
    vIBSUF,
    vIBSMun,
    vIBS,
    vCBS,
    vIS,
  };
}

/**
 * Monta os totalizadores <ISTot>, <IBSCBSTot> e <vNFTot> dentro de <total> conforme NT 2025.002-RTC.
 */
export function buildRtcTotalsXml(params: {
  hasAnyIbsCbs: boolean;
  hasAnyIs: boolean;
  vBCIBSCBS: number;
  vIBSUF: number;
  vIBSMun: number;
  vIBS: number;
  vCBS: number;
  vIS: number;
  vNF: number;
}): string {
  let xml = "";

  if (params.hasAnyIs) {
    xml += `<ISTot><vIS>${params.vIS.toFixed(2)}</vIS></ISTot>`;
  }

  if (params.hasAnyIbsCbs) {
    xml +=
      `<IBSCBSTot>` +
      `<vBCIBSCBS>${params.vBCIBSCBS.toFixed(2)}</vBCIBSCBS>` +
      `<gIBS>` +
      `<gIBSUF><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSUF>${params.vIBSUF.toFixed(2)}</vIBSUF></gIBSUF>` +
      `<gIBSMun><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSMun>${params.vIBSMun.toFixed(2)}</vIBSMun></gIBSMun>` +
      `<vIBS>${params.vIBS.toFixed(2)}</vIBS>` +
      `<vCredPres>0.00</vCredPres>` +
      `<vCredPresCondSus>0.00</vCredPresCondSus>` +
      `</gIBS>` +
      `<gCBS>` +
      `<vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vCBS>${params.vCBS.toFixed(2)}</vCBS>` +
      `<vCredPres>0.00</vCredPres>` +
      `<vCredPresCondSus>0.00</vCredPresCondSus>` +
      `</gCBS>` +
      `</IBSCBSTot>`;

    const vNFTot = Number((params.vNF + params.vIBS + params.vCBS + params.vIS).toFixed(2));
    xml += `<vNFTot>${vNFTot.toFixed(2)}</vNFTot>`;
  }

  return xml;
}
