# Autogestor — Visão Geral

Sistema completo de gestão multi-tenant para oficinas mecânicas, desenvolvido como projeto de faculdade.
Disponível como aplicação **Web responsiva** (desktop e mobile) e **Aplicativo Desktop nativo** para Windows e Linux (Electron).

---

## Propósito

O Autogestor centraliza o dia a dia operacional e financeiro de oficinas mecânicas: cadastro de clientes (PF/PJ com busca de CEP), histórico veicular por placa, catálogo de produtos e serviços, controle de movimentações de estoque, agendamentos, ordens de serviço com anexos e impressão, orçamento rápido em PDF, pagamentos com múltiplas formas/maquininhas/PIX, fechamento de caixa diário e relatórios gerenciais.

---

## Stack Tecnológica

| Camada | Tecnologia | Versão |
|--------|------------|--------|
| Backend | Python 3.12 + Django + DRF | Django 6.0.8 / DRF 3.17.1 |
| OpenAPI | drf-spectacular | 0.30.0 |
| Banco | PostgreSQL 16 (produção) / SQLite (dev) | PostgreSQL 16 |
| Auth | JWT (SimpleJWT + Token Blacklist) | 5.5.1 |
| Frontend | React + TypeScript + React Router | React 19.2.8 / Router 7.18.4 |
| Build | Vite | 8.2.0 |
| Desktop | Electron + electron-vite + electron-builder | Electron 45.5.0 / Builder 26.18.0 |
| CSS | Tailwind CSS v4 | 4.3.3 |
| UI | shadcn/ui (`base-nova` / `@base-ui/react`) | 4.16.2 |
| Formulários | React Hook Form + Zod | RHF 7.90.0 / Zod 4.6.7 |
| Testes E2E | Playwright | 1.64.1 |
| Lint | Oxlint | 1.75.0 |
| Infra | Docker Compose + Nginx + Gunicorn + WhiteNoise | — |

---

## Módulos do Sistema

```text
┌────────────────────────────────────────────────────────────────────────┐
│                              AUTOGESTOR                                │
├──────────────────┬──────────────────┬──────────────────┬───────────────┤
│  Cadastros       │  Operação        │  Financeiro      │  Administração│
│  - Clientes PF/PJ│  - Ordens de     │  - Pagamentos    │  - Oficina &  │
│  - Veículos      │    Serviço (OS)  │    (lote/parcial)│    Logotipo   │
│  - Funcionários  │  - Anexos/Print  │  - Maquininhas & │  - Usuários & │
│  - Produtos      │  - Orçamento PDF │    Taxas (1-24x) │    Cargos     │
│  - Serviços      │  - Agenda        │  - Contas PIX    │  - App Desktop│
│                  │  - Estoque       │  - Caixa Diário  │    Downloads  │
│                  │                  │  - Relatórios CSV│               │
├──────────────────┴──────────────────┴──────────────────┴───────────────┤
│            Autenticação JWT + Multi-Tenancy por Oficina                │
│         Roles: Administrador, Gerente, Atendente e Mecânico            │
└────────────────────────────────────────────────────────────────────────┘
```

---

## Diagrama de Alto Nível

```text
   ┌───────────────────────────┐      ┌──────────────────────────────┐
   │  Navegador (Desktop/Mob)  │      │   App Desktop (Electron)     │
   │  Web SPA (BrowserRouter)  │      │   .exe / .AppImage / .rpm/.deb│
   └────────────┬──────────────┘      └──────────────┬───────────────┘
                │ HTTP/HTTPS                         │ HTTP/HTTPS (HashRouter)
                ▼                                    │
   ┌───────────────────────────────┐                 │
   │   Frontend Nginx (:3000/:80)  │                 │
   │   - SPA React + CSP headers   │                 │
   │   - /downloads/* (instaladores│                 │
   └────────────┬──────────────────┘                 │
                │ Axios (JSON + HttpOnly Cookie)     │
                └──────────────────┬─────────────────┘
                                   ▼
                ┌──────────────────────────────────────┐
                │   Backend Django / DRF (:8000)       │
                │   Gunicorn + WhiteNoise              │
                │                                      │
                │   - /api/auth/*      - /api/users/*  │
                │   - /api/workshop/*  - /api/dashboard│
                │   - /api/clients/*   - /api/vehicles │
                │   - /api/employees/* - /api/products │
                │   - /api/services/*  - /api/stock-*  │
                │   - /api/service-orders/*            │
                │   - /api/appointments/*              │
                │   - /api/payment-machines/*          │
                │   - /api/pix-accounts/*              │
                │   - /api/cash-register/              │
                │   - /api/reports/    - /api/utils/*  │
                └──────────────────┬───────────────────┘
                                   │ SQL (psycopg 3)
                                   ▼
                ┌──────────────────────────────────────┐
                │      PostgreSQL 16 (ou SQLite)       │
                └──────────────────────────────────────┘
```

