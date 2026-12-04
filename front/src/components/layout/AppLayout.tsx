import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { IconMenu } from "@tabler/icons-react";
import { Sidebar } from "@/components/layout/Sidebar";

const ROUTE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/os": "Ordens de Serviço",
  "/vendas": "Vendas",
  "/agenda": "Agenda",
  "/clientes": "Clientes",
  "/veiculos": "Veículos",
  "/orcamento": "Orçamento",
  "/produtos": "Produtos",
  "/servicos": "Serviços",
  "/estoque": "Estoque",
  "/caixa": "Caixa",
  "/relatorios": "Relatórios",
  "/funcionarios": "Funcionários",
  "/usuarios": "Usuários",
  "/configuracoes": "Configurações",
};

function getRouteTitle(pathname: string): string | null {
  if (ROUTE_TITLES[pathname]) return ROUTE_TITLES[pathname];
  if (pathname.startsWith("/os/")) return "Ordem de Serviço";
  if (pathname.startsWith("/vendas/")) return "Venda";
  return null;
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const routeTitle = getRouteTitle(pathname);

  useEffect(() => {
    if (!mobileOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }

    function handleResize() {
      if (window.innerWidth >= 1024) {
        setMobileOpen(false);
      }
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

      <Sidebar
        mobileOpen={mobileOpen}
        onNavigate={() => setMobileOpen(false)}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:overflow-visible">
        <header className="flex shrink-0 items-center gap-3 border-b border-border bg-surface px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] lg:hidden print:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menu"
            aria-expanded={mobileOpen}
            aria-controls="app-sidebar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <IconMenu size={22} />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 font-bold tracking-wide">
              AUTO<span className="text-primary">GESTOR</span>
            </span>
            {routeTitle && (
              <>
                <span className="text-border" aria-hidden="true">/</span>
                <span className="truncate text-sm text-muted-foreground">{routeTitle}</span>
              </>
            )}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain pb-[env(safe-area-inset-bottom)] print:overflow-visible print:pb-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
