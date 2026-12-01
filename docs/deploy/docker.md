# Deploy — Docker Compose

---

## Serviços

```text
┌───────────────────┐   ┌───────────────────────┐   ┌───────────────────────────┐
│     postgres      │   │          api          │   │           front           │
│  PostgreSQL 16    │   │  Python 3.12-slim     │   │  Node 22 → Nginx unpriv.  │
│  porta 5432       │◄──│  Gunicorn (3 workers) │◄──│  porta 3000 → :80         │
│  healthcheck:     │   │  WhiteNoise + appuser │   │  SPA + /downloads/*       │
│   pg_isready      │   │  porta 8000           │   │  CSP & headers segurança  │
│  volume: pgdata   │   │  volume: api_media    │   │                           │
└───────────────────┘   └───────────────────────┘   └───────────────────────────┘
```

### Detalhes das imagens
- **`api/Dockerfile`:** imagem `python:3.12-slim`, roda `collectstatic` no build (WhiteNoise), executa com usuário não-root `appuser` e inicia `gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 3`.
- **`front/Dockerfile`:** build multi-stage com `node:22-alpine` (`pnpm install --no-frozen-lockfile --ignore-scripts` para não baixar o binário do Electron dentro do container web, seguido de `pnpm build:web`) e stage final em `nginxinc/nginx-unprivileged:alpine` com `front/nginx.conf`.
- **Volumes persistentes:**
  - `pgdata` → dados do PostgreSQL
  - `api_media` → logotipos de oficinas (`media/workshops/logos/`) e anexos de OS
- **Hot reload opcional (`develop.watch`):** o `docker-compose.yaml` sincroniza `./api` e reconstrói se `api/requirements.txt` mudar ao rodar `docker compose watch`.

---

## Comandos

```bash
docker compose up --build                            # Subir com rebuild
docker compose up -d --build                         # Subir em background
docker compose exec api python manage.py migrate     # Aplicar migrações
docker compose exec api python manage.py createsuperuser
docker compose exec api python manage.py seed_demo   # Dados de demonstração (opcional)
docker compose down                                  # Parar containers
docker compose down -v                               # Parar + remover volumes
docker compose logs -f                               # Acompanhar logs
docker compose ps                                    # Status dos serviços
```

---

## Instaladores Desktop no Container Web

Para servir os instaladores `.exe`/`.AppImage`/`.rpm`/`.deb` em `/downloads/` via Nginx no Docker:
1. Gere os pacotes em `front/` (`pnpm package:all`, `pnpm package:win` ou `pnpm package:linux`), que publicam os binários finais em `front/public/downloads/`.
2. Reconstrua o container do frontend com `docker compose up -d --build front`.

---

## Variáveis Principais

| Variável | Obrigatória | Descrição |
|----------|-------------|-----------|
| `SECRET_KEY` | Sim (`DEBUG=False`) | Chave secreta Django |
| `DEBUG` | Não (`True` no compose) | `False` em produção |
| `DB_NAME` / `DB_USER` / `DB_PASSWORD` | Sim (`DB_PASSWORD`) | Credenciais PostgreSQL |
| `ALLOWED_HOSTS` | Sim (prod) | Hosts aceitos pela API |
| `CORS_ALLOWED_ORIGINS` | Sim (prod) | Origens permitidas no CORS |
| `PASSWORD_RESET_URL` | Prod | URL do front para link de recuperação de senha |
| `VITE_API_URL` | Sim | URL da API injetada no build do frontend |

Consulte [Guia — Variáveis de Ambiente](../guia/variaveis-ambiente.md) para a lista completa.