---

## Estrutura do Monorepo

```text
autogestor/
├── api/                  # Backend Django + DRF (10 apps multi-tenant)
├── front/                # Frontend React/Vite + Electron + E2E Playwright
├── docs/                 # Esta documentação (MkDocs Material)
├── docker-compose.yaml   # Orquestração dos serviços (postgres, api, front)
├── Makefile              # Comandos de conveniência
├── mkdocs.yml            # Configuração do site de documentação
├── .env.example          # Modelo de variáveis de ambiente
├── CLAUDE.md             # Contexto técnico do repositório
└── README.md             # Guia inicial rápido
```

---

## Funcionalidades Implementadas

| Módulo | Status | Descrição |
|--------|--------|-----------|
| Autenticação & Segurança | ✅ Completo | Login, cadastro de oficina, refresh token (cookie HttpOnly), logout com blacklist, recuperação de senha por e-mail, throttling e invalidação ao desativar usuário |
| Multi-tenancy & Oficina | ✅ Completo | Isolamento automático por `workshop`, configurações da oficina e upload/remoção de logotipo |
| Usuários & Permissões | ✅ Completo | CRUD com papéis (`ADMIN`, `MANAGER`, `ATTENDANT`, `MECHANIC`) e permissões granulares por módulo |
| Clientes | ✅ Completo | Cadastro PF/PJ com validação de CPF/CNPJ, telefone, endereço com busca automática de CEP e paginação |
| Veículos | ✅ Completo | Cadastro vinculado ao cliente, validação de placa (antiga e Mercosul), busca rápida por placa e histórico de OS |
| Funcionários | ✅ Completo | Cadastro completo de mecânicos e colaboradores com CPF/RG e endereço |
| Produtos & Estoque | ✅ Completo | Controle de preço de custo/margem/venda, estoque mínimo, movimentações manuais (`IN`/`OUT`/`ADJUST`) e baixa automática via OS |
| Catálogo de Serviços | ✅ Completo | Serviços com preço, margem e responsável padrão |
| Ordens de Serviço (OS) | ✅ Completo | Numeração sequencial por oficina, serviços (catálogo ou livre) com mecânico, peças com vendedor, desconto, máquina de estados, anexos (imagem/PDF), histórico de eventos e impressão |
| Orçamento Rápido | ✅ Completo | Montagem de orçamento sem persistência para impressão ou salvamento em PDF |
| Agenda | ✅ Completo | Agendamentos com cliente, veículo, mecânico, duração estimada, filtros por data e transições de status |
| Pagamentos, Maquininhas & PIX | ✅ Completo | Cadastro de maquininhas (taxas de débito, crédito 1x–24x e PIX QR Code), contas PIX, pagamento múltiplo/parcial na OS com snapshot de taxas e estorno |
| Caixa Diário & Relatórios | ✅ Completo | Fechamento diário (bruto, taxas e líquido por forma, maquininha e conta PIX) e relatórios por período com exportação CSV |
| Responsividade Mobile & Desktop | ✅ Completo | Layout adaptável para mobile e janelas compactas (`h-dvh`, sidebar com scroll interno, modais/autocompletes portalizados, tabelas com scroll horizontal) |
| Aplicativo Desktop (Electron) | ✅ Completo | Empacotamento Windows (`.exe` NSIS) e Linux (`.AppImage`, `.rpm`, `.deb`) com página de download em Configurações |

---

## Como Acessar

- **Frontend Web:** `http://localhost:3000` (Docker) ou `http://localhost:5173` (dev local com `pnpm dev:web`)
- **Aplicativo Desktop (dev):** `pnpm dev` na pasta `front/`
- **Backend API:** `http://localhost:8000/api/`
- **Swagger UI (apenas `DEBUG=True`):** `http://localhost:8000/api/docs/`
- **Admin Django:** `http://localhost:8000/admin/`
