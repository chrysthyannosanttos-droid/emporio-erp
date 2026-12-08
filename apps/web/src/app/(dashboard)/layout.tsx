import { getTenantTheme } from "@/actions/theme";
import { getCompanyModulesConfig } from "@/actions/modules";
import { listStores } from "@/actions/stores";
import { getSession } from "@/lib/session";
import { validateActiveSession } from "@/actions/auth";
import { getUserEffectivePermissions } from "@/lib/permissions";
import { redirect } from "next/navigation";
import { DrawerLayout } from "./DrawerLayout";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  if (session.isSuperAdmin && !session.companyId) {
    redirect("/master");
  }

  // Validação de acesso simultâneo: se o usuário conectou em outro dispositivo, encerra esta sessão
  const sessionStatus = await validateActiveSession();
  if (!sessionStatus.valid) {
    if (sessionStatus.reason === "CONCURRENT_LOGIN") {
      redirect("/login?reason=concurrent_session");
    }
    redirect("/login");
  }

  // Se o colaborador for do perfil caixa dedicado (OPERATOR ou CASHIER), redireciona para a Frente de Caixa (PDV).
  // Outros perfis (SUPERVISOR, STOCKIST, FINANCIAL, MANAGER ou customizados) seguem normalmente no painel.
  const roleUpper = (session.role || "").trim().toUpperCase();
  const isCashier = roleUpper === "OPERATOR" || roleUpper === "CASHIER";

  if (isCashier) {
    redirect("/pdv");
  }

  // ADMIN e SuperAdmin têm acesso total; os demais carregam suas permissões efetivas (perfil + overrides).
  const effectivePermissions: string[] =
    session.role === "ADMIN" || Boolean(session.isSuperAdmin)
      ? []
      : await getUserEffectivePermissions(session.userId).catch(() => []);

  const canMobilePdv =
    session.role === "ADMIN" ||
    Boolean(session.isSuperAdmin) ||
    effectivePermissions.includes("pdv.mobile");

  const [{ theme }, { activeModules, operationTypes }, storesRes] = await Promise.all([
    getTenantTheme(),
    getCompanyModulesConfig(),
    listStores(),
  ]);

  const tenantStores = (storesRes.stores || []).map((s: any) => ({
    id: String(s.id),
    name: String(s.tradeName || s.name),
  }));

  const userInitials = session.name.substring(0, 2).toUpperCase();
  const userName = session.name;
  const userRole = session.role;
  const isMasterEligible =
    session.role === "ADMIN" ||
    Boolean(session.isSuperAdmin) ||
    session.name.toLowerCase().includes("cristiano");

  const isCristiano =
    Boolean(session.isSuperAdmin) ||
    session.name.toLowerCase().includes("cristiano") ||
    Boolean(session.email?.toLowerCase().includes("cristiano"));

  return (
    <DrawerLayout
      userName={userName}
      userRole={userRole}
      userInitials={userInitials}
      logoUrl={theme?.logoPrincipal ?? null}
      activeModules={activeModules}
      operationTypes={operationTypes}
      canMobilePdv={canMobilePdv}
      effectivePermissions={effectivePermissions}
      isMasterEligible={isMasterEligible}
      isCristiano={isCristiano}
      stores={tenantStores}
    >
      {children}
    </DrawerLayout>
  );
}
