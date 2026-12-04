import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { IconMenu } from "@tabler/icons-react";
import { FinanceSidebar } from "@/components/layout/FinanceSidebar";

const FINANCE_TITLES: Record<string, string> = {
  "/financeiro": "Demonstrativo (DRE)",
  "/financeiro/caixa": "Caixa",
  "/financeiro/contas": "Contas a Pagar e Receber",
  "/financeiro/fluxo-caixa": "Regime de Caixa",
  "/financeiro/relatorios/os": "Relatório de OS",
  "/financeiro/relatorios/orcamentos": "Relatório de Orçamentos",
  "/financeiro/relatorios/clientes-veiculos": "Clientes e Veículos",
  "/financeiro/relatorios/servicos": "Serviços e Comissões",
  "/financeiro/relatorios/produtos": "Produtos e Estoque",
  "/financeiro/funcionarios": "Funcionários",
  "/financeiro/usuarios": "Usuários",
  "/financeiro/configuracoes": "Configurações",
};

export function FinanceLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const routeTitle = FINANCE_TITLES[pathname] ?? "Financeiro";

  useEffect(() => {
    if (!mobileOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    function handleResize() {
      if (window.innerWidth >= 1024) setMobileOpen(false);
    }

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [mobileOpen]);

  return (
    <div className="flex h-dvh w-full overflow-hidden print:h-auto print:overflow-visible">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] lg:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <FinanceSidebar
        mobileOpen={mobileOpen}
        onNavigate={() => setMobileOpen(false)}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:overflow-visible">
        <header className="flex shrink-0 items-center gap-3 border-b border-border bg-surface px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] lg:hidden print:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menu financeiro"
            aria-expanded={mobileOpen}
            aria-controls="finance-sidebar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <IconMenu size={22} />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 font-bold tracking-wide">
              FINANCEIRO
            </span>
            <span className="text-border" aria-hidden="true">/</span>
            <span className="truncate text-sm text-muted-foreground">{routeTitle}</span>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain pb-[env(safe-area-inset-bottom)] print:overflow-visible print:pb-0">
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}
