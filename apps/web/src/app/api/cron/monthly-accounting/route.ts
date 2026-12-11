import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { prisma } from "@emporio/database";
import { buildZipBuffer, ZipEntryInput } from "@/lib/zipBuilder";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function escXml(s?: string | null) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isoBr(d: Date | string) {
  const dt = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  const sp = new Date(dt.getTime() - 3 * 60 * 60 * 1000);
  return `${sp.getUTCFullYear()}-${pad(sp.getUTCMonth() + 1)}-${pad(sp.getUTCDate())}T${pad(sp.getUTCHours())}:${pad(sp.getUTCMinutes())}:${pad(sp.getUTCSeconds())}-03:00`;
}

function getPreviousMonthRangeBr(refDate = new Date()) {
  const spNow = new Date(refDate.getTime() - 3 * 60 * 60 * 1000);
  const year = spNow.getUTCMonth() === 0 ? spNow.getUTCFullYear() - 1 : spNow.getUTCFullYear();
  const monthZero = spNow.getUTCMonth() === 0 ? 11 : spNow.getUTCMonth() - 1;
  const monthNum = monthZero + 1;
  const mm = String(monthNum).padStart(2, "0");

  // 00:00:00 BRT = 03:00:00 UTC
  const startUtc = new Date(Date.UTC(year, monthZero, 1, 3, 0, 0));
  const endUtc = new Date(Date.UTC(year, monthZero + 1, 1, 3, 0, 0));

  const monthNames = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
  ];
  return {
    year,
    mm,
    label: `${monthNames[monthZero]}/${year}`,
    slug: `${year}_${mm}`,
    startUtc,
    endUtc,
  };
}

