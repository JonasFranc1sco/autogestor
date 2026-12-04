# Backend — Referência da API

---

## Base URL

| Ambiente | URL |
|----------|-----|
| Desenvolvimento | `http://localhost:8000` |
| Produção | URL configurada no domínio/VPS |

---

## Autenticação

JWT via SimpleJWT. Access token (5 min) no header `Authorization` e refresh token (7 dias) em cookie `HttpOnly`.

```http
Content-Type: application/json
Authorization: Bearer <access_token>
```

---

## Autenticação, Perfil e Usuários

### Auth
```text
POST /api/auth/login/                  — Login ({ email, password } → { access } + cookie refresh_token)
POST /api/auth/register/               — Criar oficina + usuário ADMIN ({ workshop, full_name, email, password })
POST /api/auth/refresh/                — Renovar access token via cookie refresh_token (rotação automática)
POST /api/auth/logout/                 — Blacklist do refresh token e remoção do cookie (205 Reset Content)
POST /api/auth/password-reset/         — Solicitar link de redefinição por e-mail (sempre 200)
POST /api/auth/password-reset/confirm/ — Redefinir senha com uid + token (válido por 24h)
```

### Profile e Users
```text
GET    /api/profile/                  — Dados do usuário autenticado + oficina
PATCH  /api/profile/                  — Atualizar nome
POST   /api/profile/change-password/  — Alterar senha (invalida tokens anteriores)

GET    /api/users/                    — Listar usuários (IsManagerOrAdmin)
POST   /api/users/                    — Criar usuário (IsAdmin)
GET    /api/users/{id}/               — Detalhes (IsOwnerOrAdmin)
PUT    /api/users/{id}/               — Atualizar (IsOwnerOrAdmin)
DELETE /api/users/{id}/               — Soft delete + blacklist dos tokens do usuário (IsAdmin)
```

---

## Oficina, Dashboard e Utilitários

```text
GET    /api/workshop/       — Dados da oficina do usuário autenticado
PATCH  /api/workshop/       — Atualizar dados da oficina (IsManagerOrAdmin)
POST   /api/workshop/logo/  — Enviar/substituir logotipo (JPG/PNG/SVG, máx. 5 MB, IsManagerOrAdmin)
DELETE /api/workshop/logo/  — Remover logotipo (IsManagerOrAdmin)

GET    /api/dashboard/      — Contadores (OS abertas/andamento/mês, clientes, veículos), faturamento, OS recentes e estoque baixo
GET    /api/utils/cep/?cep=01310100 — Consulta de CEP (BrasilAPI/ViaCEP, throttle: lookup)
```

---

## Cadastros e Estoque

Todos seguem CRUD padrão REST (`GET /`, `POST /`, `GET /{id}/`, `PUT/PATCH /{id}/`, `DELETE /{id}/` com soft delete):

- **`/api/clients/`** — Clientes PF/PJ + endereço (`search` por nome, documento, telefone, e-mail).
- **`/api/vehicles/`** — Veículos (`search` por placa, marca, modelo, proprietário; filtro `?owner=<id>`).
  - `GET /api/vehicles/{id}/service-orders/` — Histórico de ordens de serviço do veículo.
- **`/api/employees/`** — Funcionários / mecânicos (Admin/Gerente para escrita).
- **`/api/products/`** — Produtos (`cost_price` e `margin_percentage` ocultos fora de Admin/Gerente).
- **`/api/services/`** — Catálogo de serviços (Admin/Gerente para escrita).
- **`/api/stock-movements/`** — `GET` (filtros `product`, `movement_type`) e `POST` (entrada `IN`, saída `OUT` ou ajuste `ADJUST` — Admin/Gerente).

---

## Ordens de Serviço

