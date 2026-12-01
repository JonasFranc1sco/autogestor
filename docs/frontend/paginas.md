# Frontend — Páginas e Roteamento

Todas as rotas são carregadas sob demanda com **`React.lazy`** + **`Suspense`** (`src/App.tsx`).

---

## Roteamento e Proteção

- **Roteador automático (`App.tsx`):** usa `BrowserRouter` na Web e alterna automaticamente para `HashRouter` quando a aplicação roda sob protocolo `file:` (Electron empacotado).
- **`RootRoute` (`/`):** redireciona para `/dashboard` se houver sessão ativa; caso contrário exibe a `LandingPage`.
- **`ProtectedRoute`:** bloqueia rotas autenticadas e restringe páginas administrativas por lista de papéis (`ADMIN`, `MANAGER`, `ATTENDANT`, `MECHANIC`).
- **`AppLayout`:** envolve todas as páginas internas com header mobile, drawer/sidebar responsiva e área rolável do `<Outlet />`.

---

## Rotas Públicas e Impressão

| Rota | Página | Descrição |
|------|--------|-----------|
| `/` e `/landing` | `LandingPage.tsx` | Página institucional e proposta de valor do Autogestor |
| `/login` | `Login.tsx` | Autenticação (`email` + `senha`) com layout `min-h-dvh` |
| `/recuperar-senha` | `RecoverPassword.tsx` | Solicitação e confirmação de redefinição de senha via link (`uid` + `token`) |
| `/os/:id/imprimir` | `ServiceOrderPrint.tsx` | Layout A4 limpo para impressão ou salvamento de OS em PDF (autenticada, fora do `AppLayout`) |

---

## Rotas Autenticadas (`AppLayout`)

| Rota | Página | Papéis | Principais Recursos |
|------|--------|--------|---------------------|
| `/dashboard` | `Dashboard.tsx` | Todos | Saudação dinâmica, 4 cards de resumo (OS abertas, em atendimento, faturamento do mês, clientes/veículos), ações rápidas com atalho `openCreate`, OS recentes e alertas de estoque baixo |
| `/os` | `ServiceOrders.tsx` | Todos (criar: não-mecânico) | Listagem paginada com filtros de status, marca, modelo, mecânico e busca (incluindo placa); modal de criação com múltiplos serviços (catálogo ou livre) e peças, além de atalhos para criar cliente/veículo/produto sem sair do fluxo |
| `/os/:id` | `ServiceOrderDetail.tsx` | Todos | Ficha unificada da OS: identificação, edição de serviços/peças/hodômetro/desconto, máquina de transições de status (abre guia de pagamento ao concluir OS com saldo), pagamentos e estorno, observações, anexos (upload/download/exclusão) e timeline de histórico |
| `/agenda` | `Agenda.tsx` | Todos (criar/editar: não-mecânico) | Agendamentos paginados com filtro por período (`date_from`/`date_to`), busca, atalhos de cadastro de cliente/veículo e ações rápidas de status (`Realizado`, `Não compareceu`, `Cancelar`) |
| `/clientes` | `Clients.tsx` | `ADMIN`, `MANAGER`, `ATTENDANT` | CRUD paginado de clientes PF/PJ, validação de CPF/CNPJ, busca automática de CEP e atalho para cadastrar veículo direto para o cliente |
| `/veiculos` | `Vehicles.tsx` | Todos (gerenciar: não-mecânico) | CRUD paginado de veículos com busca por placa, validação de placa Mercosul/antiga e auto-preenchimento ao digitar placa já cadastrada |
| `/orcamento` | `Budget.tsx` | `ADMIN`, `MANAGER`, `ATTENDANT` | Montagem rápida de orçamento (sem persistência no banco) puxando dados opcionais de cliente/veículo/catálogo ou texto livre, impressão/PDF e modal pós-impressão |
| `/produtos` | `Products.tsx` | Todos (gerenciar: não-mecânico) | CRUD paginado de produtos com preço de custo/margem/venda, estoque mínimo e badge visual de estoque baixo |
| `/servicos` | `Services.tsx` | Todos (gerenciar: `ADMIN`/`MANAGER`) | CRUD paginado do catálogo de serviços com responsável padrão e precificação |
| `/estoque` | `Stock.tsx` | `ADMIN`, `MANAGER` | Histórico paginado de movimentações (`IN`, `OUT`, `ADJUST`) com filtro por produto e lançamento manual de entrada/saída/ajuste |
| `/caixa` | `CashRegister.tsx` | `ADMIN`, `MANAGER`, `ATTENDANT` | Fechamento diário por data com cards de Total recebido, Taxas de maquininha e Total líquido, tabela por forma de pagamento e resumos por maquininha e por conta PIX |
| `/relatorios` | `Reports.tsx` | `ADMIN`, `MANAGER` | Desempenho por período (`De` / `Até`), exportação em CSV, top serviços/peças, produtividade por mecânico e recebimentos por forma (bruto, taxas e líquido) |
| `/funcionarios` | `Employees.tsx` | `ADMIN`, `MANAGER` | CRUD paginado de funcionários/mecânicos com CPF, RG e endereço |
| `/usuarios` | `Users.tsx` | `ADMIN`, `MANAGER` (criar/desativar: `ADMIN`) | Gestão de contas de acesso e papéis da oficina |
| `/configuracoes` | `Settings.tsx` | `ADMIN`, `MANAGER` | Interface em 4 abas: **Dados da oficina** (com upload/remoção de logo), **Maquininhas e taxas**, **Contas PIX** e **Aplicativo** (downloads Windows/Linux) |

---

## Status de Ordem de Serviço

| Status | Token CSS | Label |
|--------|-----------|-------|
| `OPEN` | `--status-open` | Aberta |
| `IN_PROGRESS` | `--status-progress` | Em andamento |
| `WAITING_PARTS` | `--status-waiting` | Aguardando peças |
| `WAITING_CLIENT` | `--status-client` | Aguardando cliente |
| `DONE` | `--status-done` | Concluída |
| `CANCELLED` | `--status-cancelled` | Cancelada |
