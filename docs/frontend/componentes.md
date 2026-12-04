# Frontend — Componentes e Responsividade

---

## Layout e Navegação (`src/components/layout/`)

### `AppLayout`
Wrapper principal das telas autenticadas:
- Altura baseada em `h-dvh` (evita cortes pela barra de endereço em navegadores mobile) e coluna principal com `min-w-0` para impedir overflow horizontal.
- **Header mobile (`lg:hidden`):** botão de menu com área de toque `44×44px` (`aria-expanded`, `aria-controls="app-sidebar"`), marca e título da rota ativa, respeitando `env(safe-area-inset-top)`.
- **Drawer mobile:** fecha automaticamente com tecla `Escape`, clique no backdrop ou redimensionamento para `>= 1024px`.

### `Sidebar`
Navegação lateral (`w-[260px]` no desktop; drawer deslizante `min(280px, 85vw)` abaixo de `lg`):
- Exibe até **14 itens de navegação** filtrados conforme o papel do usuário (`user.role`).
- **Scroll interno independente:** o container `<nav>` usa `min-h-0 flex-1 overflow-y-auto overscroll-contain` com scrollbar discreta (`.sidebar-scroll`), impedindo que a lista transborde em janelas baixas (Electron ou mobile paisagem) e mantendo logo no topo e rodapé (`ThemeToggle`, botão **Meu perfil** e botão **Sair**) sempre acessíveis.

### `PageLayout`
Cabeçalho padronizado para páginas de listagem com título, barra de busca responsiva e botão primário de criação (`w-full sm:w-auto`).

### `Dialog`
Modal reutilizável renderizado via **`createPortal(..., document.body)`**:
- Evita captura por ancestrais com `transform` ou `overflow-hidden` (ex.: `ProfileDialog` aberto a partir do drawer mobile).
- Suporte a **modais empilhados** (apenas o modal do topo responde a `Escape` e gerencia `body.style.overflow`).
- Altura segura `max-h-[90dvh]`, rolagem interna no corpo, paddings compactos no mobile (`p-2 sm:p-4` / `p-4 sm:p-6`) e rodapé com `flex-wrap`.

### `ProfileDialog` e `AddressForm`
- **`ProfileDialog`:** edição do nome do usuário autenticado e alteração de senha.
- **`AddressForm`:** formulário de endereço reutilizável com consulta automática de CEP (`GET /api/utils/cep/`) ao digitar os 8 dígitos e preenchimento de rua, bairro, cidade e UF.

---

## Modais de Domínio (`src/components/dialogs/`)

| Componente | Uso |
|------------|-----|
| `PaymentDialog` | Registro de 1 ou mais formas de pagamento em lote na OS, desconto no fechamento, seleção de maquininha/parcelas (1x–24x) ou conta PIX (ou PIX QR Code na maquininha) e preview em tempo real de taxas e valor líquido |
| `ClientFormDialog` | Cadastro/edição de cliente PF/PJ reutilizado na página de Clientes e como atalho dentro de Veículos, OS e Agenda |
| `VehicleFormDialog` | Cadastro/edição de veículo com busca automática por placa e atalho para criar cliente |
| `ProductFormDialog` | Cadastro/edição de produto reutilizado em Produtos e como atalho ao lançar peças na OS |

---

## Componentes de Financeiro e Fiscal (`src/components/finance/`, `src/components/fiscal/`)

- **`ReportHeader` (`finance/`):** cabeçalho padronizado para relatórios com filtros de data (`De`/`Até`) e botão de exportação CSV.
- **`FiscalDocumentsCard` (`fiscal/`):** cartão reutilizado em `ServiceOrderDetail` e `SaleDetail` para emissão de NF-e, NFC-e e NFS-e, acompanhamento de status, cancelamento e download de PDF/XML.

---

## Componentes de Configurações (`src/components/settings/`)

- **`PaymentMachinesSettings`:** CRUD de maquininhas e matriz de taxas (débito, PIX na maquininha e faixas de crédito 1x–24x com `%` e taxa fixa).
- **`PixAccountsSettings`:** CRUD de contas/chaves PIX e definição de conta padrão.
- **`FiscalSettings`:** configuração do emitente, ambiente (Homologação/Produção), escolha de provedor (`Mock`, `Nuvem Fiscal`, `Focus NFe`), séries/numeração, CSC e upload de Certificado Digital A1 (ou geração de certificado simulado no modo Mock).
- **`DesktopAppSettings`:** detecção do sistema operacional atual (Windows/Linux) e botões de download dos instaladores (`.exe`, `.AppImage`, `.rpm`, `.deb`).

---

## Componentes UI (`src/components/ui/`)

### `SearchableSelect`
Autocomplete assíncrono com debounce (`300 ms`), busca na API, suporte a atalho `+` para criar registro e acessibilidade ARIA (`combobox`/`listbox`/`option`):
- Lista `<ul>` **portalizada em `document.body`** com reposicionamento dinâmico em `scroll`, `resize` e `window.visualViewport` (abertura/fechamento do teclado virtual no celular).
- **Flip vertical automático:** abre para cima quando há pouco espaço abaixo do campo e limita `maxHeight` ao espaço disponível.
- **Compatível com toque:** usa `pointerdown` para fechar ao tocar fora e `onClick` para selecionar opções sem atrapalhar a rolagem da lista no celular; fonte `text-base sm:text-sm` para evitar auto-zoom no iOS Safari.

### `Form` (`FormField`, `FormSelect`, `FormTextarea`)
Campos padronizados com rótulo, indicador `(opcional)` e mensagem de erro. Todos usam `text-base sm:text-sm` (`16px` no mobile) para evitar zoom automático no iOS Safari ao focar.

### `Pagination`
Navegação paginada com contador de registros e reticências; no mobile oculta apenas o texto `"Anterior"`/`"Próxima"` mantendo ícones, `aria-label` e alvos de toque de `36×36px`.

### `ThemeToggle`
Alterna claro/escuro usando a **View Transitions API** (transição circular suave com fallback instantâneo).

### Base shadcn/ui (`base-nova` / `@base-ui/react`)
- `Button` (variantes `default`, `destructive`, `destructive-outline`, `outline`, `secondary`, `ghost`, `link`; prop `loading` com `Spinner`; alvo de toque expandido em `pointer-coarse`).
- `Input`, `Card`, `Table`, `Spinner`.

---

## Padrões de Responsividade Mobile

- **Safe areas e viewport:** `viewport-fit=cover` no `index.html`, `h-dvh`/`min-h-dvh` em layouts e `overscroll-behavior-y: none` + `touch-action: manipulation` no `index.css`.
- **Tabelas:** todas as 19 tabelas interativas são envolvidas em `<div className="overflow-x-auto">` (mantendo `<Pagination>` fora do scroll horizontal), com paridade exata de visibilidade entre `<th>` e `<td>` e subtítulos auxiliares `sm:hidden`/`md:hidden` no mobile.
- **Grids complexos:** linhas de edição de itens (OS e Orçamento) escalam de `1` coluna no mobile → `2` colunas em `sm:` → layout completo apenas em `lg:`; filtros de `Relatórios` e abas de `Configurações` adaptam-se sem overflow horizontal.
