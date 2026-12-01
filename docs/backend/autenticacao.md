# Backend — Autenticação e Permissões

Fluxo detalhado do sistema de autenticação JWT, rotação de tokens, throttling e matriz de permissões por papel.

---

## Fluxo Geral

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
     │                                         │
     │  3. Requisição autenticada              │
     │     Authorization: Bearer <access>      │
     │────────────────────────────────────────>│
     │                                         │
     │  4. Se 401 (access expirado):           │
     │     POST /api/auth/refresh/             │
     │     (cookie refresh_token automático)   │
     │────────────────────────────────────────>│
     │                                         │
     │  5. Rotação: novo access + novo refresh │
     │<────────────────────────────────────────│
     │                                         │
     │  6. Retry da requisição original        │
     │────────────────────────────────────────>│
     │                                         │
     │  7. POST /api/auth/logout/              │
     │────────────────────────────────────────>│
     │     205 Reset Content                   │
     │<────────────────────────────────────────│
```

---

## Tokens

| Propriedade | Access Token | Refresh Token |
|-------------|--------------|---------------|
| Vida útil | 5 minutos | 7 dias |
| Armazenamento no cliente | Em memória (`token.service.ts`) | Cookie `HttpOnly` |
| Envio | Header `Authorization: Bearer` | Automático (`withCredentials: true`) |
| Rotação | — | Sim (`ROTATE_REFRESH_TOKENS=True`) |
| Blacklist | — | Sim (`BLACKLIST_AFTER_ROTATION=True`) |

---

## Matriz de Permissões (`api/users/permissions.py`)

| Classe | Regra | Uso |
|--------|-------|-----|
| `IsAdmin` | `role == ADMIN` | Criar e desativar usuários |
| `IsManagerOrAdmin` | `role in [ADMIN, MANAGER]` | Listar usuários, dados/logo da oficina, relatórios |
| `IsOwnerOrAdmin` | `obj == user` ou `ADMIN` | Ver/editar próprio usuário |
| `CanManageClients` | escrita: `ADMIN`, `MANAGER`, `ATTENDANT` | Clientes |
| `CanManageVehicles` | escrita: `ADMIN`, `MANAGER`, `ATTENDANT` | Veículos |
| `CanManageProducts` | escrita: `ADMIN`, `MANAGER`, `ATTENDANT` | Produtos |
| `CanManageEmployees` | escrita: `ADMIN`, `MANAGER` | Funcionários |
| `CanManageServices` | escrita: `ADMIN`, `MANAGER` | Catálogo de serviços |
| `CanManageServiceOrders` | leitura: todos; edição: papéis autorizados (mecânico com escopo restrito); delete: `ADMIN`/`MANAGER` | Ordens de serviço e anexos |
| `CanViewCashRegister` | `ADMIN`, `MANAGER`, `ATTENDANT` | Caixa diário |
| `CanManageStock` | `ADMIN`, `MANAGER` | Movimentações de estoque |
| `CanManagePaymentSettings` | leitura: autenticados; escrita: `ADMIN`, `MANAGER` | Maquininhas e contas PIX |
| `CanManageAppointments` | criação/edição: não-mecânico; delete: `ADMIN`/`MANAGER` | Agenda |

### Regras adicionais de segurança
- **Escopo do `MECHANIC`:** não cria OS, não acessa clientes/caixa/relatórios/estoque/configurações; na OS pode editar observações, enviar/remover os próprios anexos e avançar status via `change-status/`.
- **Campos sensíveis:** `cost_price` e `margin_percentage` de produtos e serviços são omitidos para papéis fora de `ADMIN`/`MANAGER`.
- **Multi-tenancy:** todo queryset é filtrado automaticamente pela `workshop` do usuário autenticado (`api/core/tenancy.py`).

---

## Blacklist e Throttling

- **Blacklist automático:** tokens antigos são invalidados após rotação de refresh, logout, **alteração/redefinição de senha** e **desativação de usuário** (`DELETE /api/users/{id}/`).
- **Throttling por escopo (`ScopedRateThrottle`):**
  - `auth` (login, refresh, password-reset): padrão `20/min` (`THROTTLE_AUTH`)
  - `register` (criação de oficina): padrão `5/hour` (`THROTTLE_REGISTER`)
  - `lookup` (consulta de CEP): padrão `60/min` (`THROTTLE_LOOKUP`)
