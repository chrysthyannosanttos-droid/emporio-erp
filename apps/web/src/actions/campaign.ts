"use server";

import { prisma } from "@emporio/database";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";

export async function getCampaigns() {
  try {
    const session = await getSession();
    if (!session?.companyId) return { error: "Não autorizado", campaigns: [] };
    const campaigns = await prisma.campaign.findMany({
      where: { companyId: session.companyId },
      include: {
        product: true,
      },
      orderBy: { createdAt: "desc" }
    });
    return { campaigns };
  } catch (err: any) {
    return { error: err.message || "Erro ao obter campanhas", campaigns: [] };
  }
}

export async function createCampaign(data: {
  name: string;
  type: string;
  description?: string;
  startDate: string;
  endDate?: string;
  active: boolean;
  rules?: any;
  productId?: string;
}) {
  try {
    const session = await getSession();
    const companyId = session?.companyId;
    if (!companyId) return { error: "Não autorizado." };

    const campaign = await prisma.campaign.create({
      data: {
        name: data.name,
        type: data.type,
        description: data.description,
        startDate: new Date(data.startDate),
        endDate: data.endDate ? new Date(data.endDate) : null,
        active: data.active,
        rules: data.rules ? JSON.stringify(data.rules) : null,
        productId: data.productId || null,
        companyId
      }
    });

    revalidatePath("/crm");
    return { success: true, campaign };
  } catch (err: any) {
    return { error: err.message || "Erro ao criar campanha" };
  }
}

export async function toggleCampaignStatus(id: string, active: boolean) {
  try {
    const session = await getSession();
    if (!session?.companyId) return { error: "Não autorizado." };
    await prisma.campaign.updateMany({
      where: { id, companyId: session.companyId },
      data: { active }
    });
    revalidatePath("/crm");
    return { success: true };
  } catch (err: any) {
    return { error: err.message || "Erro ao atualizar status da campanha" };
  }
}
