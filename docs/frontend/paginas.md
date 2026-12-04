# Frontend — Páginas e Roteamento

Todas as rotas são carregadas sob demanda com **`React.lazy`** + **`Suspense`** (`src/App.tsx`).

---

## Roteamento e Proteção

- **Roteador automático (`App.tsx`):** usa `BrowserRouter` na Web e alterna automaticamente para `HashRouter` quando a aplicação roda sob protocolo `file:` (Electron empacotado).
- **`RootRoute` (`/`):** redireciona para `/dashboard` se houver sessão ativa; caso contrário exibe a `LandingPage`.
- **`ProtectedRoute`:** bloqueia rotas autenticadas e restringe páginas administrativas por lista de papéis (`ADMIN`, `MANAGER`, `ATTENDANT`, `MECHANIC`).
- **`AppLayout`:** envolve as páginas operacionais com header mobile, drawer/sidebar responsiva e área rolável do `<Outlet />`.
- **`FinanceLayout`:** envolve a área dedicada **`/financeiro`** (`ADMIN` e `MANAGER`) com `FinanceSidebar` própria.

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
| `/os/:id` | `ServiceOrderDetail.tsx` | Todos | Ficha unificada da OS: identificação, edição de serviços/peças/hodômetro/desconto, máquina de transições de status (abre guia de pagamento ao concluir OS com saldo), pagamentos e estorno, emissão de documentos fiscais (NF-e/NFC-e/NFS-e), observações, anexos e timeline de histórico |
| `/vendas` | `Sales.tsx` | `ADMIN`, `MANAGER`, `ATTENDANT` | Listagem paginada de vendas diretas de balcão com filtro de período, status e busca |
| `/vendas/:id` | `SaleDetail.tsx` | `ADMIN`, `MANAGER`, `ATTENDANT` | Detalhe da venda direta com itens, desconto, pagamentos/estorno e emissão de NF-e/NFC-e |
| `/agenda` | `Agenda.tsx` | Todos (criar/editar: não-mecânico) | Agendamentos paginados com filtro por período (`date_from`/`date_to`), busca, atalhos de cadastro de cliente/veículo e ações rápidas de status (`Realizado`, `Não compareceu`, `Cancelar`) |
| `/clientes` | `Clients.tsx` | `ADMIN`, `MANAGER`, `ATTENDANT` | CRUD paginado de clientes PF/PJ, validação de CPF/CNPJ, busca automática de CEP e atalho para cadastrar veículo direto para o cliente |
| `/veiculos` | `Vehicles.tsx` | Todos (gerenciar: não-mecânico) | CRUD paginado de veículos com busca por placa, validação de placa Mercosul/antiga e auto-preenchimento ao digitar placa já cadastrada |
| `/orcamento` | `Budget.tsx` | `ADMIN`, `MANAGER`, `ATTENDANT` | Criação/gestão de orçamentos (com aprovação, recusa com motivo e impressão/PDF) puxando dados opcionais de cliente/veículo/catálogo ou texto livre |
| `/produtos` | `Products.tsx` | Todos (gerenciar: não-mecânico) | CRUD paginado de produtos com preço de custo/margem/venda, dados fiscais (NCM, CFOP, CSOSN, CEST, origem), estoque mínimo e badge visual de estoque baixo |
| `/servicos` | `Services.tsx` | Todos (gerenciar: `ADMIN`/`MANAGER`) | CRUD paginado do catálogo de serviços com responsável padrão, precificação, terceirização e dados fiscais (LC 116 / ISS) |
| `/estoque` | `Stock.tsx` | `ADMIN`, `MANAGER` | Histórico paginado de movimentações (`IN`, `OUT`, `ADJUST`) com filtro por produto, número/chave de NF de entrada e lançamento manual |

> As rotas legadas `/funcionarios`, `/caixa`, `/relatorios`, `/usuarios` e `/configuracoes` redirecionam automaticamente para `/financeiro/*`.

---

## Área Financeiro & Relatórios (`FinanceLayout` — `ADMIN`, `MANAGER`)

| Rota | Página | Principais Recursos |
|------|--------|---------------------|
| `/financeiro` | `finance/FinanceDre.tsx` | Demonstrativo Gerencial (DRE) por período com faturamento bruto/líquido, % de custos operacionais, despesas fixas/competência e exportação CSV |
| `/financeiro/caixa` | `finance/FinanceCash.tsx` | Caixa detalhado por período (Produtos vs Serviços, formas de pagamento, maquininhas, contas PIX, descontos e taxas) |
| `/financeiro/contas` | `finance/FinanceEntries.tsx` | Contas a Pagar e Receber com seletor mensal (`< Mês >`), filtro livre de datas (`De`/`Até`), cards com total pago/pendente no mês, controle de competência mensal para despesas fixas (voltam a ficar pendentes no mês seguinte) e modal de baixa explícito por mês |
| `/financeiro/fluxo-caixa` | `finance/FinanceCashFlow.tsx` | Regime de Caixa por período com fluxo diário acumulado, extrato de movimentações (exibindo competência `Ref. MM/YYYY` em fixas) e pendências em aberto |
| `/financeiro/notas-fiscais` | `finance/FinanceFiscalDocuments.tsx` | Painel de NF-e, NFC-e e NFS-e com filtros por período/tipo/status, resumo de valores autorizados, sincronização, cancelamento e download de PDF/XML |
| `/financeiro/relatorios/os` | `finance/ReportServiceOrders.tsx` | Relatório de Ordens de Serviço por status, receita concluída e tempo médio de fechamento |
| `/financeiro/relatorios/orcamentos` | `finance/ReportBudgets.tsx` | Relatório de Orçamentos (aprovados, recusados, taxa de conversão e motivos de recusa) |
| `/financeiro/relatorios/clientes-veiculos` | `finance/ReportClientsVehicles.tsx` | Relatório de clientes novos/cadastrados e veículos recorrentes |
| `/financeiro/relatorios/servicos` | `finance/ReportServices.tsx` | Relatório de serviços por categoria, comissões por técnico e serviços terceirizados |
| `/financeiro/relatorios/produtos` | `finance/ReportProducts.tsx` | Relatório de estoque atual, produtos mais vendidos, margem e agrupamento por fornecedor |
| `/financeiro/funcionarios` | `Employees.tsx` | CRUD paginado de funcionários/mecânicos com CPF, RG, salário base, comissão e endereço |
| `/financeiro/usuarios` | `Users.tsx` | Gestão de contas de acesso e papéis da oficina (criar/desativar: `ADMIN`) |
| `/financeiro/configuracoes` | `Settings.tsx` | Interface em 5 abas: **Dados da oficina** (com logotipo), **Maquininhas e taxas**, **Contas PIX**, **Nota Fiscal** (configuração do emitente, provedor e certificado A1) e **Aplicativo** (downloads Windows/Linux) |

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
