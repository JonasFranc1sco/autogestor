# Frontend — Visão Geral

Aplicação SPA responsiva (Desktop e Mobile) construída com React 19, TypeScript, React Router 7, Vite 8, Tailwind CSS v4 e shadcn/ui, também empacotada como **Aplicativo Desktop nativo** (Windows e Linux) via Electron 45 + `electron-vite` + `electron-builder`.

---

## Stack

| Componente | Tecnologia | Versão |
|------------|------------|--------|
| Framework | React | 19.2.8 |
| Roteamento | React Router DOM | 7.18.4 |
| Build Web | Vite | 8.2.0 |
| Desktop | Electron / electron-vite / electron-builder | 45.5.0 / 6.0.0 / 26.18.0 |
| CSS | Tailwind CSS v4 | 4.3.3 |
| UI | shadcn/ui (`base-nova` / `@base-ui/react`) | 4.16.2 |
| Formulários | React Hook Form + Zod | 7.90.0 / 4.6.7 |
| Notificações | Sonner | 2.0.8 |
| HTTP | Axios | 1.19.0 |
| Ícones | `@tabler/icons-react` + `lucide-react` | 3.46.0 / 1.31.0 |
| Testes E2E | Playwright | 1.64.1 |
| Lint | Oxlint | 1.75.0 |

---

## Estrutura

```text
front/
├── electron/                 # Processo principal (main.ts) e preload (preload.ts)
├── scripts/                  # publish-downloads.mjs (publicação segura de instaladores)
├── e2e/                      # Testes ponta-a-ponta Playwright
├── public/                   # Favicon, imagens de marketing e downloads/ (instaladores)
└── src/
    ├── main.tsx              # Entry point (ThemeProvider + App)
    ├── App.tsx               # BrowserRouter/HashRouter, React.lazy e ProtectedRoute
    ├── index.css             # Tailwind v4, tokens oklch, View Transitions e .sidebar-scroll
    ├── contexts/             # AuthContext, ThemeContext
    ├── services/             # 24 módulos de integração com a API + paginação
    ├── pages/                # 30 páginas (Operação, Cadastros + pages/finance/*)
    ├── components/
    │   ├── layout/           # AppLayout, Sidebar, FinanceLayout, FinanceSidebar, PageLayout, Dialog, ProfileDialog, AddressForm
    │   ├── dialogs/          # PaymentDialog, Client/Vehicle/ProductFormDialog
    │   ├── finance/          # ReportHeader
    │   ├── fiscal/           # FiscalDocumentsCard
    │   ├── settings/         # PaymentMachinesSettings, PixAccountsSettings, FiscalSettings, DesktopAppSettings
    │   └── ui/               # SearchableSelect, Pagination, ThemeToggle, Form, shadcn/*
    └── lib/                  # format.ts, masks.ts, errors.ts, utils.ts
```

---

## Comandos Principais

```bash
cd front
pnpm install          # Instala dependências + binário Electron (postinstall)
pnpm dev:web          # Servidor web de desenvolvimento (http://localhost:5173)
pnpm dev              # Modo desenvolvimento Desktop (Electron + HMR)
pnpm build:web        # Type check + build de produção web (dist/)
pnpm build            # Type check + build Electron (out/)
pnpm package:win      # Gera instalador Windows (.exe) e publica em public/downloads/
pnpm package:linux    # Gera .AppImage, .rpm e .deb e publica em public/downloads/
pnpm package:all      # Gera instaladores Linux + Windows
pnpm lint             # Oxlint
pnpm test:e2e         # Testes ponta-a-ponta Playwright
```

Consulte também [Páginas](paginas.md), [Componentes](componentes.md), [Serviços](servicos.md), [Configuração](configuracao.md) e [Aplicativo Desktop](desktop.md).
