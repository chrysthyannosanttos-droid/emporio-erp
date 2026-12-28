"use server";

import { prisma } from "@emporio/database";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { logAudit } from "./audit";
import {
  acquireAdvisoryLock,
  buildDocumentVariants,
  normalizeDigits,
  normalizeText,
} from "@/lib/dedup";

function serialize(data: any) {
  if (!data) return null;
  return JSON.parse(JSON.stringify(data));
}

async function resolveCompanyId() {
  const session = await getSession();
  if (session?.companyId) return session.companyId;
  const firstCompany = await prisma.company.findFirst();
  return firstCompany?.id || null;
}

export async function createCustomer(formData: FormData) {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) {
      return { error: "Sessão não autorizada ou empresa não vinculada." };
    }

    const name = formData.get("name") as string;
    const document = formData.get("document") as string;
    const email = formData.get("email") as string;
    const phone = formData.get("phone") as string;
    const address = (formData.get("address") as string) || null;
    const ie = (formData.get("ie") as string) || null;
    const rawType = (formData.get("customerType") as string) || "CONSUMIDOR_FINAL";
    const customerType =
      rawType === "REVENDA" || rawType === "FUNCIONARIO" ? rawType : "CONSUMIDOR_FINAL";
    const creditLimitRaw = parseFloat(String(formData.get("creditLimit") || "0").replace(",", "."));
    const creditLimit = Number.isFinite(creditLimitRaw) && creditLimitRaw > 0 ? creditLimitRaw : 0;
    const region = ((formData.get("region") as string) || "").trim() || null;
    const notes = ((formData.get("notes") as string) || "").trim() || null;
    const activeRaw = formData.get("active");
    const active = activeRaw === null ? true : activeRaw !== "false";
    const personType = document && document.replace(/\D/g, "").length > 11 ? "PJ" : "PF";

    const cleanName = (name || "").trim();
    if (!cleanName) return { error: "Nome é obrigatório" };

    const cleanDoc = document?.trim() || null;
    const docDigits = normalizeDigits(cleanDoc);
    const docVariants = buildDocumentVariants(cleanDoc);
    const phoneDigits = normalizeDigits(phone);
    const normName = normalizeText(cleanName);
    const lockKey = `customer:${companyId}:${docDigits || normName}`;

    const outcome = await prisma.$transaction(async (tx) => {
      await acquireAdvisoryLock(tx, lockKey);

      if (docVariants.length > 0) {
        const existingByDoc = await tx.customer.findFirst({
          where: { companyId, document: { in: docVariants } },
          select: { id: true, name: true },
        });
        if (existingByDoc) {
          return {
            duplicateError: `Já existe um cliente cadastrado com este CPF/CNPJ: "${existingByDoc.name}".`,
          };
        }
      }

      const recentOrSame = await tx.customer.findMany({
        where: { companyId },
        select: { id: true, name: true, phone: true, createdAt: true },
      });
      const fiveMinAgo = Date.now() - 5 * 60 * 1000;
      const dupCustomer = recentOrSame.find((c) => {
        if (normalizeText(c.name) !== normName) return false;
        if (phoneDigits && normalizeDigits(c.phone) === phoneDigits) return true;
        return new Date(c.createdAt).getTime() >= fiveMinAgo;
      });
      if (dupCustomer) {
        return {
          duplicateError: `Cliente "${dupCustomer.name}" já está cadastrado (duplicidade evitada).`,
        };
      }

      const created = await tx.customer.create({
        data: {
          name: cleanName,
          document: cleanDoc,
          email: email?.trim() || null,
          phone: phone?.trim() || null,
          address,
          ie,
          personType,
          taxRegime: customerType,
          creditLimit,
          creditUsed: 0,
          region,
          notes,
          active,
          companyId,
        },
      });
      return { customer: created };
    });

    if ("duplicateError" in outcome && outcome.duplicateError) {
      return { error: outcome.duplicateError };
    }

    revalidatePath("/customers");
    revalidatePath("/reports");
    revalidatePath("/pdv");
    return { success: true, customer: serialize(outcome.customer) };
  } catch (err: any) {
    return { error: err.message || "Erro ao criar cliente" };
  }
}

