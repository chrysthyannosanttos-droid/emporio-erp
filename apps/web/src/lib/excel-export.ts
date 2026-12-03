/**
 * Gera e baixa uma planilha Excel (.xls via HTML Spreadsheet) pronta para impressão
 * e preenchimento de contagem manual no Balanço / Inventário.
 */
export interface InventoryExcelRow {
  code: string;
  barcode?: string | null;
  name: string;
  category?: string | null;
  unit: string;
  systemStock: number;
}

export interface ExcelCompanyHeader {
  name?: string | null;
  tradeName?: string | null;
  document?: string | null;
  ie?: string | null;
  address?: string | null;
  phone?: string | null;
}

function escapeHtml(val: string): string {
  return String(val || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function downloadManualInventoryExcel(params: {
  filename: string;
  title: string;
  subtitle?: string;
  company?: ExcelCompanyHeader | null;
  rows: InventoryExcelRow[];
}) {
  const { filename, title, subtitle, company, rows } = params;
  const nowBr = new Date().toLocaleString("pt-BR");
  const compName = company?.tradeName || company?.name || "EMPRESA";
  const compDetails = [
    company?.document ? `CNPJ: ${company.document}` : "",
    company?.ie ? `IE: ${company.ie}` : "",
    company?.phone ? `Tel: ${company.phone}` : "",
    company?.address || "",
  ]
    .filter(Boolean)
    .join(" | ");

  const rowsHtml = rows
    .map(
      (r, idx) => `
      <tr style="background:${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">
        <td style="border:1px solid #cbd5e1;padding:5px 7px;mso-number-format:'\\@';text-align:center;font-weight:bold;">${escapeHtml(r.code)}</td>
        <td style="border:1px solid #cbd5e1;padding:5px 7px;mso-number-format:'\\@';text-align:center;">${escapeHtml(r.barcode || "-")}</td>
        <td style="border:1px solid #cbd5e1;padding:5px 7px;font-weight:600;">${escapeHtml(r.name)}</td>
        <td style="border:1px solid #cbd5e1;padding:5px 7px;">${escapeHtml(r.category || "Geral")}</td>
        <td style="border:1px solid #cbd5e1;padding:5px 7px;text-align:center;font-weight:bold;">${escapeHtml(r.unit)}</td>
        <td style="border:1px solid #cbd5e1;padding:5px 7px;text-align:right;">${Number(r.systemStock || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 3 })}</td>
        <td style="border:1px solid #94a3b8;padding:5px 7px;background:#fffef5;min-width:110px;"></td>
        <td style="border:1px solid #94a3b8;padding:5px 7px;background:#fffef5;min-width:130px;"></td>
      </tr>`
    )
    .join("");

  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <!--[if gte mso 9]><xml>
    <x:ExcelWorkbook>
      <x:ExcelWorksheets>
        <x:ExcelWorksheet>
          <x:Name>Contagem Manual</x:Name>
          <x:WorksheetOptions>
            <x:Print>
              <x:ValidPrinterInfo/>
              <x:PaperSizeIndex>9</x:PaperSizeIndex>
              <x:HorizontalResolution>600</x:HorizontalResolution>
              <x:VerticalResolution>600</x:VerticalResolution>
            </x:Print>
          </x:WorksheetOptions>
        </x:ExcelWorksheet>
      </x:ExcelWorksheets>
    </x:ExcelWorkbook>
  </xml><![endif]-->
  <style>
    body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; color: #0f172a; }
    table { border-collapse: collapse; width: 100%; }
  </style>
</head>
<body>
  <table>
    <tr>
      <td colspan="8" style="font-size:13pt;font-weight:bold;color:#0d3b8e;padding:6px 4px;border-bottom:2px solid #0d3b8e;">
        ${escapeHtml(compName)} — ${escapeHtml(title)}
      </td>
    </tr>
    ${
      compDetails
        ? `<tr><td colspan="8" style="font-size:9pt;color:#334155;padding:3px 4px;">${escapeHtml(compDetails)}</td></tr>`
        : ""
    }
    <tr>
      <td colspan="5" style="font-size:9pt;color:#334155;padding:3px 4px;">
        ${subtitle ? escapeHtml(subtitle) + " | " : ""}Total de itens: <b>${rows.length}</b> | Emissão: <b>${escapeHtml(nowBr)}</b>
      </td>
      <td colspan="3" style="font-size:9pt;color:#334155;padding:3px 4px;text-align:right;">
        Conferente: ______________________________ &nbsp;&nbsp; Data: ____/____/______
      </td>
    </tr>
    <tr><td colspan="8" style="height:6px;"></td></tr>
    <tr>
      <th style="background:#0d3b8e;color:#ffffff;border:1px solid #0d3b8e;padding:7px;font-size:9pt;text-align:center;">CÓDIGO / PLU</th>
      <th style="background:#0d3b8e;color:#ffffff;border:1px solid #0d3b8e;padding:7px;font-size:9pt;text-align:center;">CÓD. BARRAS</th>
      <th style="background:#0d3b8e;color:#ffffff;border:1px solid #0d3b8e;padding:7px;font-size:9pt;text-align:left;">PRODUTO / DESCRIÇÃO</th>
      <th style="background:#0d3b8e;color:#ffffff;border:1px solid #0d3b8e;padding:7px;font-size:9pt;text-align:left;">CATEGORIA / SEÇÃO</th>
      <th style="background:#0d3b8e;color:#ffffff;border:1px solid #0d3b8e;padding:7px;font-size:9pt;text-align:center;">UNID.</th>
      <th style="background:#0d3b8e;color:#ffffff;border:1px solid #0d3b8e;padding:7px;font-size:9pt;text-align:right;">ESTOQUE SISTEMA</th>
      <th style="background:#b45309;color:#ffffff;border:1px solid #b45309;padding:7px;font-size:9pt;text-align:center;">CONTAGEM MANUAL</th>
      <th style="background:#475569;color:#ffffff;border:1px solid #475569;padding:7px;font-size:9pt;text-align:center;">OBSERVAÇÃO</th>
    </tr>
    ${rowsHtml}
  </table>
</body>
</html>`;

  const blob = new Blob(["\uFEFF" + html], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xls") ? filename : `${filename}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
