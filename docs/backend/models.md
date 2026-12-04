# Backend — Modelos

Referência de todos os modelos de domínio do sistema.

**Multi-tenant:** todo modelo de negócio (`Client`, `Employee`, `Vehicle`, `Product`, `StockMovement`, `Service`, `ServiceOrder`, `Sale`, `Budget`, `Appointment`, `PaymentMachine`, `PixAccount`, `Payment`, `FinancialEntry`, `WorkshopFiscalConfig`, `FiscalDocument`) possui `workshop → core.Workshop`. O isolamento automático por oficina é aplicado em `api/core/tenancy.py`.

---

## Núcleo e Cadastros (`core`, `users`, `clients`, `employees`, `vehicles`, `products`, `services`)

```text
┌──────────────────────────┐
│      core_workshop       │
├──────────────────────────┤
│ id           UUID (PK)   │
│ name         Char(155)   │
│ cnpj         Char(18)    │ (unique)
│ phone        Phone       │
│ email        Email       │
│ logo         ImageField? │ (media/workshops/logos/)
│ address 1:1 → Address    │
│ is_active    Bool        │
│ created_at   DateTime    │
│ updated_at   DateTime    │
└────────────┬─────────────┘
             │ 1:N
     ┌───────┼───────────────┬─────────────────┬───────────────┬──────────────┐
     ▼       ▼               ▼                 ▼               ▼              ▼
┌────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐ ┌──────────────┐ ┌───────────┐
│  User  │ │  Client  │ │ Employee │ │   Vehicle    │ │   Product    │ │  Service  │
├────────┤ ├──────────┤ ├──────────┤ ├──────────────┤ ├──────────────┤ ├───────────┤
│ email  │ │ person_  │ │ name     │ │ owner FK ───>│ │ name         │ │ name      │
│ full_  │ │  type    │ │ phone    │ │  Client      │ │ barcode      │ │ descr.    │
│  name  │ │ name     │ │ email    │ │ license_plate│ │ reference    │ │ employee? │
│ role   │ │ phone    │ │ document │ │ year (int)   │ │ cost_price   │ │ cost_price│
│        │ │ email    │ │  _cpf/rg │ │ brand, model │ │ margin_%     │ │ margin_%  │
│        │ │ document │ │ address  │ │ mileage      │ │ sale_price   │ │ sale_price│
│        │ │ respons. │ │  1:1 →   │ │ color,chassis│ │ stock_qty ≥ 0│ └───────────┘
│        │ │ address  │ │  Address │ └──────────────┘ │ min_stock    │
│        │ │  1:1 →   │ └──────────┘                  │ location     │
│        │ │  Address │                               └──────┬───────┘
└────────┘ └──────────┘                                      │ 1:N
                                                             ▼
                                                  ┌─────────────────────┐
                                                  │   StockMovement     │
                                                  ├─────────────────────┤
                                                  │ movement_type:      │
                                                  │  IN | OUT | ADJUST  │
                                                  │ quantity,stock_after│
                                                  │ reason, created_by  │
                                                  └─────────────────────┘
```

- **`core.BaseModel`** (abstrato): `id` (`UUIDField`), `created_at`, `updated_at`, `is_active`.
- **`core.Address`** (compartilhado via `OneToOne` com `SET_NULL`): `cep`, `street`, `number`, `neighborhood`, `city`, `state`, `ibge_code` (código IBGE de 7 dígitos para emissão fiscal), `complement`.
- **`users.User`**: papéis `ADMIN`, `MANAGER`, `ATTENDANT`, `MECHANIC`.
- **`products.Product` e `StockMovement`**: produtos incluem campos tributários (`ncm`, `cest`, `cfop`, `csosn`, `origin`, `unit`); movimentações de entrada (`IN`) aceitam `invoice_number` e `invoice_access_key` (44 dígitos), além do vínculo opcional `sale`.
- **`services.Service`**: inclui categoria, comissão personalizada, terceirização (`is_outsourced`, `outsourced_cost`) e campos fiscais (`lc116_code`, `iss_rate`).

---

## Ordens de Serviço (`service_order`)