export async function GET(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const auth = req.headers.get("authorization");
      if (auth !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
      }
    } else if (process.env.NODE_ENV === "production" && !req.headers.get("x-vercel-cron")) {
      return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 401 });
    }

    const smtpHost = process.env.SMTP_HOST || "smtp.gmail.com";
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const smtpFrom = process.env.SMTP_FROM || smtpUser;

    if (!smtpUser || !smtpPass) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Variáveis SMTP_USER e SMTP_PASS não configuradas no servidor online para envio automático.",
        },
        { status: 500 }
      );
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

    const period = getPreviousMonthRangeBr();
    const fiscalConfigs = await prisma.fiscalConfig.findMany({
      include: { company: true },
    });

    const results: Array<{ company: string; to: string; invoices: number; salesTotal: number; sent: boolean; error?: string }> = [];

    for (const fiscal of fiscalConfigs) {
      let accountantEmail = "";
      let accountantName = "Contabilidade";
      try {
        if (fiscal.emitterEndpoint?.trim().startsWith("{")) {
          const meta = JSON.parse(fiscal.emitterEndpoint);
          accountantEmail = String(meta.accountantEmail || "").trim();
          if (meta.accountantName) accountantName = String(meta.accountantName).trim();
        }
      } catch {}

      if (!accountantEmail) continue;

      const [invoices, sales] = await Promise.all([
        prisma.invoice.findMany({
          where: {
            companyId: fiscal.companyId,
            createdAt: { gte: period.startUtc, lt: period.endUtc },
          },
          orderBy: { createdAt: "asc" },
        }),
        prisma.sale.findMany({
          where: {
            companyId: fiscal.companyId,
            status: "COMPLETED",
            createdAt: { gte: period.startUtc, lt: period.endUtc },
          },
          include: {
            items: {
              include: {
                product: {
                  select: {
                    name: true,
                    internalCode: true,
                    barcode: true,
                    ncm: true,
                    cfop: true,
                    csosn: true,
                    unit: true,
                  },
                },
              },
            },
            payments: true,
          },
          orderBy: { createdAt: "asc" },
        }),
      ]);

      const cnpjClean = String(fiscal.cnpj || fiscal.company?.document || "").replace(/\D/g, "");
      const tpAmb = fiscal.environment === "producao" ? "1" : "2";
      const zipEntries: ZipEntryInput[] = [];
      const invCsvLines = ["Numero;Serie;Tipo;Status;Data Emissao;Chave de Acesso (44 digitos);Valor (R$)"];

      const usedSaleIds = new Set<string>();
      for (const inv of invoices) {
        const invMs = new Date(inv.createdAt).getTime();
        const matchedSale =
          sales.find((s) => s.invoiceId === inv.id) ||
          (inv.orderId ? sales.find((s) => s.orderId === inv.orderId) : undefined) ||
          sales.find(
            (s) =>
              !s.invoiceId &&
              !usedSaleIds.has(s.id) &&
              Math.abs(new Date(s.createdAt).getTime() - invMs) <= 300000
          );
        if (matchedSale) usedSaleIds.add(matchedSale.id);
        const totalVal = matchedSale ? Number(matchedSale.total) : 0;
        const rawDiscount = matchedSale ? Number(matchedSale.discount || 0) : 0;
        const itemsList = matchedSale?.items || [];
        const key = inv.accessKey || `${cnpjClean}65001${String(inv.number || "0").padStart(9, "0")}1000000000`;
        const dhEmi = isoBr(inv.createdAt);
        const cNF = key.length >= 43 ? key.slice(35, 43) : "00000001";
        const cDV = key.length === 44 ? key.slice(43, 44) : "0";

        const itemGrossList = itemsList.map((it) => Number((Number(it.quantity) * Number(it.unitPrice)).toFixed(2)));
        const vProdSum = itemsList.length
          ? Number(itemGrossList.reduce((a, b) => a + b, 0).toFixed(2))
          : Number((totalVal + rawDiscount).toFixed(2));
        const vDescNum = itemsList.length
          ? Math.min(vProdSum, Math.max(0, rawDiscount, Number((vProdSum - totalVal).toFixed(2))))
          : Math.max(0, rawDiscount);
        const vNfNum = Math.max(0, Number((vProdSum - vDescNum).toFixed(2)));

        let remainingDescCents = Math.round(vDescNum * 100);
        const itemDescs = itemsList.map((_, idx) => {
          if (remainingDescCents <= 0 || vProdSum <= 0) return 0;
          const grossCents = Math.round(itemGrossList[idx] * 100);
          if (idx === itemsList.length - 1) {
            const val = Math.min(grossCents, remainingDescCents);
            remainingDescCents -= val;
            return val / 100;
          }
          const propCents = Math.min(grossCents, remainingDescCents, Math.round((itemGrossList[idx] / vProdSum) * vDescNum * 100));
          remainingDescCents -= propCents;
          return propCents / 100;
        });

        const detXml = itemsList.length
          ? itemsList
              .map(
                (it, idx) => {
                  const vProdIt = itemGrossList[idx].toFixed(2);
                  const descIt = itemDescs[idx] || 0;
                  const vDescTag = descIt > 0 ? `\n          <vDesc>${descIt.toFixed(2)}</vDesc>` : "";
                  return `
      <det nItem="${idx + 1}">
        <prod>
          <cProd>${escXml(it.product?.internalCode || it.product?.barcode || it.productId.slice(0, 8))}</cProd>
          <cEAN>SEM GTIN</cEAN>
          <xProd>${escXml(it.product?.name || "PRODUTO")}</xProd>
          <NCM>${escXml((it.product?.ncm || "21069090").replace(/\D/g, "").padEnd(8, "0").slice(0, 8))}</NCM>
          <CFOP>${escXml(it.product?.cfop || "5102")}</CFOP>
          <uCom>${escXml(it.product?.unit || "UN")}</uCom>
          <qCom>${Number(it.quantity).toFixed(4)}</qCom>
          <vUnCom>${Number(it.unitPrice).toFixed(4)}</vUnCom>
          <vProd>${vProdIt}</vProd>${vDescTag}
          <cEANTrib>SEM GTIN</cEANTrib><uTrib>${escXml(it.product?.unit || "UN")}</uTrib>
          <qTrib>${Number(it.quantity).toFixed(4)}</qTrib><vUnTrib>${Number(it.unitPrice).toFixed(4)}</vUnTrib><indTot>1</indTot>
        </prod>
        <imposto><ICMS><ICMSSN102><orig>0</orig><CSOSN>${escXml(it.product?.csosn || "102")}</CSOSN></ICMSSN102></ICMS></imposto>
      </det>`;
                }
              )
              .join("")
          : `
      <det nItem="1">
        <prod>
          <cProd>0001</cProd><cEAN>SEM GTIN</cEAN><xProd>VENDA PDV - NFC-e ${inv.number || ""}</xProd>
          <NCM>21069090</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>1.0000</qCom>
          <vUnCom>${vProdSum.toFixed(4)}</vUnCom><vProd>${vProdSum.toFixed(2)}</vProd>${vDescNum > 0 ? `<vDesc>${vDescNum.toFixed(2)}</vDesc>` : ""}
          <cEANTrib>SEM GTIN</cEANTrib><uTrib>UN</uTrib><qTrib>1.0000</qTrib><vUnTrib>${vProdSum.toFixed(4)}</vUnTrib><indTot>1</indTot>
        </prod>
        <imposto><ICMS><ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS></imposto>
      </det>`;

        const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <NFe xmlns="http://www.portalfiscal.inf.br/nfe">
    <infNFe Id="NFe${key}" versao="4.00">
      <ide>
        <cUF>27</cUF><cNF>${cNF}</cNF><natOp>VENDA DE MERCADORIA</natOp><mod>${inv.type === "NFe" ? "55" : "65"}</mod><serie>${inv.series || "1"}</serie>
        <nNF>${inv.number || "0"}</nNF><dhEmi>${dhEmi}</dhEmi><tpNF>1</tpNF><idDest>1</idDest><cMunFG>2700805</cMunFG>
        <tpImp>4</tpImp><tpEmis>1</tpEmis><cDV>${cDV}</cDV><tpAmb>${tpAmb}</tpAmb><finNFe>1</finNFe>
        <indFinal>1</indFinal><indPres>1</indPres><procEmi>0</procEmi><verProc>CybertechRP 1.0</verProc>
      </ide>
      <emit>
        <CNPJ>${cnpjClean}</CNPJ>
        <xNome>${escXml(fiscal.companyName || fiscal.company?.name || "EMPRESA")}</xNome>
        <xFant>${escXml(fiscal.tradeName || fiscal.company?.name || "")}</xFant>
        <IE>${escXml(String(fiscal.ie || "").replace(/\D/g, ""))}</IE>
        <CRT>1</CRT>
      </emit>
      ${detXml}
      <total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vProd>${vProdSum.toFixed(2)}</vProd><vDesc>${vDescNum.toFixed(2)}</vDesc><vNF>${vNfNum.toFixed(2)}</vNF></ICMSTot></total>
      <transp><modFrete>9</modFrete></transp>
      <pag><detPag><tPag>01</tPag><vPag>${vNfNum.toFixed(2)}</vPag></detPag></pag>
    </infNFe>
  </NFe>
  <protNFe versao="4.00"><infProt><tpAmb>${tpAmb}</tpAmb><chNFe>${key}</chNFe><dhRecbto>${dhEmi}</dhRecbto><cStat>${inv.status === "CANCELED" ? "101" : "100"}</cStat><xMotivo>${inv.status === "CANCELED" ? "Cancelamento de NF-e homologado" : "Autorizado o uso da NF-e"}</xMotivo></infProt></protNFe>
</nfeProc>`;

        zipEntries.push({
          name: `XML_NOTAS_EMITIDAS/${inv.type || "NFCe"}_${String(inv.number || "SN").padStart(6, "0")}_${key}.xml`,
          content: xmlContent,
        });

        invCsvLines.push(
          `${inv.number || ""};${inv.series || "1"};${inv.type};${inv.status};${new Date(inv.createdAt).toLocaleString("pt-BR")};'${key};${totalVal.toFixed(2).replace(".", ",")}`
        );
      }

      const salesTotal = sales.reduce((acc, s) => acc + Number(s.total || 0), 0);
      const salesCsv = ["Data/Hora;Codigo;Pagamento;Subtotal (R$);Desconto (R$);Total Liquido (R$)"];
      for (const s of sales) {
        const payLabel = (s.payments || []).map((p) => p.paymentMethod).join("+") || "N/I";
        salesCsv.push(
          `${new Date(s.createdAt).toLocaleString("pt-BR")};${s.id.slice(0, 8)};${payLabel};${Number(s.subtotal || s.total).toFixed(2).replace(".", ",")};${Number(s.discount || 0).toFixed(2).replace(".", ",")};${Number(s.total).toFixed(2).replace(".", ",")}`
        );
      }

      zipEntries.push({
        name: `RESUMO_NOTAS_EMITIDAS_${period.slug}.csv`,
        content: "\uFEFF" + invCsvLines.join("\n"),
      });
      zipEntries.push({
        name: `RELATORIO_VENDAS_${period.slug}.csv`,
        content: "\uFEFF" + salesCsv.join("\n"),
      });

      const zipBuf = buildZipBuffer(zipEntries);
      const compTitle = fiscal.companyName || fiscal.company?.name || "EMPRESA";

      try {
        await transporter.sendMail({
          from: `"${compTitle} (Sistema)" <${smtpFrom}>`,
          to: accountantEmail,
          subject: `Fechamento Fiscal ${period.label} — XMLs e Relatório de Vendas (${compTitle})`,
          text: [
            `Prezado(a) ${accountantName},`,
            "",
            `Segue em anexo o fechamento automático mensal referente a ${period.label} da empresa ${compTitle} (CNPJ: ${fiscal.cnpj || fiscal.company?.document || ""}):`,
            `- Notas fiscais emitidas (XML): ${invoices.length}`,
            `- Vendas concluídas no PDV: ${sales.length} (Total: R$ ${salesTotal.toFixed(2).replace(".", ",")})`,
            "",
            "Enviado automaticamente todo dia 01 pelo sistema Cybertech RP.",
          ].join("\n"),
          attachments: [
            {
              filename: `FECHAMENTO_${period.slug}_${cnpjClean}.zip`,
              content: zipBuf,
            },
          ],
        });

        results.push({
          company: compTitle,
          to: accountantEmail,
          invoices: invoices.length,
          salesTotal: Number(salesTotal.toFixed(2)),
          sent: true,
        });
      } catch (mailErr: any) {
        console.error(`[Cron Contabilidade] Falha ao enviar para ${compTitle} (${accountantEmail}):`, mailErr);
        results.push({
          company: compTitle,
          to: accountantEmail,
          invoices: invoices.length,
          salesTotal: Number(salesTotal.toFixed(2)),
          sent: false,
          error: mailErr?.message || "Erro no envio SMTP",
        });
      }
    }

    return NextResponse.json({
      ok: true,
      period: period.label,
      processed: results.length,
      results,
    });
  } catch (err: any) {
    console.error("Erro no cron monthly-accounting:", err);
    return NextResponse.json({ ok: false, error: err?.message || "Erro interno" }, { status: 500 });
  }
}
