# Backend — Visão Geral

API REST multi-tenant construída com Django 6.0.8 e Django REST Framework 3.17.1,
com autenticação JWT via SimpleJWT, filtros via `django-filter` e documentação OpenAPI via `drf-spectacular`.

---

## Stack

| Componente | Tecnologia | Versão |
|------------|------------|--------|
| Framework | Django | 6.0.8 |
| API | Django REST Framework | 3.17.1 |
| Auth | SimpleJWT (`token_blacklist`) | 5.5.1 |
| OpenAPI | drf-spectacular | 0.30.0 |
| Filtros | django-filter | 26.2 |
| Servidor WSGI | Gunicorn + WhiteNoise | 26.2.0 / 6.12.0 |
| DB (dev) | SQLite3 | — |
| DB (prod) | PostgreSQL (`psycopg 3`) | 16 / psycopg 3.2.10 |

---

## Apps

| App | Responsabilidade | Status |
|-----|------------------|--------|
| `core` | `BaseModel` (UUID), `Address`, `Workshop` (e logo), multi-tenancy, paginação, validadores, Dashboard, Caixa, Relatórios, CEP e `seed_demo` | ✅ Completo |
| `users` | Usuários, autenticação JWT, registro de oficina, perfil, recuperação de senha e 13 classes de permissão | ✅ Completo |
| `clients` | Clientes (PF/PJ), validação de CPF/CNPJ e endereço | ✅ Completo |
| `vehicles` | Veículos vinculados a clientes, validação de placa e histórico de OS | ✅ Completo |
| `employees` | Funcionários / mecânicos (CPF, RG, endereço) | ✅ Completo |
| `products` | Produtos (com campos tributários NCM, CFOP, CSOSN, CEST, origem), preços/margem, estoque e `StockMovement` (com NF de entrada) | ✅ Completo |
| `services` | Catálogo de serviços com preço/margem, comissão, terceirização e dados fiscais (LC 116 / ISS) | ✅ Completo |
| `service_order` | Ordens de serviço, serviços/peças da OS, desconto, transições de status, timeline e anexos | ✅ Completo |
| `sales` | Vendas diretas de balcão, itens de produto, baixa de estoque e pagamentos integrados | ✅ Completo |
| `budgets` | Orçamentos persistidos com aprovação, recusa (com motivo) e rastreio de conversão | ✅ Completo |
| `scheduling` | Agenda de atendimentos e transições de status | ✅ Completo |
| `payments` | Maquininhas de cartão, taxas por parcela (1x–24x), contas PIX e pagamentos da OS e de Vendas | ✅ Completo |
| `finance` | Contas a Pagar/Receber com pagamentos mensais por competência em despesas fixas (`FinancialEntryPayment`), DRE, Caixa detalhado, Regime de Caixa e relatórios gerenciais | ✅ Completo |
| `fiscal` | Configuração fiscal por oficina, certificado A1, emissão/cancelamento/XML/PDF de NF-e, NFC-e e NFS-e via provedores plugáveis (`MOCK`, `NUVEM_FISCAL`, `FOCUS_NFE`) e webhook idempotente | ✅ Completo |

---

## Estrutura de URLs

```text
/api/
├── auth/
│   ├── login/                     POST   — Login (throttle: auth)
│   ├── register/                  POST   — Criar nova oficina + owner (throttle: register)
│   ├── refresh/                   POST   — Renovar access token (cookie HttpOnly)
│   ├── logout/                    POST   — Blacklist do refresh + limpa cookie
│   ├── password-reset/            POST   — Solicitar e-mail de redefinição
│   └── password-reset/confirm/    POST   — Confirmar nova senha (uid + token)
├── profile/
│   ├── /                          GET, PATCH
│   └── change-password/           POST
├── users/                         CRUD   — Gestão de usuários da oficina
├── workshop/                      GET, PATCH
├── workshop/logo/                 POST, DELETE
├── dashboard/                     GET    — Indicadores e alertas de estoque baixo
├── clients/                       CRUD
├── vehicles/                      CRUD + /{id}/service-orders/
├── employees/                     CRUD
├── products/                      CRUD
├── stock-movements/               GET, POST
├── services/                      CRUD
├── service-orders/                CRUD + change-status, discount, payments, attachments
├── sales/                         CRUD + change-status, discount, payments
├── budgets/                       CRUD + approve, reject
├── appointments/                  CRUD + change-status
├── payment-machines/              CRUD   — Maquininhas + taxas por modalidade/parcela
├── pix-accounts/                  CRUD   — Contas PIX da oficina
├── cash-register/                 GET    — Fechamento diário (bruto, taxas, líquido)
├── finance/
│   ├── entries/                   CRUD + summary, mark-paid, reopen, cancel (competência mensal)
│   └── reports/                   GET    — dre, cash-summary, cash-flow, service-orders, budgets, clients-vehicles, services, products
├── fiscal/
│   ├── config/                    GET, PUT/PATCH + certificate, mock-certificate
│   └── documents/                 GET + summary, emit, sync, cancel, pdf, xml
├── webhooks/fiscal/               POST   — Webhook idempotente de provedores fiscais
├── reports/                       GET    — Relatórios gerenciais por período
├── utils/cep/                     GET    — Consulta de CEP (throttle: lookup)
├── schema/                        GET    — OpenAPI (somente DEBUG=True)
└── docs/                          GET    — Swagger UI (somente DEBUG=True)
```

---

## Comando de Demonstração

Para popular rapidamente uma oficina de demonstração com usuários, clientes, veículos, produtos, serviços e ordens de serviço:

```bash
python manage.py seed_demo
```

Consulte [Referência da API](api.md) para detalhes completos de payloads e permissões, e [Modelos](models.md) para o diagrama de entidades.
