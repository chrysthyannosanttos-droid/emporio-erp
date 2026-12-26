import { getRadarInvoices, type RadarInvoice } from "@/actions/invoices";
import { prisma } from "@emporio/database";
import { getSession } from "@/lib/session";
import { notFound } from "next/navigation";
import DanfePrintClient from "./DanfePrintClient";

export default async function DanfePage({
  params,
}: {
  params: Promise<{ accessKey: string }>;
}) {
  const { accessKey } = await params;
  const { invoices } = await getRadarInvoices();

  let invoice = invoices.find((i) => i.accessKey === accessKey);

  if (!invoice) {
    const session = await getSession();
    const dbInv = await prisma.invoice.findFirst({
      where: {
        accessKey,
        ...(session?.companyId ? { companyId: session.companyId } : {}),
      },
      include: {
        company: true,
        order: { include: { customer: true, items: { include: { product: true } } } },
      },
    });

    if (dbInv) {
      const fiscal = await prisma.fiscalConfig.findUnique({
        where: { companyId: dbInv.companyId },
      });
      const sale = await prisma.sale.findFirst({
        where: { invoiceId: dbInv.id, companyId: dbInv.companyId },
        include: {
          customer: true,
          items: { include: { product: true } },
        },
      });

      const itemsSource = sale?.items || dbInv.order?.items || [];
      const totalAmount = sale
        ? Number(sale.total)
        : dbInv.order
        ? Number(dbInv.order.total)
        : 0;

      const customer = sale?.customer || dbInv.order?.customer || null;
      const isDevolucao = dbInv.type === "NFe-DEV";
      const mapped: RadarInvoice = {
        accessKey: dbInv.accessKey || accessKey,
        invoiceNum: dbInv.number || "0",
        series: dbInv.series || "1",
        naturezaOp: isDevolucao ? "DEVOLUCAO DE MERCADORIA" : "VENDA DE MERCADORIA",
        issueDate: dbInv.createdAt.toISOString(),
        supplierName: fiscal?.companyName || dbInv.company?.name || "",
        supplierCnpj: fiscal?.cnpj || dbInv.company?.document || "",
        supplierIe: fiscal?.ie || undefined,
        supplierAddress: [fiscal?.street, fiscal?.number, fiscal?.district, fiscal?.city, fiscal?.state]
          .filter(Boolean)
          .join(", "),
        recipientName: customer?.name || "CONSUMIDOR NÃO IDENTIFICADO",
        recipientDocument: customer?.document || null,
        recipientAddress: customer?.address || null,
        recipientCityUf: (() => {
          const addr = (customer?.address || "").trim();
          if (!addr) return null;
          const m = addr.match(/([A-Za-zÀ-ÿ\s]+?)\s*[-\/]?\s*(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\s*$/i);
          if (m) {
            const words = m[1].trim().split(/\s+/);
            const city = words[words.length - 1];
            return `${city} - ${m[2].toUpperCase()}`;
          }
          return null;
        })(),
        recipientIe: customer?.ie || null,
        taxRegime: fiscal?.taxRegime || "SN",
        invoiceStatus: dbInv.status,
        tpNF: isDevolucao ? "0" : "1",
        totalAmount,
        statusManifest:
          dbInv.status === "AUTHORIZED" && !dbInv.errorMsg
            ? "CONFIRMADA"
            : dbInv.status === "CANCELED"
            ? "RECUSADA"
            : "AGUARDANDO_MANIFESTACAO",
        manifestJustificativa: dbInv.errorMsg || null,
        xmlAvailable: true,
        imported: false,
        nsu: dbInv.number || "0",
        itemsPreview: itemsSource.map((it: any) => ({
          name: it.product?.name || "PRODUTO",
          quantity: Number(it.quantity),
          unit: it.product?.unit || "UN",
          unitCost: Number(it.unitPrice),
          totalCost: Number(it.total || Number(it.quantity) * Number(it.unitPrice)),
          barcode: it.product?.barcode || null,
          ncm: it.product?.ncm || "21069090",
          cfop: it.product?.cfop || "5102",
        })),
      };
      invoice = mapped;
    }
  }

  if (!invoice) {
    notFound();
  }

  return <DanfePrintClient invoice={invoice} />;
}