```text
┌──────────────────────────────────┐
│          ServiceOrder            │
├──────────────────────────────────┤
│ id            UUID (PK)          │
│ workshop  FK → Workshop          │
│ number        Int (seq/oficina)  │
│ client    FK → Client (PROTECT)  │
│ vehicle   FK → Vehicle (PROTECT) │
│ mechanic  FK → Employee?         │
│ created_by FK → User?            │
│ status        Char(20)           │── OPEN | IN_PROGRESS | WAITING_PARTS
│ description   Text               │   | WAITING_CLIENT | DONE | CANCELLED
│ observations  Text               │
│ odometer      Int?               │
│ discount      Decimal(10,2)      │
│ total_price   Decimal(10,2)      │
│ opened_at     DateTime           │
│ closed_at     DateTime?          │
└───────────┬──────────────────────┘
            │ 1:N
   ┌────────┼────────────────┬──────────────────────┐
   ▼        ▼                ▼                      ▼
┌────────────────┐ ┌──────────────────┐ ┌───────────────────┐ ┌──────────────────────┐
│ServiceOrder    │ │ServiceOrder      │ │ServiceOrderEvent  │ │ServiceOrderAttachment│
│Service         │ │Product           │ ├───────────────────┤ ├──────────────────────┤
├────────────────┤ ├──────────────────┤ │ description       │ │ file (JPG/PNG/WEBP/  │
│ service FK?    │ │ product FK       │ │ created_by FK?    │ │  PDF, máx. 10 MB)    │
│ service_name?  │ │ seller FK(User)? │ │ created_at        │ │ description          │
│ mechanic FK?   │ │ quantity ≥ 1     │ └───────────────────┘ │ uploaded_by FK?      │
│ price,discount │ │ price, discount  │                       └──────────────────────┘
└────────────────┘ └──────────────────┘
```

- `total_price` é sempre recalculado no backend a partir do subtotal dos itens menos `discount` da OS (read-only na API).
- `number` é sequencial por oficina, atribuído no `save()`.
- Transições de status são validadas por `ServiceOrder.STATUS_TRANSITIONS`; `DONE` e `CANCELLED` gravam `closed_at` e são terminais.
- Exclusão de `Client`/`Vehicle` vinculados a OS é bloqueada (`PROTECT`); cadastros usam soft delete (`is_active=False`).

---

## Agenda (`scheduling`)

**`scheduling.Appointment`**:
- `workshop`, `client`, `vehicle`, `mechanic` (opcional), `scheduled_at`, `expected_duration_minutes`, `description`.
- `status`: `SCHEDULED` → `COMPLETED` | `NO_SHOW` | `CANCELLED`.

---

## Pagamentos, Maquininhas e Contas PIX (`payments`)

```text
┌───────────────────────────┐        ┌──────────────────────────┐
│      PaymentMachine       │        │        PixAccount        │
├───────────────────────────┤        ├──────────────────────────┤
│ workshop FK → Workshop    │        │ workshop FK → Workshop   │
│ name (único/oficina)      │        │ name (único/oficina)     │
│ acquirer (operadora)      │        │ bank_name                │
│ is_default (única padrão) │        │ key_type: CNPJ|CPF|EMAIL │
└─────────────┬─────────────┘        │   |PHONE|RANDOM          │
              │ 1:N                  │ pix_key, holder_name     │
              ▼                      │ is_default (única padrão)│
┌───────────────────────────┐        └─────────────┬────────────┘
│     PaymentMachineFee     │                      │
├───────────────────────────┤                      │
│ method: DEBIT|CREDIT|PIX  │                      │
│ installments: 1..24       │                      │
│ fee_percentage (0..100%)  │                      │
│ fee_fixed (R$ ≥ 0)        │                      │
└───────────────────────────┘                      │
                                                   ▼
            ┌──────────────────────────────────────────────┐
            │                   Payment                    │
            ├──────────────────────────────────────────────┤
            │ workshop FK, service_order FK (PROTECT)      │
            │ method: CASH|PIX|CREDIT|DEBIT|TRANSFER       │
            │ machine FK?, pix_account FK?, installments   │
            │ amount (bruto, abatido do saldo da OS)       │
            │ fee_percentage, fee_fixed (snapshot criação) │
            │ fee_amount, net_amount (valor líquido caixa) │
            │ notes (NSU/comprovante), paid_at, created_by │
            └──────────────────────────────────────────────┘
```

- Uma mesma OS (ou Venda) aceita **múltiplos pagamentos** (ex.: parte em PIX + parte em Cartão de Crédito 3x).
- Na criação (`Payment.save()`), `apply_machine_fee()` consulta `PaymentMachineFee` e salva um **snapshot** das taxas (`fee_percentage`, `fee_fixed`, `fee_amount`, `net_amount`), garantindo que futuras alterações na tabela de taxas não modifiquem o histórico de caixa.
- Constraints garantem: `amount > 0`, `1 <= installments <= 24`, somente `CREDIT` permite `installments > 1`, e `fee_amount <= amount`.

