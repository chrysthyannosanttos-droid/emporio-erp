export interface RoutePermissionRule {
  prefix: string;
  permission: string;
  label: string;
}

/**
 * Mapa único e preciso entre cada rota do sistema e sua permissão correspondente.
 * Usado pelo menu lateral (DrawerLayout) e pela guarda de acesso de rotas.
 */
export const ROUTE_PERMISSION_RULES: RoutePermissionRule[] = [
  { prefix: "/pdv/mobile", permission: "pdv.mobile", label: "PDV Mobile" },
  { prefix: "/pdv", permission: "pdv.access", label: "PDV Caixa" },
  { prefix: "/sales", permission: "sales.view", label: "Vendas" },
  { prefix: "/vendas-diretas", permission: "sales.direct", label: "Venda Direta" },
  { prefix: "/ecommerce", permission: "ecommerce.manage", label: "Cardápio Digital / Loja Online" },
  { prefix: "/distribution/orders", permission: "distribution.orders", label: "Pedidos" },
  { prefix: "/comandas", permission: "hotel.tabs", label: "Comandas / Quartos" },
  { prefix: "/contracts", permission: "contracts.manage", label: "Contratos de Venda" },
  { prefix: "/customers", permission: "crm.customers", label: "Clientes" },
  { prefix: "/crm", permission: "crm.customers", label: "CRM" },

  { prefix: "/fiscal/decretos", permission: "fiscal.decretos", label: "Decretos AL & NCMs" },
  { prefix: "/decretos", permission: "fiscal.decretos", label: "Decretos AL & NCMs" },
  { prefix: "/fiscal", permission: "fiscal.central", label: "Central Fiscal & SEFAZ" },
  { prefix: "/invoices", permission: "stock.invoices.import", label: "Radar XML & Entrada de Notas" },

  { prefix: "/purchases", permission: "purchases.manage", label: "Pedidos de Compra & Cotações" },
  { prefix: "/reports/purchases-by-supplier", permission: "purchases.manage", label: "Compras por Fornecedor" },
  { prefix: "/suppliers", permission: "stock.suppliers", label: "Cadastro de Fornecedores" },

  { prefix: "/stock/new", permission: "stock.create_edit", label: "Cadastrar Produto" },
  { prefix: "/stock/inventory", permission: "stock.inventory", label: "Balanço & Inventário" },
  { prefix: "/stock", permission: "stock.view", label: "Estoque & Produtos" },
  { prefix: "/mercadologico", permission: "stock.categories", label: "Categorias" },
  { prefix: "/pricing", permission: "stock.pricing.change", label: "Precificação & Margens" },
  { prefix: "/labels", permission: "stock.labels", label: "Impressão de Etiquetas" },
  { prefix: "/scales", permission: "scale.view", label: "Balanças (Toledo MGV6)" },
  { prefix: "/expirations", permission: "stock.expirations", label: "Controle de Validades" },
  { prefix: "/losses", permission: "stock.losses", label: "Avarias & Perdas" },
  { prefix: "/coi", permission: "stock.coi", label: "Operações de Estoque (COI)" },
  { prefix: "/production", permission: "production.manage", label: "Produção Própria" },
  { prefix: "/assets", permission: "assets.manage", label: "Ativo Imobilizado" },

  { prefix: "/restaurant/pdv", permission: "restaurant.pdv", label: "PDV Touch & Mesas" },
  { prefix: "/restaurant/kds", permission: "restaurant.kds", label: "Cozinha (KDS)" },
  { prefix: "/restaurant/recipes", permission: "restaurant.recipes", label: "Fichas Técnicas" },

  { prefix: "/finance/reconciliation", permission: "finance.reconciliation", label: "Conciliação Bancária" },
  { prefix: "/finance/cash-closings", permission: "finance.cash_closings", label: "Fechamento & Tesouraria" },
  { prefix: "/finance", permission: "finance.payables", label: "Financeiro Completo" },
  { prefix: "/reports", permission: "finance.reports", label: "Relatórios & BI" },

  { prefix: "/tasks", permission: "tasks.manage", label: "Tarefas & Agenda" },
  { prefix: "/pops", permission: "pops.view", label: "POPs & Manuais" },
];

export function getRequiredPermissionForPath(pathname: string | null | undefined): string | null {
  if (!pathname || pathname === "/") return null;
  for (const rule of ROUTE_PERMISSION_RULES) {
    if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
      return rule.permission;
    }
  }
  return null;
}

export function hasEffectivePermission(
  userRole: string | null | undefined,
  effectivePermissions: string[] | undefined,
  requiredPermission: string | null | undefined
): boolean {
  if (!requiredPermission) return true;
  if ((userRole || "").trim().toUpperCase() === "ADMIN") return true;
  if (!effectivePermissions) return false;
  return effectivePermissions.includes(requiredPermission);
}
