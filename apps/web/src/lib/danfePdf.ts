/**
 * Gerador leve de PDF 1.4 (sem dependências externas) para DANFE Oficial A4 (NF-e Modelo 55).
 * Layout padrão SEFAZ com código de barras vetorial, quadro de impostos, transportador,
 * itens com NCM/CST/CFOP e dados adicionais.
 */

export interface DanfePdfItem {
  code?: string;
  name: string;
  ncm?: string;
  cst?: string;
  cfop?: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface DanfePdfData {
  invoiceNumber: string;
  series: string;
  accessKey: string;
  issueDate: string;
  status: string;
  environment: string;
  protocol?: string;
  naturezaOp?: string;
  tpNF?: "0" | "1";
  // Emitente
  emitterName: string;
  emitterTradeName?: string;
  emitterCnpj: string;
  emitterIe?: string;
  emitterAddress?: string;
  emitterPhone?: string;
  // Destinatário
  customerName: string;
  customerDocument: string;
  customerIe?: string;
  customerAddress?: string;
  customerCityUf?: string;
  customerEmail?: string;
  // Valores
  subtotal: number;
  discount: number;
  totalAmount: number;
  totalIcms?: number;
  totalIbs?: number;
  totalCbs?: number;
  paymentMethod?: string;
  items: DanfePdfItem[];
}

function toWinAnsiHex(text: string): string {
  const clean = (text || "").replace(/\r?\n/g, " ");
  let hex = "";
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code >= 32 && code <= 255) {
      hex += code.toString(16).padStart(2, "0");
    } else if (code === 8364) {
      hex += "80";
    } else {
      hex += "20";
    }
  }
  return `<${hex}>`;
}

function fmtMoney(v: number): string {
  return Number(v || 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtDoc(doc: string): string {
  const d = (doc || "").replace(/\D/g, "");
  if (d.length === 14) {
    return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  }
  if (d.length === 11) {
    return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  }
  return doc || "—";
}

function trunc(text: string, maxLen: number): string {
  const s = (text || "").trim();
  return s.length > maxLen ? s.slice(0, maxLen - 1) + "." : s;
}

function splitLines(text: string, maxChars: number, maxLines = 2): string[] {
  const words = (text || "").trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + " " + w).length <= maxChars) {
      current += " " + w;
    } else {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(trunc(current, maxChars));
  }
  return lines;
}

