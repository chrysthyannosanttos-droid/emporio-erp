"use server";

import { prisma } from "@emporio/database";
import { getSession } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { toPlain } from "@/lib/serialize";
import { logAudit } from "./audit";

export async function getB2BOrders() {
  try {
    const session = await getSession();
    if (!session?.companyId) return { error: "Não autorizado", orders: [] };

    const orders = await prisma.order.findMany({
      where: { companyId: session.companyId },
      include: {
        customer: { select: { id: true, name: true, document: true, phone: true } },
        seller: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { name: true, unit: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return { orders: toPlain(orders) };
  } catch (err: any) {
    return { error: err.message || "Erro ao buscar pedidos B2B", orders: [] };
  }
}

export async function createB2BOrder(data: {
  customerId?: string;
  customerName?: string;
  sellerId?: string;
  orderNumber?: string;
  paymentTerm?: string;
  freightType?: string;
  notes?: string;
  items: { productId: string; quantity: number; unitPrice: number; discount?: number }[];
}) {
  try {
    const session = await getSession();
    if (!session?.companyId) return { error: "Sessão expirada ou inválida" };

    if (!data.items || data.items.length === 0) {
      return { error: "O pedido deve ter pelo menos 1 item." };
    }

    let subtotal = 0;
    let totalDiscount = 0;

    const orderItemsData = data.items.map((item) => {
      const itemSubtotal = item.quantity * item.unitPrice;
      const itemDiscount = item.discount || 0;
      const itemTotal = itemSubtotal - itemDiscount;

      subtotal += itemSubtotal;
      totalDiscount += itemDiscount;

      return {
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: itemDiscount,
        total: itemTotal,
      };
    });

    const total = subtotal - totalDiscount;

    const order = await prisma.order.create({
      data: {
        companyId: session.companyId,
        customerId: data.customerId || null,
        customerName: data.customerName?.trim() || null,
        sellerId: data.sellerId || null,
        orderNumber: data.orderNumber || null,
        paymentTerm: data.paymentTerm || "À vista",
        freightType: data.freightType || "CIF",
        notes: data.notes || null,
        subtotal,
        discount: totalDiscount,
        total,
        status: "CONFIRMED",
        items: {
          create: orderItemsData,
        },
      },
      include: { items: true },
    });

    // Se o pedido for confirmado, criar automaticamente a PickingList para a expedição
    await prisma.pickingList.create({
      data: {
        orderId: order.id,
        companyId: session.companyId,
        status: "PENDING",
        items: {
          create: order.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            pickedQty: 0,
            status: "PENDING",
          })),
        },
      },
    });

    revalidatePath("/distribution/orders");
    return { success: true, order: toPlain(order) };
  } catch (err: any) {
    return { error: err.message || "Erro ao criar pedido B2B" };
  }
}

export async function updateB2BOrderStatus(orderId: string, status: string) {
  try {
    const session = await getSession();
    if (!session?.companyId) return { error: "Não autorizado" };

    const order = await prisma.order.update({
      where: { id: orderId, companyId: session.companyId },
      data: { status },
    });

    revalidatePath("/distribution/orders");
    return { success: true, order: toPlain(order) };
  } catch (err: any) {
    return { error: err.message || "Erro ao atualizar status do pedido" };
  }
}

export async function updateB2BOrder(input: {
  orderId: string;
  customerName?: string;
  paymentTerm?: string;
  freightType?: string;
  notes?: string;
  status?: string;
  discount?: number;
}) {
  try {
    const session = await getSession();
    if (!session?.companyId) return { success: false, error: "Não autorizado" };

    const existing = await prisma.order.findFirst({
      where: { id: input.orderId, companyId: session.companyId },
    });
    if (!existing) return { success: false, error: "Pedido não encontrado." };

    const subtotal = Number(existing.subtotal || 0);
    const nextDiscount =
      input.discount !== undefined ? Math.max(0, Number(input.discount || 0)) : Number(existing.discount || 0);
    const nextTotal = Math.max(0, Number((subtotal - nextDiscount).toFixed(2)));

    await prisma.order.update({
      where: { id: existing.id },
      data: {
        customerName: input.customerName?.trim() || existing.customerName,
        paymentTerm: input.paymentTerm?.trim() || existing.paymentTerm,
        freightType: input.freightType || existing.freightType,
        notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
        status: input.status || existing.status,
        discount: nextDiscount,
        total: nextTotal,
      },
    });

    await logAudit({
      operation: "ORDER_EDIT",
      action: "UPDATE",
      entity: "Order",
      entityId: existing.id,
      oldValue: `${existing.customerName || "Pedido"} | R$ ${Number(existing.total).toFixed(2)} | ${existing.status}`,
      newValue: `${input.customerName || existing.customerName || "Pedido"} | R$ ${nextTotal.toFixed(2)} | ${input.status || existing.status}`,
      companyId: session.companyId,
      userId: session.userId,
    });

    revalidatePath("/distribution/orders");
    revalidatePath("/telesales");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao atualizar pedido." };
  }
}

export async function deleteB2BOrder(orderId: string) {
  try {
    const session = await getSession();
    if (!session?.companyId) return { success: false, error: "Não autorizado" };

    const existing = await prisma.order.findFirst({
      where: { id: orderId, companyId: session.companyId },
    });
    if (!existing) return { success: false, error: "Pedido não encontrado." };

    await prisma.$transaction(async (tx) => {
      await tx.pickingList.deleteMany({ where: { orderId: existing.id } });
      await tx.routeStop.deleteMany({ where: { orderId: existing.id } });
      await tx.invoice.updateMany({ where: { orderId: existing.id }, data: { orderId: null } });
      await tx.transaction.deleteMany({ where: { companyId: session.companyId!, orderId: existing.id } });
      await tx.order.delete({ where: { id: existing.id } });
    });

    await logAudit({
      operation: "ORDER_DELETE",
      action: "DELETE",
      entity: "Order",
      entityId: existing.id,
      oldValue: `${existing.orderNumber || existing.id.slice(0, 8)} | R$ ${Number(existing.total).toFixed(2)}`,
      newValue: "DELETED",
      companyId: session.companyId,
      userId: session.userId,
    });

    revalidatePath("/distribution/orders");
    revalidatePath("/telesales");
    revalidatePath("/finance");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao excluir pedido." };
  }
}