export async function checkCustomerDuplicate(input: {
  name?: string;
  document?: string;
  phone?: string;
}) {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) return { duplicate: false };

    const docVariants = buildDocumentVariants(input.document);
    if (docVariants.length > 0) {
      const byDoc = await prisma.customer.findFirst({
        where: { companyId, document: { in: docVariants } },
        select: { id: true, name: true },
      });
      if (byDoc) {
        return {
          duplicate: true,
          message: `O cliente "${byDoc.name}" já tem cadastro com este CPF/CNPJ.`,
        };
      }
    }

    const normName = normalizeText(input.name);
    const phoneDigits = normalizeDigits(input.phone);
    if (normName || phoneDigits) {
      const existing = await prisma.customer.findMany({
        where: { companyId },
        select: { id: true, name: true, phone: true },
      });
      const byPhone = phoneDigits
        ? existing.find((c) => normalizeDigits(c.phone) === phoneDigits)
        : undefined;
      if (byPhone) {
        return {
          duplicate: true,
          message: `O cliente "${byPhone.name}" já tem cadastro com este telefone.`,
        };
      }
      const byName = normName
        ? existing.find((c) => normalizeText(c.name) === normName)
        : undefined;
      if (byName) {
        return {
          duplicate: true,
          message: `Já existe um cliente cadastrado com o nome "${byName.name}".`,
        };
      }
    }

    return { duplicate: false };
  } catch {
    return { duplicate: false };
  }
}

export async function updateCustomerType(
  customerId: string,
  customerType: "REVENDA" | "CONSUMIDOR_FINAL" | "FUNCIONARIO"
) {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) return { error: "Não autorizado" };
    await prisma.customer.updateMany({
      where: { id: customerId, companyId },
      data: { taxRegime: customerType },
    });
    revalidatePath("/customers");
    revalidatePath("/reports");
    revalidatePath("/pdv");
    return { success: true };
  } catch (err: any) {
    return { error: err.message || "Erro ao atualizar tipo do cliente" };
  }
}

export async function updateCustomerCreditLimit(customerId: string, creditLimit: number) {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) return { error: "Não autorizado" };
    const cleanLimit = Number.isFinite(creditLimit) && creditLimit >= 0 ? creditLimit : 0;
    await prisma.customer.updateMany({
      where: { id: customerId, companyId },
      data: { creditLimit: cleanLimit },
    });
    revalidatePath("/customers");
    revalidatePath("/finance");
    revalidatePath("/pdv");
    return { success: true };
  } catch (err: any) {
    return { error: err.message || "Erro ao atualizar limite do funcionário" };
  }
}

