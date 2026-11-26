export interface StoreEligibilityProductInput {
  active?: boolean | null;
  isRawMaterial?: boolean | null;
  isPackaging?: boolean | null;
  name?: string | null;
  category?: { name?: string | null } | null;
}

/**
 * Determina se um produto pertence à categoria "Para Revenda" e está apto
 * a ser publicado/exibido na loja online (Cardápio Digital).
 * Exclui insumos, matérias-primas, embalagens, uso/consumo e comodatos/equipamentos.
 */
export function isProductEligibleForStore(product: StoreEligibilityProductInput): boolean {
  if (product.active === false) return false;
  if (product.isRawMaterial === true) return false;
  if (product.isPackaging === true) return false;

  const catName = (product.category?.name || "").toLowerCase();
  const prodName = (product.name || "").toLowerCase();

  // Insumos e embalagens por categoria
  if (
    catName.includes("insumo") ||
    catName.includes("matéria-prima") ||
    catName.includes("materia-prima") ||
    catName.includes("matérias-primas") ||
    catName.includes("materias-primas") ||
    catName.includes("embalag")
  ) {
    return false;
  }

  // Uso e consumo / escritório / limpeza
  if (
    catName.includes("escritório") ||
    catName.includes("escritorio") ||
    catName.includes("descartáveis") ||
    catName.includes("descartaveis") ||
    catName.includes("higiene") ||
    catName.includes("limpeza")
  ) {
    return false;
  }

  // Comodatos e equipamentos
  if (
    catName.includes("comodato") ||
    catName.includes("equipamento") ||
    prodName.includes("freezer") ||
    prodName.includes("estufa 8bd") ||
    prodName.includes("maquina de capsulas") ||
    prodName.includes("máquina de capsulas")
  ) {
    return false;
  }

  return true;
}

export function isCategoryEligibleForStore(categoryName?: string | null): boolean {
  return isProductEligibleForStore({
    active: true,
    isRawMaterial: false,
    isPackaging: false,
    name: "",
    category: { name: categoryName },
  });
}