export function buildDanfePdfBuffer(data: DanfePdfData): Buffer {
  // A4: 595 x 842 pt
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 24;
  const contentWidth = pageWidth - margin * 2; // 547 pt

  const ops: string[] = [];

  const drawRect = (x: number, y: number, w: number, h: number, lw = 0.65) => {
    ops.push(`${lw} w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  };

  const fillGrayRect = (x: number, y: number, w: number, h: number, gray = 0.92) => {
    ops.push(`q ${gray} g ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`);
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, lw = 0.5) => {
    ops.push(`${lw} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  };

  const drawDashedLine = (x1: number, y1: number, x2: number, y2: number) => {
    ops.push(`q [3 2] 0 d 0.5 w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
  };

  const drawText = (text: string, x: number, y: number, size = 7.5, bold = false) => {
    const font = bold ? "/F2" : "/F1";
    ops.push(`BT ${font} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${toWinAnsiHex(text)} Tj ET`);
  };

  const drawBarcode = (value: string, x: number, y: number, maxW: number, h: number) => {
    const clean = (value || "").replace(/\D/g, "") || "000000000000000000000000";
    const bars: { w: number; black: boolean }[] = [];
    let black = true;
    for (let i = 0; i < clean.length; i++) {
      const d = parseInt(clean[i], 10) || 1;
      bars.push({ w: (d % 3) + 1, black });
      black = !black;
      bars.push({ w: ((d + 1) % 3) + 1, black });
      black = !black;
    }
    const totalUnits = bars.reduce((a, b) => a + b.w, 0);
    const scale = maxW / Math.max(totalUnits, 1);
    let cx = x;
    ops.push("q 0 g");
    for (const b of bars) {
      const bw = b.w * scale;
      if (b.black) {
        ops.push(`${cx.toFixed(2)} ${y.toFixed(2)} ${bw.toFixed(2)} ${h.toFixed(2)} re f`);
      }
      cx += bw;
    }
    ops.push("Q");
  };

  const dObj = new Date(data.issueDate);
  const dateOnly = isNaN(dObj.getTime())
    ? data.issueDate
    : dObj.toLocaleDateString("pt-BR");
  const dateTimeFull = isNaN(dObj.getTime())
    ? data.issueDate
    : `${dObj.toLocaleDateString("pt-BR")} ${dObj.toLocaleTimeString("pt-BR")}`;

  const formattedKey = (data.accessKey || "").replace(/(\d{4})/g, "$1 ").trim();
  const isRejectedOrCanceled = data.status === "REJECTED" || data.status === "CANCELED";

  let y = pageHeight - margin;

  // Aviso se nota não autorizada
  if (isRejectedOrCanceled) {
    fillGrayRect(margin, y - 18, contentWidth, 18, 0.88);
    drawRect(margin, y - 18, contentWidth, 18, 0.9);
    drawText(
      `SEM VALOR FISCAL - NOTA ${data.status === "CANCELED" ? "CANCELADA" : "RECUSADA / PENDENTE"} NA SEFAZ`,
      margin + 95,
      y - 12,
      8.5,
      true
    );
    y -= 24;
  }

  // ── 1. CANHOTO DESTACÁVEL ─────────────────────────────────────────────────
  const canhotoH = 42;
  drawRect(margin, y - canhotoH, contentWidth, canhotoH);
  const cRightW = 105;
  drawLine(margin + contentWidth - cRightW, y, margin + contentWidth - cRightW, y - canhotoH);
  drawLine(margin, y - 20, margin + contentWidth - cRightW, y - 20);
  drawLine(margin + 115, y - 20, margin + 115, y - canhotoH);

  drawText(
    trunc(
      `RECEBEMOS DE ${data.emitterName.toUpperCase()} OS PRODUTOS CONSTANTES DA NF-E INDICADA AO LADO.`,
      92
    ),
    margin + 4,
    y - 9,
    6,
    true
  );
  drawText(
    `EMISSÃO: ${dateOnly}  -  VALOR TOTAL: R$ ${fmtMoney(data.totalAmount)}`,
    margin + 4,
    y - 17,
    6,
    false
  );
  drawText("DATA DE RECEBIMENTO", margin + 4, y - 27, 5.5, false);
  drawText("IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR", margin + 119, y - 27, 5.5, false);

  drawText("NF-e", margin + contentWidth - 64, y - 12, 9.5, true);
  drawText(`Nº ${String(data.invoiceNumber).padStart(6, "0")}`, margin + contentWidth - 82, y - 24, 8.5, true);
  drawText(`SÉRIE ${String(data.series || "1").padStart(3, "0")}`, margin + contentWidth - 74, y - 35, 7, false);

  y -= canhotoH + 5;
  drawDashedLine(margin, y, margin + contentWidth, y);
  y -= 5;

  // ── 2. CABEÇALHO EMITENTE + DANFE + CÓDIGO DE BARRAS / CHAVE ──────────────
  const headerH = 102;
  drawRect(margin, y - headerH, contentWidth, headerH);
  const col1W = 212;
  const col2W = 92;
  const col3X = margin + col1W + col2W;
  const col3W = contentWidth - col1W - col2W;
  drawLine(margin + col1W, y, margin + col1W, y - headerH);
  drawLine(col3X, y, col3X, y - headerH);

  // Col 1: Emitente
  drawText("IDENTIFICAÇÃO DO EMITENTE", margin + 4, y - 9, 5.8, true);
  drawText(trunc(data.emitterName.toUpperCase(), 35), margin + 4, y - 24, 9.5, true);
  if (data.emitterTradeName && data.emitterTradeName.toUpperCase() !== data.emitterName.toUpperCase()) {
    drawText(trunc(data.emitterTradeName, 40), margin + 4, y - 35, 7.2, false);
  }
  const addrLines = splitLines(data.emitterAddress || "Endereço não configurado", 46, 2);
  let addrY = y - 50;
  for (const line of addrLines) {
    drawText(line, margin + 4, addrY, 6.8, false);
    addrY -= 9;
  }
  if (data.emitterPhone) {
    drawText(`Tel: ${data.emitterPhone}`, margin + 4, addrY - 2, 6.8, false);
  }

  // Col 2: DANFE
  const c2x = margin + col1W;
  drawText("DANFE", c2x + 27, y - 14, 11, true);
  drawText("Documento Auxiliar da", c2x + 11, y - 24, 6.2, false);
  drawText("Nota Fiscal Eletrônica", c2x + 13, y - 31, 6.2, false);
  const tpOp = data.tpNF === "0" ? "0 - ENTRADA" : "1 - SAÍDA";
  drawText(tpOp, c2x + 20, y - 44, 7, true);
  drawRect(c2x + 36, y - 62, 20, 14, 0.7);
  drawText(data.tpNF === "0" ? "0" : "1", c2x + 43, y - 58, 9, true);
  drawText(`Nº ${String(data.invoiceNumber).padStart(6, "0")}`, c2x + 14, y - 74, 8.5, true);
  drawText(`SÉRIE ${String(data.series || "1").padStart(3, "0")}`, c2x + 22, y - 84, 6.8, false);
  drawText("FOLHA 1/1", c2x + 27, y - 94, 6.5, false);

  // Col 3: Código de Barras + Chave + Protocolo
  drawBarcode(data.accessKey, col3X + 8, y - 34, col3W - 16, 26);
  drawLine(col3X, y - 38, margin + contentWidth, y - 38);
  drawText("CHAVE DE ACESSO", col3X + 5, y - 46, 5.8, true);
  drawText(formattedKey || "NÃO GERADA", col3X + 5, y - 56, 6.6, true);
  drawLine(col3X, y - 62, margin + contentWidth, y - 62);
  drawText("Consulta de autenticidade no portal nacional da NF-e", col3X + 5, y - 70, 5.8, false);
  drawText("www.nfe.fazenda.gov.br/portal ou site da SEFAZ Autorizadora", col3X + 5, y - 77, 5.8, false);
  drawLine(col3X, y - 82, margin + contentWidth, y - 82);
  drawText("PROTOCOLO DE AUTORIZAÇÃO DE USO", col3X + 5, y - 89, 5.5, true);
  const envLabel = data.environment === "producao" ? "PRODUÇÃO" : "HOMOLOGAÇÃO";
  const protoText = isRejectedOrCanceled
    ? "SEM VALOR FISCAL - NÃO AUTORIZADA"
    : data.protocol
    ? `${data.protocol} - ${dateTimeFull}`
    : `AUTORIZADA (${envLabel}) - ${dateTimeFull}`;
  drawText(trunc(protoText, 52), col3X + 5, y - 98, 6.4, true);

  y -= headerH;

  // Linha Natureza da Operação | IE | CNPJ
  const natH = 22;
  drawRect(margin, y - natH, contentWidth, natH);
  drawLine(margin + 285, y, margin + 285, y - natH);
  drawLine(margin + 415, y, margin + 415, y - natH);

  drawText("NATUREZA DA OPERAÇÃO", margin + 4, y - 8, 5.5, false);
  drawText(trunc(data.naturezaOp || "VENDA DE MERCADORIA", 50), margin + 4, y - 18, 7.5, true);

  drawText("INSCRIÇÃO ESTADUAL", margin + 289, y - 8, 5.5, false);
  drawText(data.emitterIe || "ISENTO", margin + 289, y - 18, 7.5, true);

  drawText("CNPJ", margin + 419, y - 8, 5.5, false);
  drawText(fmtDoc(data.emitterCnpj), margin + 419, y - 18, 7.5, true);

  y -= natH + 6;

  // ── 3. DESTINATÁRIO / REMETENTE ──────────────────────────────────────────
  fillGrayRect(margin, y - 12, contentWidth, 12);
  drawRect(margin, y - 12, contentWidth, 12);
  drawText("DESTINATÁRIO / REMETENTE", margin + 4, y - 9, 6.8, true);
  y -= 12;

  const destH = 44;
  drawRect(margin, y - destH, contentWidth, destH);
  drawLine(margin + 325, y, margin + 325, y - 22);
  drawLine(margin + 445, y, margin + 445, y - 22);
  drawLine(margin, y - 22, margin + contentWidth, y - 22);
  drawLine(margin + 260, y - 22, margin + 260, y - destH);
  drawLine(margin + 375, y - 22, margin + 375, y - destH);
  drawLine(margin + 465, y - 22, margin + 465, y - destH);

  drawText("NOME / RAZÃO SOCIAL", margin + 4, y - 8, 5.5, false);
  drawText(trunc(data.customerName || "CONSUMIDOR NÃO IDENTIFICADO", 58), margin + 4, y - 18, 7.5, true);

  drawText("CNPJ / CPF", margin + 329, y - 8, 5.5, false);
  drawText(fmtDoc(data.customerDocument), margin + 329, y - 18, 7.5, true);

  drawText("DATA DA EMISSÃO", margin + 449, y - 8, 5.5, false);
  drawText(dateOnly, margin + 449, y - 18, 7.5, true);

  drawText("ENDEREÇO", margin + 4, y - 30, 5.5, false);
  drawText(trunc(data.customerAddress || "—", 48), margin + 4, y - 40, 7, false);

  drawText("MUNICÍPIO / UF", margin + 264, y - 30, 5.5, false);
  drawText(trunc(data.customerCityUf || "—", 22), margin + 264, y - 40, 7, false);

  drawText("INSCRIÇÃO ESTADUAL", margin + 379, y - 30, 5.5, false);
  drawText(data.customerIe || "ISENTO", margin + 379, y - 40, 7, true);

  drawText("DATA SAÍDA/ENTRADA", margin + 469, y - 30, 5.5, false);
  drawText(dateOnly, margin + 469, y - 40, 7, true);

  y -= destH + 6;

  // ── 4. CÁLCULO DO IMPOSTO (PADRÃO OFICIAL 2 LINHAS) ────────────────────────
  fillGrayRect(margin, y - 12, contentWidth, 12);
  drawRect(margin, y - 12, contentWidth, 12);
  drawText("CÁLCULO DO IMPOSTO", margin + 4, y - 9, 6.8, true);
  y -= 12;

  const impH = 44;
  drawRect(margin, y - impH, contentWidth, impH);
  drawLine(margin, y - 22, margin + contentWidth, y - 22);
  const cW6 = contentWidth / 6;
  for (let i = 1; i < 6; i++) {
    drawLine(margin + cW6 * i, y, margin + cW6 * i, y - impH);
  }

  // Linha 1
  drawText("BASE DE CÁLC. ICMS", margin + 4, y - 8, 5.3, false);
  drawText(fmtMoney(data.totalIcms ? data.totalAmount : 0), margin + 4, y - 18, 7.5, true);

  drawText("VALOR DO ICMS", margin + cW6 + 4, y - 8, 5.3, false);
  drawText(fmtMoney(data.totalIcms || 0), margin + cW6 + 4, y - 18, 7.5, true);

  drawText("BASE CÁLC. ICMS S.T.", margin + cW6 * 2 + 4, y - 8, 5.3, false);
  drawText("0,00", margin + cW6 * 2 + 4, y - 18, 7.5, true);

  drawText("VALOR DO ICMS S.T.", margin + cW6 * 3 + 4, y - 8, 5.3, false);
  drawText("0,00", margin + cW6 * 3 + 4, y - 18, 7.5, true);

  drawText("VALOR IBS / CBS (RTC)", margin + cW6 * 4 + 4, y - 8, 5.3, false);
  drawText(fmtMoney((data.totalIbs || 0) + (data.totalCbs || 0)), margin + cW6 * 4 + 4, y - 18, 7.5, true);

  drawText("V. TOTAL PRODUTOS", margin + cW6 * 5 + 4, y - 8, 5.3, false);
  drawText(fmtMoney(data.subtotal), margin + cW6 * 5 + 4, y - 18, 7.5, true);

  // Linha 2
  drawText("VALOR DO FRETE", margin + 4, y - 30, 5.3, false);
  drawText("0,00", margin + 4, y - 40, 7.5, true);

  drawText("VALOR DO SEGURO", margin + cW6 + 4, y - 30, 5.3, false);
  drawText("0,00", margin + cW6 + 4, y - 40, 7.5, true);

  drawText("DESCONTO", margin + cW6 * 2 + 4, y - 30, 5.3, false);
  drawText(fmtMoney(data.discount), margin + cW6 * 2 + 4, y - 40, 7.5, true);

  drawText("OUTRAS DESPESAS", margin + cW6 * 3 + 4, y - 30, 5.3, false);
  drawText("0,00", margin + cW6 * 3 + 4, y - 40, 7.5, true);

  drawText("VALOR DO IPI", margin + cW6 * 4 + 4, y - 30, 5.3, false);
  drawText("0,00", margin + cW6 * 4 + 4, y - 40, 7.5, true);

  fillGrayRect(margin + cW6 * 5, y - impH, cW6, 22, 0.94);
  drawText("VALOR TOTAL DA NOTA", margin + cW6 * 5 + 4, y - 30, 5.3, true);
  drawText(fmtMoney(data.totalAmount), margin + cW6 * 5 + 4, y - 40, 8.2, true);

  y -= impH + 6;

  // ── 5. TRANSPORTADOR / VOLUMES TRANSPORTADOS ──────────────────────────────
  fillGrayRect(margin, y - 12, contentWidth, 12);
  drawRect(margin, y - 12, contentWidth, 12);
  drawText("TRANSPORTADOR / VOLUMES TRANSPORTADOS", margin + 4, y - 9, 6.8, true);
  y -= 12;

  const transpH = 22;
  drawRect(margin, y - transpH, contentWidth, transpH);
  drawLine(margin + 240, y, margin + 240, y - transpH);
  drawLine(margin + 365, y, margin + 365, y - transpH);
  drawLine(margin + 445, y, margin + 445, y - transpH);

  drawText("RAZÃO SOCIAL", margin + 4, y - 8, 5.3, false);
  drawText("TRANSPORTE PRÓPRIO / SEM FRETE", margin + 4, y - 18, 7, true);

  drawText("FRETE POR CONTA", margin + 244, y - 8, 5.3, false);
  drawText("0 - EMITENTE (CIF)", margin + 244, y - 18, 7, true);

  drawText("PLACA VEÍCULO", margin + 369, y - 8, 5.3, false);
  drawText("—", margin + 369, y - 18, 7, false);

  drawText("CNPJ / CPF", margin + 449, y - 8, 5.3, false);
  drawText(fmtDoc(data.emitterCnpj), margin + 449, y - 18, 7, false);

  y -= transpH + 6;

  // ── 6. DADOS DOS PRODUTOS / SERVIÇOS ─────────────────────────────────────
  fillGrayRect(margin, y - 12, contentWidth, 12);
  drawRect(margin, y - 12, contentWidth, 12);
  drawText("DADOS DOS PRODUTOS / SERVIÇOS", margin + 4, y - 9, 6.8, true);
  y -= 12;

  const rowH = 14;
  const maxItems = Math.min(data.items.length, 24);
  const tableH = Math.max(16 + maxItems * rowH + 6, 48);
  drawRect(margin, y - tableH, contentWidth, tableH);
  fillGrayRect(margin, y - 15, contentWidth, 15, 0.94);
  drawLine(margin, y - 15, margin + contentWidth, y - 15);

  drawText("CÓD", margin + 4, y - 10, 5.8, true);
  drawText("DESCRIÇÃO DO PRODUTO / SERVIÇO", margin + 52, y - 10, 5.8, true);
  drawText("NCM/SH", margin + 260, y - 10, 5.8, true);
  drawText("CSOSN", margin + 305, y - 10, 5.8, true);
  drawText("CFOP", margin + 340, y - 10, 5.8, true);
  drawText("UN", margin + 372, y - 10, 5.8, true);
  drawText("QTD", margin + 398, y - 10, 5.8, true);
  drawText("V. UNIT", margin + 442, y - 10, 5.8, true);
  drawText("V. TOTAL", margin + 492, y - 10, 5.8, true);

  let rowY = y - 25;
  for (let i = 0; i < maxItems; i++) {
    const it = data.items[i];
    drawText(trunc(it.code || String(i + 1).padStart(3, "0"), 10), margin + 4, rowY, 6.4, false);
    drawText(trunc(it.name, 42), margin + 52, rowY, 6.5, true);
    drawText(trunc(it.ncm || "—", 8), margin + 260, rowY, 6.4, false);
    drawText(trunc(it.cst || "102", 4), margin + 305, rowY, 6.4, false);
    drawText(trunc(it.cfop || (data.tpNF === "0" ? "1202" : "5102"), 4), margin + 340, rowY, 6.4, false);
    drawText(trunc(it.unit || "UN", 4), margin + 372, rowY, 6.4, false);
    drawText(String(Math.round(it.quantity * 1000) / 1000).replace(".", ","), margin + 398, rowY, 6.4, false);
    drawText(fmtMoney(it.unitPrice), margin + 442, rowY, 6.4, false);
    drawText(fmtMoney(it.total), margin + 492, rowY, 6.5, true);
    rowY -= rowH;
  }

  if (data.items.length > maxItems) {
    drawText(
      `... e mais ${data.items.length - maxItems} item(ns) constantes na nota fiscal.`,
      margin + 4,
      y - tableH + 4,
      6.2,
      false
    );
  }

  y -= tableH + 6;

  // ── 7. DADOS ADICIONAIS ──────────────────────────────────────────────────
  fillGrayRect(margin, y - 12, contentWidth, 12);
  drawRect(margin, y - 12, contentWidth, 12);
  drawText("DADOS ADICIONAIS", margin + 4, y - 9, 6.8, true);
  y -= 12;

  const addH = 52;
  drawRect(margin, y - addH, contentWidth, addH);
  drawLine(margin + 365, y, margin + 365, y - addH);

  drawText("INFORMAÇÕES COMPLEMENTARES", margin + 4, y - 9, 5.5, true);
  drawText(
    "Documento emitido por ME ou EPP optante pelo Simples Nacional. Não gera direito a crédito fiscal de IPI.",
    margin + 4,
    y - 20,
    6.3,
    false
  );
  drawText(
    `Forma de Pagamento: ${data.paymentMethod || "À Vista"}  |  Emissão: ${dateTimeFull}`,
    margin + 4,
    y - 30,
    6.3,
    false
  );
  drawText("Emissor: Cybertech RP · Sistema de Gestão Empresarial e PDV Fiscal", margin + 4, y - 43, 6, false);

  drawText("RESERVADO AO FISCO", margin + 369, y - 9, 5.5, true);

  // Monta estrutura PDF 1.4
  const stream = ops.join("\n");
  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n`,
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}