```text
GET    /api/service-orders/                        — Listar (filtros: status, vehicle_brand, vehicle_model, mechanic, search)
POST   /api/service-orders/                        — Criar OS com serviços e peças
GET    /api/service-orders/{id}/                   — Detalhe completo (itens, pagamentos, saldo, eventos, hodômetro)
PATCH  /api/service-orders/{id}/                   — Editar itens, observações, hodômetro e desconto
DELETE /api/service-orders/{id}/                   — Remover (Admin/Gerente)

POST   /api/service-orders/{id}/change-status/     — Transição de status ({ "status": "IN_PROGRESS" })
POST   /api/service-orders/{id}/discount/          — Aplicar/atualizar desconto na OS ({ "discount": "50.00" })

GET    /api/service-orders/{id}/payments/          — Listar pagamentos da OS
POST   /api/service-orders/{id}/payments/          — Registrar pagamento único ou em lote (com desconto opcional)
DELETE /api/service-orders/{id}/payments/{pid}/    — Estornar pagamento (Admin/Gerente)

GET    /api/service-orders/{id}/attachments/                  — Listar anexos
POST   /api/service-orders/{id}/attachments/                  — Upload multipart (JPG/PNG/WEBP/PDF, máx. 10 MB)
GET    /api/service-orders/{id}/attachments/{aid}/download/   — Download autenticado do anexo
DELETE /api/service-orders/{id}/attachments/{aid}/            — Remover anexo
```

**Transições válidas de status:**
- `OPEN → IN_PROGRESS | WAITING_PARTS | WAITING_CLIENT | CANCELLED`
- `IN_PROGRESS → WAITING_PARTS | WAITING_CLIENT | DONE | CANCELLED`
- `WAITING_PARTS / WAITING_CLIENT → IN_PROGRESS | CANCELLED`
- `DONE` e `CANCELLED` são terminais.

**Exemplo de pagamento em lote na OS (`POST /api/service-orders/{id}/payments/`):**
```json
{
  "discount": "20.00",
  "payments": [
    {
      "method": "PIX",
      "amount": "150.00",
      "pix_account_id": "<uuid-conta-pix>"
    },
    {
      "method": "CREDIT",
      "amount": "230.00",
      "machine_id": "<uuid-maquininha>",
      "installments": 3,
      "notes": "NSU 123456"
    }
  ]
}
```
*(Também aceita payload de pagamento único diretamente na raiz com `method`, `amount`, `machine_id`, `pix_account_id`, `installments`, `discount` e `notes`.)*

---

## Pagamentos, Caixa, Agenda e Relatórios

### Configurações de Pagamento (`payments`)
```text
GET/POST/PATCH/DELETE /api/payment-machines/  — Maquininhas e matriz de taxas (débito, crédito 1x–24x, PIX QR Code)
GET/POST/PATCH/DELETE /api/pix-accounts/      — Contas/chaves PIX da oficina
```
*(Leitura para usuários autenticados; escrita restrita a `CanManagePaymentSettings` — Admin/Gerente.)*

### Caixa Diário
```text
GET /api/cash-register/?date=YYYY-MM-DD
```
Retorna `total` (bruto), `total_fees` (taxas de maquininha), `net_total` (líquido), `payments_count`, detalhamento por forma (`methods`), por maquininha (`by_machine`) e por conta PIX (`by_pix_account`).

### Agenda
```text
GET    /api/appointments/                    — Listar (filtros: date_from, date_to, status, client, mechanic, search)
POST   /api/appointments/                    — Criar agendamento
PATCH  /api/appointments/{id}/               — Atualizar
DELETE /api/appointments/{id}/               — Remover (Admin/Gerente)
POST   /api/appointments/{id}/change-status/ — COMPLETED | NO_SHOW | CANCELLED
```

### Relatórios Gerenciais
```text
GET /api/reports/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD
```
Retorna resumo do período (ordens, faturamento, bruto/taxas/líquido recebidos), top serviços, top peças, produtividade por mecânico e recebimentos por forma de pagamento (`IsManagerOrAdmin`).

---

## Vendas Diretas e Orçamentos

### Vendas Diretas (`sales`)
```text
GET/POST/PATCH/DELETE /api/sales/                  — CRUD de vendas de balcão (filtros: status, date_from, date_to, search)
POST /api/sales/{id}/change-status/                — Transição de status (OPEN → DONE | CANCELLED)
POST /api/sales/{id}/discount/                     — Aplicar/atualizar desconto na venda
GET/POST /api/sales/{id}/payments/                 — Listar ou registrar pagamentos (único ou em lote)
DELETE /api/sales/{id}/payments/{pid}/             — Estornar pagamento (Admin/Gerente)
```

