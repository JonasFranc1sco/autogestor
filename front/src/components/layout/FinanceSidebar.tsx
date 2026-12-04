import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  IconArrowLeft,
  IconBox,
  IconCar,
  IconCash,
  IconChartBar,
  IconClipboardList,
  IconFileDollar,
  IconFileInvoice,
  IconLogout,
  IconReceipt,
  IconReportMoney,
  IconSettings,
  IconTool,
  IconUser,
  IconUserCog,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ProfileDialog } from "@/components/layout/ProfileDialog";

interface FinanceSidebarProps {
  onNavigate?: () => void;
  onCloseMobile?: () => void;
  mobileOpen?: boolean;
}

const financeItems = [
  { icon: IconChartBar, label: "Demonstrativo (DRE)", to: "/financeiro", end: true },
  { icon: IconCash, label: "Caixa", to: "/financeiro/caixa" },
  { icon: IconReceipt, label: "Contas a Pagar/Receber", to: "/financeiro/contas" },
  { icon: IconReportMoney, label: "Regime de Caixa", to: "/financeiro/fluxo-caixa" },
  { icon: IconFileInvoice, label: "Notas Fiscais", to: "/financeiro/notas-fiscais" },
];

const reportItems = [
  { icon: IconClipboardList, label: "Ordens de Serviço", to: "/financeiro/relatorios/os" },
  { icon: IconFileDollar, label: "Orçamentos", to: "/financeiro/relatorios/orcamentos" },
  { icon: IconCar, label: "Clientes e Veículos", to: "/financeiro/relatorios/clientes-veiculos" },
  { icon: IconTool, label: "Serviços e Comissões", to: "/financeiro/relatorios/servicos" },
  { icon: IconBox, label: "Produtos e Estoque", to: "/financeiro/relatorios/produtos" },
];

const managementItems = [
  { icon: IconUsers, label: "Funcionários", to: "/financeiro/funcionarios" },
  { icon: IconUserCog, label: "Usuários", to: "/financeiro/usuarios" },
  { icon: IconSettings, label: "Configurações", to: "/financeiro/configuracoes" },
];

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-10 w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-all ${
    isActive
      ? "border border-primary/20 bg-primary/10 text-primary"
      : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
  }`;

export function FinanceSidebar({ onNavigate, onCloseMobile, mobileOpen = false }: FinanceSidebarProps) {
  const { user, logout } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);

  return (
    <aside
      id="finance-sidebar"
      className={`flex h-full max-h-full w-[260px] shrink-0 flex-col overflow-hidden border-r border-border bg-surface px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4 print:hidden max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:h-dvh max-lg:w-[min(280px,85vw)] max-lg:shadow-2xl max-lg:transition-transform max-lg:duration-200 ${
        mobileOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full"
      }`}
    >
      <div className="mb-4 flex shrink-0 items-center justify-between sm:mb-6">
        <div className="flex flex-1 flex-col items-center">
          <div className="text-lg font-bold tracking-wide sm:text-xl">
            AUTO<span className="text-primary">GESTOR</span>
          </div>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fechar menu"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted lg:hidden"
          >
            <IconX size={20} />
          </button>
        )}
      </div>

      <Link
        to="/dashboard"
        onClick={onNavigate}
        className="mb-4 flex min-h-10 w-full shrink-0 items-center justify-center gap-3 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-sm font-medium text-foreground transition-all hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
      >
        <IconArrowLeft size={18} stroke={1.8} className="shrink-0" />
        <span className="truncate">Voltar à oficina</span>
      </Link>

      <nav
        className="sidebar-scroll -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1"
        aria-label="Navegação financeira"
      >
        <p className="mb-1.5 px-3.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Financeiro
        </p>
        <ul className="mb-4 space-y-1">
          {financeItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} onClick={onNavigate} className={navLinkClass}>
                  <Icon size={18} stroke={1.8} className="shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>

        <p className="mb-1.5 px-3.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Relatórios
        </p>
        <ul className="mb-4 space-y-1">
          {reportItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink to={item.to} onClick={onNavigate} className={navLinkClass}>
                  <Icon size={18} stroke={1.8} className="shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>

        <p className="mb-1.5 px-3.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Gestão
        </p>
        <ul className="space-y-1 pb-2">
          {managementItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink to={item.to} onClick={onNavigate} className={navLinkClass}>
                  <Icon size={18} stroke={1.8} className="shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-2 shrink-0 border-t border-border pt-3">
        <div className="mb-3">
          <ThemeToggle />
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            aria-label="Abrir meu perfil"
            title="Meu perfil"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted transition-colors hover:bg-primary/10 hover:text-primary"
          >
            <IconUser size={18} className="text-muted-foreground" />
          </button>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{user?.full_name || "Usuário"}</p>
            <p className="text-xs text-primary">
              {user?.role === "ADMIN" ? "Administrador" : "Gerente"}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            title="Sair"
            aria-label="Sair da conta"
          >
            <IconLogout size={16} />
          </button>
        </div>
      </div>

      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
    </aside>
  );
}