export async function getCustomers() {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) {
      return { error: "Não autorizado", customers: [] };
    }

    const customers = await prisma.customer.findMany({
      where: { companyId },
      include: {
        sales: {
          select: { id: true, total: true, createdAt: true },
        },
        orders: {
          select: { id: true, total: true, createdAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = customers.map((c) => {
      const salesTotal = (c.sales || []).reduce((acc, s) => acc + Number(s.total || 0), 0);
      const ordersTotal = (c.orders || []).reduce((acc, o) => acc + Number(o.total || 0), 0);
      const customerType =
        c.taxRegime === "REVENDA"
          ? "REVENDA"
          : c.taxRegime === "FUNCIONARIO"
          ? "FUNCIONARIO"
          : "CONSUMIDOR_FINAL";
      return {
        ...serialize(c),
        customerType,
        creditLimit: Number(c.creditLimit || 0),
        creditUsed: Number(c.creditUsed || 0),
        totalBought: salesTotal + ordersTotal,
        purchasesCount: (c.sales?.length || 0) + (c.orders?.length || 0),
      };
    });

    return { customers: formatted };
  } catch (err: any) {
    return { error: err.message || "Erro ao buscar clientes", customers: [] };
  }
}

export async function getCustomersWithStats() {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) {
      return { error: "Não autorizado", customers: [] };
    }

    const customers = await prisma.customer.findMany({
      where: { companyId },
      include: {
        sales: {
          select: {
            total: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const customersWithStats = customers.map((c) => {
      const totalSpent = c.sales.reduce((sum, s) => sum + Number(s.total), 0);
      const salesCount = c.sales.length;
      const lastPurchase =
        c.sales.length > 0
          ? c.sales.reduce(
              (latest, s) => (s.createdAt > latest ? s.createdAt : latest),
              c.sales[0].createdAt
            )
          : null;

      return {
        id: c.id,
        name: c.name,
        document: c.document,
        email: c.email,
        phone: c.phone,
        customerType: c.taxRegime === "REVENDA" ? "REVENDA" : "CONSUMIDOR_FINAL",
        cashbackBalance: Number(c.cashbackBalance),
        pointsBalance: c.pointsBalance,
        totalSpent,
        salesCount,
        lastPurchase: lastPurchase ? lastPurchase.toISOString() : null,
      };
    });

    return { customers: customersWithStats };
  } catch (err: any) {
    return { error: err.message || "Erro ao buscar estatísticas dos clientes", customers: [] };
  }
}

export async function updateCustomer(input: {
  id: string;
  name: string;
  document?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  ie?: string | null;
  customerType: "REVENDA" | "CONSUMIDOR_FINAL" | "FUNCIONARIO";
  creditLimit?: number;
  active?: boolean;
  region?: string | null;
  notes?: string | null;
}) {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) return { success: false, error: "Empresa não localizada." };

    const existing = await prisma.customer.findFirst({
      where: { id: input.id, companyId },
    });
    if (!existing) return { success: false, error: "Cliente não encontrado." };

    if (!input.name?.trim()) return { success: false, error: "Nome é obrigatório." };

    const cleanDoc = input.document?.trim() || null;
    const personType = cleanDoc && cleanDoc.replace(/\D/g, "").length > 11 ? "PJ" : "PF";
    const creditLimit =
      input.creditLimit !== undefined && Number.isFinite(Number(input.creditLimit)) && Number(input.creditLimit) >= 0
        ? Number(input.creditLimit)
        : Number(existing.creditLimit || 0);

    await prisma.customer.update({
      where: { id: existing.id },
      data: {
        name: input.name.trim(),
        document: cleanDoc,
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        ie: input.ie?.trim() || null,
        personType,
        taxRegime: input.customerType,
        creditLimit,
        ...(input.region !== undefined ? { region: input.region?.trim() || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
        ...(input.active !== undefined ? { active: Boolean(input.active) } : {}),
      },
    });

    await logAudit({
      operation: "CUSTOMER_EDIT",
      action: "UPDATE",
      entity: "Customer",
      entityId: existing.id,
      oldValue: `${existing.name} (${existing.taxRegime || "CONSUMIDOR_FINAL"})`,
      newValue: `${input.name.trim()} (${input.customerType})`,
      companyId,
    });

    revalidatePath("/customers");
    revalidatePath("/finance");
    revalidatePath("/pdv");
    revalidatePath("/vendas-diretas");
    revalidatePath("/sales");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao editar cliente." };
  }
}

export async function getCustomerById(customerId: string) {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) return { error: "Empresa não localizada.", customer: null };
    const customer = await prisma.customer.findFirst({
      where: { id: customerId, companyId },
    });
    if (!customer) return { error: "Cliente não encontrado.", customer: null };
    return {
      customer: {
        ...serialize(customer),
        customerType:
          customer.taxRegime === "REVENDA" || customer.taxRegime === "FUNCIONARIO"
            ? customer.taxRegime
            : "CONSUMIDOR_FINAL",
      },
    };
  } catch (err: any) {
    return { error: err.message || "Erro ao carregar cliente.", customer: null };
  }
}

export async function toggleCustomerActive(customerId: string, active: boolean) {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) return { success: false, error: "Empresa não localizada." };

    const existing = await prisma.customer.findFirst({
      where: { id: customerId, companyId },
    });
    if (!existing) return { success: false, error: "Cliente não encontrado." };

    await prisma.customer.update({
      where: { id: existing.id },
      data: { active: Boolean(active) },
    });

    await logAudit({
      operation: "CUSTOMER_STATUS",
      action: "UPDATE",
      entity: "Customer",
      entityId: existing.id,
      oldValue: existing.active ? "ATIVO" : "INATIVO",
      newValue: active ? "ATIVO" : "INATIVO",
      companyId,
    });

    revalidatePath("/customers");
    revalidatePath("/pdv");
    revalidatePath("/vendas-diretas");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao alterar status do cliente." };
  }
}

export async function deleteCustomer(customerId: string) {
  try {
    const companyId = await resolveCompanyId();
    if (!companyId) return { success: false, error: "Empresa não localizada." };

    const existing = await prisma.customer.findFirst({
      where: { id: customerId, companyId },
    });
    if (!existing) return { success: false, error: "Cliente não encontrado." };

    await prisma.$transaction(async (tx) => {
      await tx.sale.updateMany({ where: { customerId: existing.id }, data: { customerId: null } });
      await tx.order.updateMany({ where: { customerId: existing.id }, data: { customerId: null } });
      await tx.luckyCoupon.updateMany({ where: { customerId: existing.id }, data: { customerId: null } });
      await tx.subscription.deleteMany({ where: { customerId: existing.id } });
      await tx.return.deleteMany({ where: { customerId: existing.id } });
      await tx.deliveryAddress.deleteMany({ where: { customerId: existing.id } });
      await tx.customer.delete({ where: { id: existing.id } });
    });

    await logAudit({
      operation: "CUSTOMER_DELETE",
      action: "DELETE",
      entity: "Customer",
      entityId: existing.id,
      oldValue: `${existing.name} (${existing.document || "sem doc"})`,
      newValue: "DELETED",
      companyId,
    });

    revalidatePath("/customers");
    revalidatePath("/finance");
    revalidatePath("/pdv");
    revalidatePath("/vendas-diretas");
    revalidatePath("/sales");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao excluir cliente." };
  }
}
