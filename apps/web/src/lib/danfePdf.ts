/**
 * Gerador leve de PDF 1.4 (sem dependências externas) para DANFE A4 (NF-e Modelo 55).
 * Funciona em ambiente serverless (Vercel) e para anexos de e-mail via Nodemailer.
 */

export interface DanfePdfItem {
  code?: string;
  name: string;
  ncm?: string;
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
  naturezaOp?: string;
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
  customerEmail?: string;
  // Valores
  subtotal: number;
  discount: number;
  totalAmount: number;
  paymentMethod?: string;
  items: DanfePdfItem[];
}

function toWinAnsiHex(text: string): string {
  // Converte string UTF-16 JS para bytes WinAnsiEncoding (ISO-8859-1 / cp1252) em hex
  const clean = (text || "").replace(/\r?\n/g, " ");
  let hex = "";
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code >= 32 && code <= 255) {
      hex += code.toString(16).padStart(2, "0");
    } else if (code === 8364) {
      hex += "80"; // €
    } else {
      hex += "20"; // espaço fallback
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
  return doc || "Não informado";
}

function trunc(text: string, maxLen: number): string {
  const s = (text || "").trim();
  return s.length > maxLen ? s.slice(0, maxLen - 1) + "." : s;
}

export function buildDanfePdfBuffer(data: DanfePdfData): Buffer {
  // A4: 595 x 842 pt
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 28;
  const contentWidth = pageWidth - margin * 2;

  const ops: string[] = [];

  const drawRect = (x: number, y: number, w: number, h: number, lw = 0.7) => {
    ops.push(`${lw} w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, lw = 0.5) => {
    ops.push(`${lw} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    size = 8,
    bold = false
  ) => {
    const font = bold ? "/F2" : "/F1";
    ops.push(`BT ${font} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${toWinAnsiHex(text)} Tj ET`);
  };

  const dateFormatted = (() => {
    const d = new Date(data.issueDate);
    return isNaN(d.getTime()) ? data.issueDate : d.toLocaleString("pt-BR");
  })();
  const formattedKey = (data.accessKey || "").replace(/(\d{4})/g, "$1 ").trim();

  // ── 1. CANHOTO SUPERIOR ───────────────────────────────────────────────────
  let y = pageHeight - margin;
  const canhotoH = 44;
  drawRect(margin, y - canhotoH, contentWidth, canhotoH);
  drawLine(margin + contentWidth - 105, y, margin + contentWidth - 105, y - canhotoH);
  drawLine(margin, y - 22, margin + contentWidth - 105, y - 22);
  drawLine(margin + 120, y - 22, margin + 120, y - canhotoH);

  drawText(
    trunc(
      `RECEBEMOS DE ${data.emitterName.toUpperCase()} OS PRODUTOS CONSTANTES DA NF-E INDICADA AO LADO`,
      92
    ),
    margin + 4,
    y - 10,
    6.5,
    true
  );
  drawText(
    `EMISSÃO: ${dateFormatted}  |  VALOR TOTAL: R$ ${fmtMoney(data.totalAmount)}`,
    margin + 4,
    y - 19,
    6.5,
    false
  );
  drawText("DATA DE RECEBIMENTO", margin + 4, y - 30, 6, false);
  drawText("IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR", margin + 124, y - 30, 6, false);

  drawText("NF-e", margin + contentWidth - 65, y - 13, 10, true);
  drawText(`Nº ${String(data.invoiceNumber).padStart(6, "0")}`, margin + contentWidth - 88, y - 26, 9, true);
  drawText(`SÉRIE ${String(data.series || "1").padStart(3, "0")}`, margin + contentWidth - 78, y - 37, 7.5, false);

  y -= canhotoH + 10;

  // ── 2. CABEÇALHO EMITENTE + DANFE + CHAVE ────────────────────────────────
  const headerH = 92;
  drawRect(margin, y - headerH, contentWidth, headerH);
  const col1W = 215;
  const col2W = 95;
  drawLine(margin + col1W, y, margin + col1W, y - headerH);
  drawLine(margin + col1W + col2W, y, margin + col1W + col2W, y - headerH);

  // Col 1: Emitente
  drawText("IDENTIFICAÇÃO DO EMITENTE", margin + 4, y - 10, 6, true);
  drawText(trunc(data.emitterName.toUpperCase(), 38), margin + 4, y - 24, 9.5, true);
  if (data.emitterTradeName && data.emitterTradeName !== data.emitterName) {
    drawText(trunc(data.emitterTradeName, 42), margin + 4, y - 35, 7.5, false);
  }
  drawText(`CNPJ: ${fmtDoc(data.emitterCnpj)}   IE: ${data.emitterIe || "ISENTO"}`, margin + 4, y - 49, 7.5, true);
  if (data.emitterAddress) {
    drawText(trunc(data.emitterAddress, 48), margin + 4, y - 62, 7, false);
  }
  if (data.emitterPhone) {
    drawText(`Tel: ${data.emitterPhone}`, margin + 4, y - 74, 7, false);
  }

  // Col 2: DANFE
  const c2x = margin + col1W + 8;
  drawText("DANFE", c2x + 22, y - 15, 11, true);
  drawText("Documento Auxiliar", c2x + 5, y - 26, 6.5, false);
  drawText("da Nota Fiscal", c2x + 14, y - 34, 6.5, false);
  drawText("Eletrônica", c2x + 21, y - 42, 6.5, false);
  drawText("1 - SAÍDA", c2x + 18, y - 56, 7.5, true);
  drawText(`Nº ${String(data.invoiceNumber).padStart(6, "0")}`, c2x + 8, y - 70, 9, true);
  drawText(`SÉRIE ${String(data.series || "1").padStart(3, "0")}`, c2x + 14, y - 82, 7.5, false);

  // Col 3: Chave de acesso
  const c3x = margin + col1W + col2W + 6;
  drawText("CHAVE DE ACESSO", c3x, y - 12, 6.5, true);
  drawText(formattedKey || "NÃO GERADA", c3x, y - 26, 6.8, true);
  drawLine(margin + col1W + col2W, y - 36, margin + contentWidth, y - 36);
  drawText("Consulta de autenticidade no portal nacional da NF-e", c3x, y - 48, 6.5, false);
  drawText("www.nfe.fazenda.gov.br/portal ou site da SEFAZ", c3x, y - 58, 6.5, false);
  drawLine(margin + col1W + col2W, y - 66, margin + contentWidth, y - 66);
  drawText("STATUS / AMBIENTE", c3x, y - 75, 6, true);
  const statusLabel = data.status === "AUTHORIZED" ? "AUTORIZADA" : data.status;
  const envLabel = data.environment === "producao" ? "PRODUÇÃO" : "HOMOLOGAÇÃO";
  drawText(`${statusLabel} (${envLabel})`, c3x, y - 85, 7.5, true);

  y -= headerH + 6;

  // Natureza da operação
  const natH = 22;
  drawRect(margin, y - natH, contentWidth, natH);
  drawText("NATUREZA DA OPERAÇÃO", margin + 4, y - 8, 6, false);
  drawText(trunc(data.naturezaOp || "VENDA DE MERCADORIA", 80), margin + 4, y - 18, 8, true);

  y -= natH + 8;

  // ── 3. DESTINATÁRIO / REMETENTE ──────────────────────────────────────────
  drawText("DESTINATÁRIO / REMETENTE", margin, y - 6, 7.5, true);
  y -= 10;
  const destH = 44;
  drawRect(margin, y - destH, contentWidth, destH);
  drawLine(margin + 320, y, margin + 320, y - 22);
  drawLine(margin + 430, y, margin + 430, y - 22);
  drawLine(margin, y - 22, margin + contentWidth, y - 22);
  drawLine(margin + 360, y - 22, margin + 360, y - destH);

  drawText("NOME / RAZÃO SOCIAL", margin + 4, y - 8, 6, false);
  drawText(trunc(data.customerName || "CONSUMIDOR", 58), margin + 4, y - 18, 8, true);

  drawText("CNPJ / CPF", margin + 324, y - 8, 6, false);
  drawText(fmtDoc(data.customerDocument), margin + 324, y - 18, 8, true);

  drawText("DATA EMISSÃO", margin + 434, y - 8, 6, false);
  drawText(dateFormatted.slice(0, 16), margin + 434, y - 18, 7.5, false);

  drawText("ENDEREÇO", margin + 4, y - 30, 6, false);
  drawText(trunc(data.customerAddress || "Não informado", 68), margin + 4, y - 40, 7.5, false);

  drawText("INSCRIÇÃO ESTADUAL", margin + 364, y - 30, 6, false);
  drawText(data.customerIe || "ISENTO", margin + 364, y - 40, 7.5, false);

  y -= destH + 10;

  // ── 4. CÁLCULO DO VALOR TOTAL ────────────────────────────────────────────
  drawText("CÁLCULO DO VALOR / PAGAMENTO", margin, y - 6, 7.5, true);
  y -= 10;
  const totH = 26;
  drawRect(margin, y - totH, contentWidth, totH);
  const qW = contentWidth / 4;
  for (let i = 1; i < 4; i++) {
    drawLine(margin + qW * i, y, margin + qW * i, y - totH);
  }
  drawText("SUBTOTAL PRODUTOS", margin + 4, y - 9, 6, false);
  drawText(`R$ ${fmtMoney(data.subtotal)}`, margin + 4, y - 20, 8.5, true);

  drawText("DESCONTO", margin + qW + 4, y - 9, 6, false);
  drawText(`R$ ${fmtMoney(data.discount)}`, margin + qW + 4, y - 20, 8.5, true);

  drawText("FORMA DE PAGAMENTO", margin + qW * 2 + 4, y - 9, 6, false);
  drawText(trunc(data.paymentMethod || "A VISTA", 22), margin + qW * 2 + 4, y - 20, 8, true);

  drawText("VALOR TOTAL DA NOTA", margin + qW * 3 + 4, y - 9, 6, true);
  drawText(`R$ ${fmtMoney(data.totalAmount)}`, margin + qW * 3 + 4, y - 20, 9.5, true);

  y -= totH + 12;

  // ── 5. DADOS DOS PRODUTOS / SERVIÇOS ─────────────────────────────────────
  drawText("DADOS DOS PRODUTOS / SERVIÇOS", margin, y - 6, 7.5, true);
  y -= 10;

  const rowH = 14;
  const maxItems = Math.min(data.items.length, 32);
  const tableH = 16 + maxItems * rowH + 6;
  drawRect(margin, y - tableH, contentWidth, tableH);
  drawLine(margin, y - 16, margin + contentWidth, y - 16);

  // Cabeçalho tabela
  drawText("COD", margin + 4, y - 11, 6.5, true);
  drawText("DESCRIÇÃO DO PRODUTO", margin + 44, y - 11, 6.5, true);
  drawText("NCM", margin + 275, y - 11, 6.5, true);
  drawText("CFOP", margin + 325, y - 11, 6.5, true);
  drawText("UN", margin + 362, y - 11, 6.5, true);
  drawText("QTD", margin + 390, y - 11, 6.5, true);
  drawText("V. UNIT", margin + 435, y - 11, 6.5, true);
  drawText("V. TOTAL", margin + 485, y - 11, 6.5, true);

  let rowY = y - 26;
  for (let i = 0; i < maxItems; i++) {
    const it = data.items[i];
    drawText(trunc(it.code || String(i + 1).padStart(3, "0"), 8), margin + 4, rowY, 6.8, false);
    drawText(trunc(it.name, 46), margin + 44, rowY, 6.8, false);
    drawText(trunc(it.ncm || "00000000", 8), margin + 275, rowY, 6.8, false);
    drawText(trunc(it.cfop || "5102", 4), margin + 325, rowY, 6.8, false);
    drawText(trunc(it.unit || "UN", 4), margin + 362, rowY, 6.8, false);
    drawText(String(Math.round(it.quantity * 1000) / 1000).replace(".", ","), margin + 390, rowY, 6.8, false);
    drawText(fmtMoney(it.unitPrice), margin + 435, rowY, 6.8, false);
    drawText(fmtMoney(it.total), margin + 485, rowY, 6.8, true);
    rowY -= rowH;
  }

  if (data.items.length > maxItems) {
    drawText(
      `... e mais ${data.items.length - maxItems} item(ns) constantes na nota fiscal.`,
      margin + 4,
      y - tableH + 4,
      6.5,
      false
    );
  }

  // Rodapé
  drawText(
    "Documento gerado pelo Cybertech ERP · DANFE Auxiliar para conferência e envio.",
    margin,
    24,
    6.5,
    false
  );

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
