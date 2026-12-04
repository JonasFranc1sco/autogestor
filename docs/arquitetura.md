# Arquitetura do Sistema

Visão detalhada da arquitetura do Autogestor, incluindo estrutura de pastas,
multi-tenancy, fluxos de autenticação, empacotamento desktop e padrões adotados.

---

## Diagrama de Componentes

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    FRONTEND (Web SPA + Desktop Electron)                │
│                                                                         │
│  ┌──────────────┐  ┌────────────────┐  ┌────────────┐  ┌─────────────┐ │
│  │ 30 Páginas   │  │ Componentes    │  │ Contexts   │  │ 24 Serviços │ │
│  │ (React.lazy) │  │ AppLayout /    │  │ AuthCtx    │  │ api.ts      │ │
│  │              │  │ FinanceLayout  │  │ ThemeCtx   │  │ auth, token │ │
│  │ Landing, OS, │  │ Dialog (Portal)│  │            │  │ serviceOrder│ │
│  │ Sales, Budget│  │ SearchableSel. │  │            │  │ sale, budget│ │
│  │ Finance, ... │  │ Fiscal, ui/*   │  │            │  │ finance, ...│ │
│  └──────────────┘  └────────────────┘  └────────────┘  └─────────────┘ │
│                                                                         │
│  ┌──────────────────────────────┐  ┌─────────────────────────────────┐ │
│  │ Lib / Utils                  │  │ Electron Shell (Desktop)        │ │
│  │ format, masks, errors, cn()  │  │ main.ts (min 360x500), preload  │ │
│  └──────────────────────────────┘  └─────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ HTTP/HTTPS (Axios + JWT + HttpOnly Cookie)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                       BACKEND (Django 6 + DRF)                          │
│                                                                         │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ config/ (settings.py, urls.py, wsgi.py, asgi.py)                  │  │
│  └───────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌─────────┐               │
│  │ core   │ │ users  │ │clients │ │vehicles│ │employees│               │
│  └────────┘ └────────┘ └────────┘ └────────┘ └─────────┘               │
│  ┌────────┐ ┌────────┐ ┌─────────────┐ ┌──────────┐ ┌────────┐         │
│  │products│ │services│ │service_order│ │scheduling│ │payments│         │
│  └────────┘ └────────┘ └─────────────┘ └──────────┘ └────────┘         │
│  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐                           │
│  │ sales  │ │budgets │ │finance │ │ fiscal │                           │
│  └────────┘ └────────┘ └────────┘ └────────┘                           │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ SQL (psycopg 3 / dj-database-url)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│               DATABASE (PostgreSQL 16 prod / SQLite dev)                │
│                                                                         │
│  core_workshop, core_address, users_user, clients_client,               │
│  vehicles_vehicle, employees_employee, products_product,                │
│  products_stockmovement, services_service, service_order_*,             │
│  sales_sale*, budgets_budget, scheduling_appointment,                   │
│  payments_paymentmachine*, payments_pixaccount, payments_payment,       │
│  finance_financialentry*, fiscal_*, token_blacklist_*                   │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Estrutura de Pastas — Backend

```text
api/
├── Dockerfile                   # Imagem Python 3.12 não-root + Gunicorn + WhiteNoise
├── manage.py                    # CLI Django (inclui comando seed_demo)
├── requirements.txt             # Dependências Python fixadas
│
├── config/                      # Configurações do projeto
│   ├── settings.py              # Env loader, JWT, CORS, throttle, cache, HSTS
│   ├── urls.py                  # Roteamento /api/*, /media/ e OpenAPI (DEBUG)
│   ├── wsgi.py
│   └── asgi.py
│
├── core/                        # Base compartilhada e visões transversais
│   ├── models.py                # BaseModel (UUID), Address, Workshop (com logo)
│   ├── tenancy.py               # Mixin/helper de isolamento multi-tenant
│   ├── pagination.py            # DefaultPagination (page_size padrão 20, máx. 200)
│   ├── validators.py            # Validação de CPF/CNPJ/placa
│   ├── lookups.py               # Consulta de CEP (BrasilAPI / ViaCEP)
│   ├── views.py                 # Workshop, Logo, Dashboard, Caixa, Relatórios, CEP
│   └── management/commands/     # Comando seed_demo
│
├── users/                       # Autenticação, perfil, usuários e 13 permissões
├── clients/                     # Clientes PF/PJ + endereço
├── vehicles/                    # Veículos + histórico de OS por veículo
├── employees/                   # Funcionários/mecânicos + endereço
├── products/                    # Produtos (com NCM/CFOP/CSOSN/CEST) + StockMovement (NF entrada)
├── services/                    # Catálogo de serviços (com LC 116 / ISS e terceirização)
├── service_order/               # OS, itens (serviços/peças), eventos e anexos
├── sales/                       # Vendas diretas de balcão + itens + baixa de estoque
├── budgets/                     # Orçamentos com aprovação/recusa e rastreio de conversão
├── scheduling/                  # Agenda / agendamentos
├── payments/                    # Maquininhas, taxas por parcela, contas PIX e pagamentos (OS/Venda)
├── finance/                     # Contas a Pagar/Receber (pagamentos mensais de fixas), DRE, Caixa e Relatórios
└── fiscal/                      # Configuração fiscal, NF-e/NFC-e/NFS-e, provedores plugáveis e webhooks
```

---

## Estrutura de Pastas — Frontend

```text
front/
├── Dockerfile                   # Multi-stage Node 22 + nginx-unprivileged
├── nginx.conf                   # SPA fallback, headers CSP e /downloads/ (=404)
├── index.html                   # viewport-fit=cover, theme-color, anti-flash de tema
├── package.json                 # Scripts web, Electron, package e Playwright E2E
├── vite.config.ts               # Build web
├── electron.vite.config.ts      # Build main, preload e renderer Electron
├── electron-builder.yml         # Empacotamento NSIS (Win) e AppImage/RPM/DEB (Linux)
├── playwright.config.ts         # Configuração E2E
│
├── electron/
│   ├── main.ts                  # BrowserWindow (1280x800, min 360x500)
│   └── preload.ts               # contextBridge expondo window.electron
│
├── scripts/
│   └── publish-downloads.mjs    # Valida e copia instaladores de release/ → public/downloads/
│
├── e2e/                         # Suíte de testes Playwright (auth, cadastros, OS, etc.)
│
└── src/
    ├── main.tsx                 # Entry point React + ThemeProvider
    ├── App.tsx                  # BrowserRouter/HashRouter + React.lazy + ProtectedRoute
    ├── index.css                # Tailwind v4, tokens oklch, View Transitions, .sidebar-scroll
    ├── contexts/                # AuthContext, ThemeContext
    ├── services/                # 24 módulos Axios/tipagem + paginação
    ├── pages/                   # 30 páginas (Operação, Cadastros + pages/finance/*)
    ├── components/
    │   ├── layout/              # AppLayout, Sidebar, FinanceLayout, FinanceSidebar, PageLayout, Dialog, ProfileDialog, AddressForm
    │   ├── dialogs/             # PaymentDialog, Client/Vehicle/ProductFormDialog
    │   ├── finance/             # ReportHeader
    │   ├── fiscal/              # FiscalDocumentsCard
    │   ├── settings/            # PaymentMachinesSettings, PixAccountsSettings, FiscalSettings, DesktopAppSettings
    │   └── ui/                  # SearchableSelect, Pagination, ThemeToggle, Form, shadcn/*
    └── lib/                     # format.ts, masks.ts, errors.ts, utils.ts
```

---

## Fluxo de Autenticação (JWT)

```text
┌──────────┐                              ┌──────────┐
│ Frontend │                              │ Backend  │
└────┬─────┘                              └────┬─────┘
     │  1. POST /api/auth/login/               │
     │     { email, password }                 │
     │────────────────────────────────────────>│
     │                                         │
     │  2. Valida credenciais                  │
     │     - access (5 min, no body)           │
     │     - refresh (7 dias, cookie HttpOnly) │
     │<────────────────────────────────────────│
     │     { access: "eyJ..." }                │
     │     Set-Cookie: refresh_token=...       │
     │                                         │
     │  3. Requisição autenticada              │
     │     Authorization: Bearer <access>      │
     │────────────────────────────────────────>│
     │                                         │
     │  4. Se 401 (token expirado):            │
     │     POST /api/auth/refresh/             │
     │     (cookie refresh_token automático)   │
     │────────────────────────────────────────>│
     │                                         │
     │  5. Rotação: novo access + novo refresh │
     │     (refresh anterior vai p/ blacklist) │
     │<────────────────────────────────────────│
     │                                         │
     │  6. Retry automático da requisição      │
     │────────────────────────────────────────>│
     │                                         │
     │  7. POST /api/auth/logout/              │
     │     (blacklist do refresh + limpa cookie│
     │────────────────────────────────────────>│
     │     205 Reset Content                   │
     │<────────────────────────────────────────│
```

---

## Padrões Adotados

### Backend

| Padrão | Implementação |
|--------|---------------|
| Modelo abstrato | `BaseModel` com `UUID` PK, `created_at`, `updated_at`, `is_active` |
| Multi-tenancy | Todos os modelos de negócio isolados por `workshop` (`core/tenancy.py`) |
| Auth stateless | JWT com access em memória (5 min) e refresh em cookie `HttpOnly` (7 dias) |
| Permissões | 13 classes customizadas em `users/permissions.py` por recurso e papel |
| Paginação | `DefaultPagination` padrão de 20 registros (`page_size` até 200) |
| Soft delete | `perform_destroy` define `is_active=False` (constraints únicas filtram `is_active=True`) |
| Snapshot financeiro | `Payment` grava snapshot de `fee_percentage`, `fee_fixed`, `fee_amount` e `net_amount` na criação |

### Frontend

| Padrão | Implementação |
|--------|---------------|
| Roteamento dual | `BrowserRouter` na web; `HashRouter` automático sob `file:` no Electron |
| Performance | Code-splitting com `React.lazy` + `Suspense` em todas as rotas; autocompletes limitados a 30 itens |
| Token storage | Apenas em memória (`token.service.ts`), restaurado via cookie HttpOnly no boot |
| Refresh dedup | Singleton `refreshPromise` em `api.ts` evita corrida de múltiplos 401 simultâneos |
| Responsividade | `h-dvh`, `safe-area-inset-*`, sidebar com scroll interno, `Dialog` e `SearchableSelect` portalizados em `document.body`, tabelas com `overflow-x-auto` |
| Tema | Dark/light via classe `.dark` no `<html>` + View Transitions API + script anti-flash no `index.html` |

---

## Segurança

| Aspecto | Implementação |
|---------|---------------|
| `SECRET_KEY` e `DEBUG` | Carregados via ambiente/`.env`; com `DEBUG=False`, `SECRET_KEY` ausente levanta `ImproperlyConfigured` |
| Cookies e HTTPS | `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SECURE_HSTS_SECONDS` (1 ano) e `SECURE_PROXY_SSL_HEADER` quando `DEBUG=False` |
| Blacklist de tokens | Rotação de refresh, alteração de senha **e desativação de usuário** invalidam tokens ativos |
| Rate limiting | `ScopedRateThrottle` configurável (`auth`: `20/min`, `register`: `5/hour`, `lookup`: `60/min`) |
| OpenAPI | `/api/schema/` e `/api/docs/` expostos **apenas** quando `DEBUG=True` |
| Headers HTTP (Nginx) | `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy` e `Content-Security-Policy` |
| Containers | API roda com usuário não-root (`appuser`); Frontend usa `nginxinc/nginx-unprivileged:alpine` |
