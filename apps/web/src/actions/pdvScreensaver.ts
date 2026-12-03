"use server";

import { prisma } from "@emporio/database";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";

export interface PdvScreensaverAd {
  id: string;
  title: string;
  desc: string;
  badge: string;
  color: string;
  imageUrl: string;
  active: boolean;
}

export interface PdvScreensaverConfig {
  idleTimeoutSec: number;
  rotationSpeedSec: number;
  ads: PdvScreensaverAd[];
}

const DEFAULT_ADS: PdvScreensaverAd[] = [
  {
    id: "default-1",
    title: "LEVE 3 PAGUE 2 HEINEKEN",
    desc: "Cerveja Heineken Long Neck 330ml - O item de menor valor sai inteiramente grátis!",
    badge: "OFERTA BOGO",
    color: "from-emerald-600 to-teal-500",
    imageUrl: "https://images.unsplash.com/photo-1600788886242-5c96aabe3757?q=80&w=600",
    active: true,
  },
  {
    id: "default-2",
    title: "QUARTA DO HORTIFRÚTI",
    desc: "Toda a seção de FLV (Frutas, Legumes e Verduras) com 20% de desconto direto na balança!",
    badge: "DESCONTO ESPECIAL",
    color: "from-amber-600 to-orange-500",
    imageUrl: "https://images.unsplash.com/photo-1542838132-92c53300491e?q=80&w=600",
    active: true,
  },
  {
    id: "default-3",
    title: "CADASTRE SEU CPF NA NOTA",
    desc: "Participe do nosso Clube de Vantagens e ganhe até 3% de cashback creditado na hora!",
    badge: "CASHBACK CRM",
    color: "from-indigo-600 to-purple-500",
    imageUrl: "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?q=80&w=600",
    active: true,
  },
];

const PROVIDER_KEY = "PDV_SCREENSAVER";

export async function getPdvScreensaverConfig(): Promise<{
  config: PdvScreensaverConfig;
  error?: string;
}> {
  const fallback: PdvScreensaverConfig = {
    idleTimeoutSec: 15,
    rotationSpeedSec: 4,
    ads: DEFAULT_ADS,
  };

  try {
    const session = await getSession();
    if (!session?.companyId) {
      return { config: fallback, error: "Sessão não autenticada" };
    }

    const row = await prisma.paymentGatewayConfig.findUnique({
      where: {
        companyId_provider: {
          companyId: session.companyId,
          provider: PROVIDER_KEY,
        },
      },
    });

    if (!row?.accountInfo) {
      return { config: fallback };
    }

    const parsed = JSON.parse(row.accountInfo);
    return {
      config: {
        idleTimeoutSec: Number(parsed.idleTimeoutSec || 15),
        rotationSpeedSec: Number(parsed.rotationSpeedSec || 4),
        ads: Array.isArray(parsed.ads) ? parsed.ads : DEFAULT_ADS,
      },
    };
  } catch (err: any) {
    return { config: fallback, error: err.message };
  }
}

export async function savePdvScreensaverConfig(config: PdvScreensaverConfig) {
  try {
    const session = await getSession();
    if (!session?.companyId) {
      return { ok: false, error: "Sessão inválida ou empresa não vinculada." };
    }

    const cleanConfig: PdvScreensaverConfig = {
      idleTimeoutSec: Math.max(5, Math.min(300, Number(config.idleTimeoutSec || 15))),
      rotationSpeedSec: Math.max(2, Math.min(60, Number(config.rotationSpeedSec || 4))),
      ads: (config.ads || []).map((ad, idx) => ({
        id: ad.id || `ad-${Date.now()}-${idx}`,
        title: (ad.title || "OFERTA ESPECIAL").trim(),
        desc: (ad.desc || "").trim(),
        badge: (ad.badge || "PROMOÇÃO").trim(),
        color: ad.color || "from-indigo-600 to-blue-600",
        imageUrl: (ad.imageUrl || "").trim(),
        active: ad.active !== false,
      })),
    };

    await prisma.paymentGatewayConfig.upsert({
      where: {
        companyId_provider: {
          companyId: session.companyId,
          provider: PROVIDER_KEY,
        },
      },
      update: {
        active: true,
        status: "CONNECTED",
        accountInfo: JSON.stringify(cleanConfig),
      },
      create: {
        companyId: session.companyId,
        provider: PROVIDER_KEY,
        active: true,
        status: "CONNECTED",
        accountInfo: JSON.stringify(cleanConfig),
      },
    });

    revalidatePath("/settings/pdv-screensaver");
    revalidatePath("/pdv");
    return { ok: true, config: cleanConfig };
  } catch (err: any) {
    return { ok: false, error: err.message || "Erro ao salvar descanso de tela." };
  }
}