---

## Vendas Diretas e Orçamentos (`sales`, `budgets`)

- **`sales.Sale`** + **`sales.SaleProduct`**: venda direta de balcão com numeração sequencial por oficina, cliente opcional, vendedor, desconto, `total_price` recalculado, status (`OPEN`, `DONE`, `CANCELLED`), baixa automática de estoque e pagamentos integrados (`Payment.sale`).
- **`budgets.Budget`**: orçamento persistido por oficina com numeração sequencial, cliente/veículo (cadastrados ou texto livre), itens em JSON, desconto, `total_price`, status (`PENDING`, `APPROVED`, `REJECTED`) e motivo de recusa obrigatório ao rejeitar.

---

## Financeiro (`finance`)

```text
┌────────────────────────────────────┐        ┌────────────────────────────────────┐
│          FinancialEntry            │  1:N   │       FinancialEntryPayment        │
├────────────────────────────────────┤───────>├────────────────────────────────────┤
│ workshop FK → Workshop             │        │ entry FK → FinancialEntry (CASCADE)│
│ entry_type: PAYABLE | RECEIVABLE   │        │ reference_month (DateField, dia 1) │
│ category: PARTS | COMMISSION |     │        │ amount (snapshot pago no mês)      │
│   PAYROLL | OUTSOURCED_SERVICE |   │        │ paid_at (DateTime)                 │
│   FIXED_EXPENSE | TAXES |          │        │ payment_method?, pix_account FK?   │
│   SALES_RECEIVABLE | OTHER         │        │ paid_by FK?, notes?                │
│ status: PENDING | PAID | CANCELLED │        └────────────────────────────────────┘
│ description, counterparty, amount  │         UniqueConstraint(entry, reference_month)
│ is_recurring (Fixa mensal)         │
│ due_date?, paid_at?                │
│ payment_method?, pix_account FK?   │
└────────────────────────────────────┘
```

- **Lançamentos avulsos (`is_recurring=False`)**: exigem `due_date` e controlam `status`/`paid_at` diretamente no `FinancialEntry`.
- **Despesas/receitas fixas mensais (`is_recurring=True`)**: não exigem vencimento único; as baixas são registradas por competência mensal em `FinancialEntryPayment` (`reference_month` normalizado para o 1º dia do mês).
  - Uma despesa fixa paga em um mês (`ex.: 2026-12`) volta automaticamente a aparecer como **Pendente** no mês seguinte (`2027-01`), preservando o histórico e o valor efetivamente pago em cada mês para Regime de Caixa e DRE.

---

## Módulo Fiscal (`fiscal`)

- **`fiscal.WorkshopFiscalConfig`** (`OneToOne` com `Workshop`): ambiente (`HOMOLOGATION`/`PRODUCTION`), provedor padrão e overrides opcionais por tipo (`MOCK`, `NUVEM_FISCAL`, `FOCUS_NFE`), dados do emitente (razão social, IE, IM, CNAE, regime tributário), séries/numeração (NF-e, NFC-e, RPS NFS-e), credenciais CSC e metadados do certificado digital A1.
- **`fiscal.FiscalDocument`**: documentos fiscais (`NFE`, `NFCE`, `NFSE`) vinculados a `ServiceOrder` ou `Sale`, com status (`DRAFT`, `PROCESSING`, `AUTHORIZED`, `REJECTED`, `CANCELLED`), número, série, chave de acesso (44 dígitos), protocolo, código de verificação, XML/URLs de PDF e XML, justificativa de cancelamento e snapshots de payload/resposta.
- **`fiscal.FiscalWebhookEvent`**: log idempotente por `event_id` único dos eventos recebidos via `POST /api/webhooks/fiscal/`.

---

## Unicidade por Oficina

Todas as constraints de unicidade são escopadas por `workshop` e filtradas para `is_active=True` (soft delete não bloqueia recriação):

- `Client.document`
- `Employee.document_cpf` e `Employee.document_rg`
- `Vehicle.license_plate`
- `Product.barcode` e `Product.reference_code`
- `Service.name`
- `ServiceOrder.number`, `Sale.number` e `Budget.number`
- `PaymentMachine.name` e `PaymentMachineFee(machine, method, installments)`
- `PixAccount.name`
- `FinancialEntryPayment(entry, reference_month)`
