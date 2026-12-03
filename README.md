# Autogestor

Sistema completo de gestão multi-tenant para oficinas mecânicas (Web + Aplicativo Desktop).

## Stack

- **Backend:** Python 3.12 + Django 6.0.8 + Django REST Framework + SimpleJWT + drf-spectacular + WhiteNoise + Gunicorn
- **Frontend:** React 19 + TypeScript + React Router 7 + Vite 8 + Tailwind CSS v4 + shadcn/ui (`base-nova`)
- **Desktop:** Electron 45 + `electron-vite` + `electron-builder` (`.exe`, `.AppImage`, `.rpm`, `.deb`)
- **Testes:** Django TestCase (backend) + Playwright E2E (frontend)
- **Banco:** PostgreSQL 16 (produção/Docker) / SQLite (desenvolvimento local)
- **Infra:** Docker Compose + Nginx

## Principais Módulos

- **Cadastros & Operação:** Clientes (PF/PJ com auto-preenchimento por CEP), Veículos (busca por placa), Funcionários, Produtos, Catálogo de Serviços, Agenda e Controle de Estoque.
- **Ordens de Serviço & Orçamentos:** Fluxo completo de status, itens de serviço (com mecânico por item ou serviço livre) e peças (com vendedor e baixa automática de estoque), desconto, anexos (JPG/PNG/WEBP/PDF), timeline de eventos, impressão e Orçamento rápido em PDF.
- **Financeiro:** Múltiplos pagamentos por OS (Dinheiro, PIX, Crédito 1x–24x, Débito, Transferência), configuração de Maquininhas com taxas por parcela, Contas PIX, Caixa Diário (bruto, taxas e líquido) e Relatórios com exportação CSV.
- **Multi-plataforma:** Interface responsiva para desktop, janelas compactas e mobile (`h-dvh`, drawer rolável, modais e autocompletes portalizados) + instaladores nativos Windows/Linux.

## Como Rodar

### Docker (Recomendado)

```bash
# Configurar variáveis
cp .env.example .env
nano .env

# Subir tudo
docker compose up --build

# Rodar as migrations no banco de dados
docker compose exec api python manage.py migrate

# Criar superusuário (em outra aba)
docker compose exec api python manage.py createsuperuser

# Popular dados de demonstração (opcional para testes)
docker compose exec api python manage.py seed_demo
```

| Serviço | URL |
|---------|-----|
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:8000/api/ |
| Swagger UI (`DEBUG=True`) | http://localhost:8000/api/docs/ |
| Admin Django | http://localhost:8000/admin/ |

### Desenvolvimento Local

**Backend:**
```bash
cd api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

**Frontend (Web):**
```bash
cd front
pnpm install
pnpm dev:web      # Navegador em http://localhost:5173
```

**Frontend (Desktop Electron):**
```bash
cd front
pnpm dev          # Abre a janela Electron com HMR
```

### Gerar Instaladores Desktop

```bash
cd front
pnpm package:win    # Gera Autogestor-Setup-x64.exe (NSIS)
pnpm package:linux  # Gera .AppImage, .rpm e .deb
pnpm package:all    # Gera Windows e Linux
```

Os instaladores finais são validados e publicados automaticamente em `front/public/downloads/` (disponíveis na aba **Configurações → Aplicativo**).

## Estrutura

```text
autogestor/
├── api/                    # Backend Django + DRF (10 apps multi-tenant)
├── front/                  # Frontend React/Vite + Electron
│   ├── electron/           # Processo principal e preload do Electron
│   ├── scripts/            # Publicação de instaladores desktop
│   ├── e2e/                # Testes ponta-a-ponta Playwright
│   └── src/                # Páginas, componentes, contextos e serviços
├── docs/                   # Documentação MkDocs (Material)
├── docker-compose.yaml
├── Makefile
├── mkdocs.yml
├── .env.example
└── README.md
```

## Comandos Úteis

```bash
make install          # Instalar dependências (api + front)
make run              # Subir tudo (Docker)
make run-detached     # Subir em background
make down             # Parar tudo
make build            # Build das imagens
make lint             # Lint do frontend (oxlint)
make migrate          # Rodar migrações no container
make createsuperuser  # Criar superusuário no container
```

## Documentação

Consulte a pasta `docs/` (ou execute `mkdocs serve` com MkDocs Material) para a documentação técnica completa do backend, frontend, aplicativo desktop, deploy e variáveis de ambiente.

## Licença

Projeto acadêmico - Faculdade
