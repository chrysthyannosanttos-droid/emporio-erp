/**
 * Utilitário central para movimentação de estoque com suporte a produtos fracionados
 * ("Cigarro Avulso", "Dose de Bebida", etc.).
 *
 * Quando um produto vendido/devolvido possui `parentProductId` e `unitConvFactor > 0`,
 * a movimentação é convertida (`qty * unitConvFactor`) e aplicada diretamente no
 * estoque do produto pai (maço, garrafa, fardo, etc.).
 */

export interface StockAdjustmentItem {
  productId: string;
  quantity: number;
}

export function roundStockQty(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

export async function adjustProductStockWithParent(
  db: any,
  items: StockAdjustmentItem[],
  direction: "DECREMENT" | "INCREMENT"
): Promise<void> {
  if (!items || items.length === 0) return;

  const validItems = items.filter(
    (it) => it && it.productId && Number(it.quantity) > 0
  );
  if (validItems.length === 0) return;

  const productIds = Array.from(new Set(validItems.map((it) => it.productId)));
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      parentProductId: true,
      unitConvFactor: true,
      parentProduct: {
        select: { id: true },
      },
    },
  });

  const prodMap = new Map<
    string,
    {
      id: string;
      parentProductId: string | null;
      unitConvFactor: number | null;
      parentProduct: { id: string } | null;
    }
  >(products.map((p: any) => [p.id, p]));

  const deltaByTargetId = new Map<string, number>();

  for (const item of validItems) {
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const prod = prodMap.get(item.productId);
    if (!prod) continue;

    const factor = Number(prod.unitConvFactor || 1);
    const useParent = Boolean(
      prod.parentProductId && prod.parentProduct?.id && factor > 0
    );
    const targetId = useParent ? (prod.parentProductId as string) : prod.id;
    const rawQty = useParent ? qty * factor : qty;
    const prev = deltaByTargetId.get(targetId) || 0;
    deltaByTargetId.set(targetId, roundStockQty(prev + rawQty));
  }

  const entries = Array.from(deltaByTargetId.entries()).filter(
    ([, totalDelta]) => totalDelta > 0
  );
  if (entries.length === 0) return;

  // Executa todos os ajustes de estoque em uma única query SQL para evitar
  // múltiplos round-trips dentro de transações interativas (evita timeout P2028)
  if (typeof db.$executeRawUnsafe === "function") {
    const sign = direction === "DECREMENT" ? -1 : 1;
    const params: Array<string | number> = [];
    const valuesSql = entries
      .map(([targetId, totalDelta], idx) => {
        const pId = idx * 2 + 1;
        const pDelta = idx * 2 + 2;
        params.push(targetId, roundStockQty(totalDelta * sign));
        return `($${pId}::text, $${pDelta}::double precision)`;
      })
      .join(", ");

    await db.$executeRawUnsafe(
      `UPDATE "products" AS p SET "stock" = p."stock" + v.delta FROM (VALUES ${valuesSql}) AS v(id, delta) WHERE p."id" = v.id`,
      ...params
    );
    return;
  }

  await Promise.all(
    entries.map(([targetId, totalDelta]) =>
      db.product.update({
        where: { id: targetId },
        data: {
          stock:
            direction === "DECREMENT"
              ? { decrement: totalDelta }
              : { increment: totalDelta },
        },
      }),
    ),
  );
}

export function computeEffectiveStock(product: {
  stock?: any;
  parentProductId?: string | null;
  unitConvFactor?: any;
  parentProduct?: { stock?: any } | null;
}): number {
  const ownStock = Number(product.stock || 0);
  const factor = Number(product.unitConvFactor || 1);
  if (product.parentProductId && product.parentProduct && factor > 0) {
    const parentStock = Number(product.parentProduct.stock || 0);
    if (parentStock <= 0) return 0;
    return Math.max(0, Math.floor((parentStock + 1e-9) / factor));
  }
  return ownStock;
}
