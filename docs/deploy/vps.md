# Deploy — Guia VPS

---

## Pré-requisitos

```bash
# Instalar Docker e Docker Compose
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
newgrp docker
```

---

## Passo a Passo

```bash
# 1. Clonar o repositório
git clone <url> /home/$USER/autogestor
cd /home/$USER/autogestor

# 2. Configurar .env de produção
cp .env.example .env
nano .env
```

No `.env` de produção, ajuste especialmente:
- `DEBUG=False`
- `SECRET_KEY` forte gerada com `python3 -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"`
- `DB_PASSWORD` forte
- `ALLOWED_HOSTS=seu-dominio.com.br,api`
- `CORS_ALLOWED_ORIGINS=https://seu-dominio.com.br`
- `CSRF_TRUSTED_ORIGINS=https://seu-dominio.com.br`
- `PASSWORD_RESET_URL=https://seu-dominio.com.br/recuperar-senha`
- `VITE_API_URL=https://seu-dominio.com.br` (ou subdomínio da API)
- Configurações SMTP (`EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`)

```bash
# 3. (Opcional) Gerar instaladores desktop antes do build do frontend
# cd front && VITE_API_URL=https://seu-dominio.com.br pnpm package:all && cd ..

# 4. Subir os containers
docker compose up -d --build

# 5. Rodar migrações
docker compose exec api python manage.py migrate

# 6. Criar superusuário
docker compose exec api python manage.py createsuperuser

# 7. (Opcional, apenas ambientes de demonstração) Popular dados de exemplo
docker compose exec api python manage.py seed_demo
```

---

## Portas

| Serviço | Porta Host | Exposta Publicamente |
|---------|------------|----------------------|
| Frontend (Nginx) | `3000` | Via proxy reverso (443) |
| API (Gunicorn) | `8000` | Via proxy reverso (443) |
| PostgreSQL | `5432` | Não (manter fechado no firewall) |

---

## Nginx Reverso (HTTPS)

```nginx
server {
    listen 443 ssl http2;
    server_name autogestor.com.br;

    ssl_certificate /etc/letsencrypt/live/autogestor.com.br/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/autogestor.com.br/privkey.pem;

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /media/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

- `client_max_body_size 15M` garante suporte ao upload de logotipos (até 5 MB) e anexos de OS (até 10 MB).
- `X-Forwarded-Proto` é usado pelo Django (`SECURE_PROXY_SSL_HEADER`) para cookies seguros e HSTS.
- Rotas `/api/schema/` e `/api/docs/` ficam automaticamente desativadas quando `DEBUG=False`.

---

## Backup e Restauração

```bash
# Backup do banco PostgreSQL
docker compose exec postgres pg_dump -U autogestor autogestor > backup.sql

# Restaurar banco
docker compose exec -T postgres psql -U autogestor autogestor < backup.sql
```