### Orçamentos (`budgets`)
```text
GET/POST/PATCH/DELETE /api/budgets/                — CRUD de orçamentos (Admin, Gerente, Atendente)
POST /api/budgets/{id}/approve/                    — Aprovar orçamento
POST /api/budgets/{id}/reject/                     — Recusar orçamento ({ "rejection_reason": "..." })
```

---

## Módulo Financeiro (`finance`)

Todos os endpoints exigem `IsManagerOrAdmin` e aceitam `tz` (ex.: `America/Cuiaba`) para respeitar o fuso horário local do usuário.

### Contas a Pagar e Receber
```text
GET    /api/finance/entries/                — Listar (filtros: date_from, date_to, reference_month=YYYY-MM, entry_type, category, status, is_recurring, overdue_only, search)
POST   /api/finance/entries/                — Criar lançamento (avulso com due_date ou fixo mensal com is_recurring=true)
PATCH  /api/finance/entries/{id}/           — Atualizar lançamento (aceita reference_month para despesas fixas)
DELETE /api/finance/entries/{id}/           — Excluir lançamento
GET    /api/finance/entries/summary/        — Totais do período/mês (pending_payables, pending_receivables, overdue_payables, fixed_payables, fixed_payables_paid, fixed_payables_pending, reference_month)
POST   /api/finance/entries/{id}/mark-paid/ — Dar baixa ({ "reference_month": "YYYY-MM", "payment_method": "PIX" })
POST   /api/finance/entries/{id}/reopen/    — Estornar baixa ({ "reference_month": "YYYY-MM" }) sem afetar outros meses em despesas fixas
POST   /api/finance/entries/{id}/cancel/    — Cancelar lançamento
```

### Relatórios Financeiros e Gerenciais
```text
GET /api/finance/reports/dre/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&tz=...
GET /api/finance/reports/cash-summary/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&tz=...
GET /api/finance/reports/cash-flow/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&tz=...
GET /api/finance/reports/service-orders/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&tz=...
GET /api/finance/reports/budgets/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&tz=...
GET /api/finance/reports/clients-vehicles/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&tz=...
GET /api/finance/reports/services/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&tz=...
GET /api/finance/reports/products/?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&tz=...
```

---

## Módulo Fiscal (`fiscal`)

```text
GET/PUT/PATCH /api/fiscal/config/                  — Configuração fiscal da oficina (Admin/Gerente)
POST          /api/fiscal/config/certificate/      — Upload do Certificado Digital A1 (.pfx/.p12 + senha)
POST          /api/fiscal/config/mock-certificate/ — Gerar certificado simulado (apenas provedor MOCK)

GET  /api/fiscal/documents/                        — Listar notas (filtros: document_type, status, environment, provider, service_order, sale, date_from, date_to, search)
GET  /api/fiscal/documents/summary/                — Totais autorizados e contagem por tipo/status
POST /api/fiscal/documents/emit/                   — Emitir NF-e, NFC-e ou NFS-e ({ "document_type", "service_order_id" | "sale_id" })
POST /api/fiscal/documents/{id}/sync/              — Sincronizar status no provedor
POST /api/fiscal/documents/{id}/cancel/            — Cancelar nota autorizada ({ "reason": "..." })
GET  /api/fiscal/documents/{id}/pdf/               — Visualizar/baixar DANFE/DANFSE em PDF
GET  /api/fiscal/documents/{id}/xml/               — Baixar XML autorizado

POST /api/webhooks/fiscal/                         — Webhook idempotente (header X-Fiscal-Webhook-Token quando configurado)
```

---

## OpenAPI (Somente Desenvolvimento)

Quando `DEBUG=True`, a documentação interativa fica disponível em:

```text
GET /api/schema/  — Esquema OpenAPI 3
GET /api/docs/    — Swagger UI
```

Em produção (`DEBUG=False`), essas rotas não são registradas.

---

## Paginação e Busca

Todas as listagens usam `DefaultPagination` (padrão 20 itens por página, até `page_size=200`):

```json
{ "count": 120, "next": "...", "previous": null, "results": [ ... ] }
```

Parâmetros suportados: `page`, `page_size`, `search`, `ordering` e filtros específicos de cada recurso.
