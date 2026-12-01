# Guia — Início Rápido

---

## Pré-requisitos

| Opção Docker (Recomendado) | Opção Local |
|----------------------------|-------------|
| Docker 24+ | Python 3.12+ |
| Docker Compose v2+ | Node.js 22+ e pnpm 9+ |
| Git | SQLite (padrão) ou PostgreSQL 16 |

---

## Docker (Recomendado)

```bash
cp .env.example .env
nano .env
docker compose up --build

# Em outro terminal:
docker compose exec api python manage.py migrate
docker compose exec api python manage.py createsuperuser

# Opcional — popular ambiente de demonstração:
docker compose exec api python manage.py seed_demo
```

| Serviço | URL |
|---------|-----|
| Frontend Web | `http://localhost:3000` |
| Backend API | `http://localhost:8000/api/` |
| Swagger UI (`DEBUG=True`) | `http://localhost:8000/api/docs/` |
| Admin Django | `http://localhost:8000/admin/` |

---

## Desenvolvimento Local

**Backend:**
```bash
cd api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

*(Com `DEBUG=True` no `.env` da raiz ou em `api/.env`, o banco local padrão é SQLite em `api/db.sqlite3`.)*

**Frontend Web (navegador):**
```bash
cd front
pnpm install
pnpm dev:web      # http://localhost:5173
```

**Frontend Desktop (Electron):**
```bash
cd front
pnpm dev          # Abre a janela Electron com HMR
```

---

## Comandos Úteis

```bash
# Makefile (raiz do projeto)
make install              # Instala dependências do backend e frontend
make run                  # docker compose up --build
make run-detached         # docker compose up -d --build
make down                 # docker compose down
make lint                 # pnpm lint no frontend
make migrate              # Migrações no container api
make createsuperuser      # Criar superusuário no container api

# Backend (pasta api/)
python manage.py test     # Executa suíte de testes unitários/API
python manage.py seed_demo

# Frontend (pasta front/)
pnpm dev:web              # Servidor web (:5173)
pnpm dev                  # App desktop Electron
pnpm build:web            # Build web de produção (dist/)
pnpm build                # Build desktop Electron (out/)
pnpm package:win          # Gera Autogestor-Setup-x64.exe
pnpm package:linux        # Gera .AppImage, .rpm e .deb
pnpm package:all          # Gera pacotes Linux + Windows
pnpm lint                 # Oxlint
pnpm test:e2e             # Testes E2E Playwright
```
