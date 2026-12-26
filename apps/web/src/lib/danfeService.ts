import { prisma } from "@emporio/database";
import { buildDanfePdfBuffer } from "./danfePdf";
import { getTransporterForCompany } from "@/actions/emailConfig";

const PAYMENT_LABELS: Record<string, string> = {
  MONEY: "Dinheiro",
  PIX: "PIX",
  CREDIT_CARD: "Cartão de Crédito",
  DEBIT_CARD: "Cartão de Débito",
  VOUCHER: "Vale Alimentação/Refeição",
  CREDIARIO: "Crediário",
};

export async function generateDanfePdfByAccessKey(
  accessKey: string,
  companyId?: string
) {
  const dbInv = await prisma.invoice.findFirst({
    where: {
      accessKey,
      ...(companyId ? { companyId } : {}),
    },
    include: {
      company: true,
      order: { include: { customer: true, items: { include: { product: true } } } },
    },
  });

  if (!dbInv) return null;

  const fiscal = await prisma.fiscalConfig.findUnique({
    where: { companyId: dbInv.companyId },
  });

  const sale = await prisma.sale.findFirst({
    where: { invoiceId: dbInv.id, companyId: dbInv.companyId },
    include: {
      customer: true,
      payments: true,
      items: { include: { product: true } },
    },
  });

  const customer = sale?.customer || dbInv.order?.customer || null;
  const itemsSource = sale?.items || dbInv.order?.items || [];
  const totalAmount = sale
    ? Number(sale.total)
    : dbInv.order
    ? Number(dbInv.order.total)
    : 0;
  const discount = sale ? Number(sale.discount || 0) : 0;
  const subtotal = totalAmount + discount;

  const emitterAddress = [
    fiscal?.street,
    fiscal?.number ? `Nº ${fiscal.number}` : null,
    fiscal?.district,
    fiscal?.city && fiscal?.state ? `${fiscal.city}/${fiscal.state}` : fiscal?.city || fiscal?.state,
    fiscal?.zipCode ? `CEP: ${fiscal.zipCode}` : null,
  ]
    .filter(Boolean)
    .join(" - ");

  const payMethod = sale?.payments?.[0]?.paymentMethod;
  const invoiceNumber = dbInv.number || "0";
  const series = dbInv.series || "1";
  const emitterName = fiscal?.companyName || dbInv.company?.name || "EMPORIO";

  const isDevolucao = dbInv.type === "NFe-DEV";
  const buffer = buildDanfePdfBuffer({
    invoiceNumber,
    series,
    accessKey: dbInv.accessKey || accessKey,
    issueDate: dbInv.createdAt.toISOString(),
    status: dbInv.status,
    environment: dbInv.environment,
    naturezaOp: isDevolucao ? "DEVOLUCAO DE MERCADORIA" : "VENDA DE MERCADORIA",
    tpNF: isDevolucao ? "0" : "1",
    emitterName,
    emitterTradeName: fiscal?.tradeName || undefined,
    emitterCnpj: fiscal?.cnpj || dbInv.company?.document || "",
    emitterIe: fiscal?.ie || undefined,
    emitterAddress,
    emitterPhone: undefined,
    customerName: customer?.name || "CONSUMIDOR NÃO IDENTIFICADO",
    customerDocument: customer?.document || "",
    customerIe: customer?.ie || undefined,
    customerAddress: customer?.address || undefined,
    customerCityUf: (() => {
      const addr = (customer?.address || "").trim();
      if (!addr) return undefined;
      const m = addr.match(/([A-Za-zÀ-ÿ\s]+?)\s*[-\/]?\s*(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\s*$/i);
      if (m) {
        const words = m[1].trim().split(/\s+/);
        const city = words[words.length - 1];
        return `${city} - ${m[2].toUpperCase()}`;
      }
      return undefined;
    })(),
    customerEmail: customer?.email || undefined,
    subtotal,
    discount,
    totalAmount,
    paymentMethod: payMethod ? PAYMENT_LABELS[payMethod] || payMethod : "À Vista",
    items: itemsSource.map((it: any, idx: number) => ({
      code: it.product?.barcode || String(idx + 1).padStart(3, "0"),
      name: it.product?.name || "PRODUTO",
      ncm: it.product?.ncm || "00000000",
      cst: it.product?.csosn || "102",
      cfop: it.product?.cfop || (isDevolucao ? "1202" : "5102"),
      unit: it.product?.unit || "UN",
      quantity: Number(it.quantity || 0),
      unitPrice: Number(it.unitPrice || 0),
      total: Number(it.quantity || 0) * Number(it.unitPrice || 0),
    })),
  });

  return {
    buffer,
    filename: `DANFE-NFe-${String(invoiceNumber).padStart(6, "0")}.pdf`,
    invoiceNumber,
    series,
    emitterName,
    totalAmount,
    customerName: customer?.name || "Cliente",
    customerEmail: customer?.email || null,
  };
}

export async function sendDanfeEmailForCompany(params: {
  companyId: string;
  accessKey: string;
  targetEmail: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const email = (params.targetEmail || "").trim();
    if (!email || !email.includes("@")) {
      return { success: false, error: "E-mail do destinatário inválido." };
    }

    const pdfData = await generateDanfePdfByAccessKey(params.accessKey, params.companyId);
    if (!pdfData) {
      return { success: false, error: "Nota fiscal não encontrada para gerar PDF." };
    }

    const { transporter, config } = await getTransporterForCompany(params.companyId);
    const totalFmt = pdfData.totalAmount.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const formattedKey = params.accessKey.replace(/(\d{4})/g, "$1 ").trim();

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; background: #ffffff;">
        <h2 style="margin: 0 0 8px 0; color: #0f172a; font-size: 18px;">
          DANFE - Nota Fiscal Eletrônica (NF-e Nº ${String(pdfData.invoiceNumber).padStart(6, "0")})
        </h2>
        <p style="color: #475569; font-size: 14px; margin: 0 0 16px 0;">
          Olá, <strong>${pdfData.customerName}</strong>!<br/>
          Segue em anexo o arquivo PDF da sua <strong>DANFE (NF-e)</strong> emitida por <strong>${pdfData.emitterName}</strong>.
        </p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; font-size: 13px; color: #334155;">
          <p style="margin: 4px 0;"><strong>Número / Série:</strong> ${String(pdfData.invoiceNumber).padStart(6, "0")} / ${String(pdfData.series).padStart(3, "0")}</p>
          <p style="margin: 4px 0;"><strong>Valor Total:</strong> R$ ${totalFmt}</p>
          <p style="margin: 4px 0;"><strong>Chave de Acesso:</strong><br/><span style="font-family: monospace; font-size: 12px;">${formattedKey}</span></p>
        </div>
        <p style="color: #94a3b8; font-size: 11px; margin-top: 20px; text-align: center;">
          E-mail automático enviado por ${config.senderName || pdfData.emitterName}.
        </p>
      </div>
    `;

    await transporter.sendMail({
      from: `"${config.senderName || pdfData.emitterName}" <${config.senderEmail || config.smtpUser}>`,
      to: email,
      subject: `DANFE NF-e Nº ${String(pdfData.invoiceNumber).padStart(6, "0")} - ${pdfData.emitterName}`,
      html,
      attachments: [
        {
          filename: pdfData.filename,
          content: pdfData.buffer,
          contentType: "application/pdf",
        },
      ],
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Falha ao enviar DANFE por e-mail." };
  }
}
