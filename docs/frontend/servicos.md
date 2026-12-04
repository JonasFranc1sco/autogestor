# Frontend — Serviços, Contextos e Utilitários

---

## Camada HTTP (`src/services/api.ts`)

Duas instâncias Axios configuradas com `baseURL = import.meta.env.VITE_API_URL || "http://localhost:8000"` e `withCredentials: true`:

- **`api`:** requisições autenticadas. O interceptor de request injeta `Authorization: Bearer <token>`, e o interceptor de response trata `401` chamando `refreshAccessToken()` e reexecutando a requisição original uma vez (`_retry`).
- **`authApi`:** utilizada para login e refresh (sem interceptor de retry).
- **Deduplicação de refresh:** `refreshPromise` singleton garante que múltiplos `401` simultâneos disparem apenas um `POST /api/auth/refresh/`.

---

## Módulos de Serviço (`src/services/`)

| Arquivo | Responsabilidade |
|---------|------------------|
| `api.ts` | Instâncias Axios (`api`, `authApi`), interceptors JWT e `refreshAccessToken()` |
| `auth.service.ts` | `login()`, `register()`, `refresh()`, `logout()` |
| `token.service.ts` | Armazenamento do access token em memória + observer (`subscribeToTokenChange`) |
| `password.service.ts` | `updateProfile()`, `changePassword()`, `requestPasswordReset()`, `confirmPasswordReset()` |
| `pagination.ts` | Tipagem `PaginatedResponse<T>`, `DEFAULT_PAGE_SIZE`, `getPageItems()` e `isInvalidPageError()` |
| `dashboard.service.ts` | `getDashboard()` (indicadores, OS recentes e alertas de estoque baixo) |
| `workshop.service.ts` | `getWorkshop()`, `updateWorkshop()`, `uploadWorkshopLogo()`, `removeWorkshopLogo()` |
| `user.service.ts` | CRUD de usuários + labels de `UserRole` |
| `client.service.ts` | CRUD de clientes (`getClients`, `getClientsPaginated`, `createClient`, `updateClient`, `deleteClient`) |
| `vehicle.service.ts` | CRUD de veículos + histórico de OS por veículo |
| `employee.service.ts` | CRUD de funcionários/mecânicos |
| `product.service.ts` | CRUD de produtos |
| `stock.service.ts` | Listagem e criação de movimentações de estoque (`IN`, `OUT`, `ADJUST`) |
| `service.service.ts` | CRUD do catálogo de serviços |
| `serviceOrder.service.ts` | CRUD de OS, `changeServiceOrderStatus()`, `updateServiceOrderDiscount()`, pagamentos (único/lote/estorno), anexos (listar/upload/download/remover) e labels/classes de status |
| `sale.service.ts` | CRUD de vendas diretas, transição de status, desconto e pagamentos integrados |
| `budget.service.ts` | CRUD de orçamentos, aprovação (`approveBudget`) e recusa com motivo (`rejectBudget`) |
| `payment.service.ts` | CRUD de `PaymentMachine` e `PixAccount`, labels de modalidades/chaves PIX e `calculatePaymentFeePreview()` (cálculo prévio de taxa e valor líquido no cliente) |
| `finance.service.ts` | CRUD de `FinancialEntry` com filtro por período e competência mensal (`markFinancialEntryPaid`, `reopenFinancialEntry`, `getFinancialEntriesSummary`), helpers de mês/período (`monthRangeISO`, `shiftYearMonth`, `formatReferenceMonth`), exportação CSV e 8 endpoints de relatórios (DRE, Caixa, Regime de Caixa, OS, Orçamentos, Clientes/Veículos, Serviços, Produtos) |
| `fiscal.service.ts` | Configuração fiscal (`getFiscalConfig`, `updateFiscalConfig`), upload de certificado A1 / mock, listagem/resumo de notas fiscais, emissão (`emitFiscalDocument`), sincronização, cancelamento e download de PDF/XML |
| `cash.service.ts` | `getCashRegister(date)` (resumo bruto, taxas, líquido, por forma, por maquininha e por conta PIX) |
| `report.service.ts` | `getReports(dateFrom, dateTo)` |
| `appointment.service.ts` | CRUD de agendamentos e `changeAppointmentStatus()` |
| `lookup.service.ts` | `getCep(cep)` (consulta de endereço via `/api/utils/cep/`) |

*(As listas usadas em autocompletes usam `page_size=30` para respostas rápidas.)*

---

## Contextos (`src/contexts/`)

- **`AuthContext.tsx`:** gerencia `accessToken`, `user`, `isLoading`, `login()`, `logout()` e `refreshProfile()`. No carregamento inicial, tenta restaurar a sessão via cookie HttpOnly (`refresh()`) e carrega `/api/profile/`. Contexto memoizado com `useMemo` para evitar re-renders desnecessários.
- **`ThemeContext.tsx`:** gerencia tema `light`/`dark`, persistência em `localStorage`, detecção de preferência do sistema e transição visual via View Transitions API.

---

## Utilitários (`src/lib/`)

| Arquivo | Funções principais |
|---------|--------------------|
| `format.ts` | `formatCurrency()`, `formatDate()` (com parsing local seguro para `YYYY-MM-DD`), `formatDateTime()`, `parseDecimalValue()`, `tryParseDecimal()`, `tryParseDecimalNumber()` |
| `masks.ts` | Máscaras e validações de CPF, CNPJ, telefone (E.164/local), CEP e placa (padrão antigo e Mercosul) |
| `errors.ts` | `extractApiErrorMessage()` e `extractFieldErrors()` para traduzir respostas de erro DRF |
| `utils.ts` | Helper `cn()` (`clsx` + `tailwind-merge`) |
