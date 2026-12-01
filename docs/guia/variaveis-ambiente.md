# Guia — Variáveis de Ambiente

Referência completa sincronizada com `.env.example`, `api/config/settings.py` e `front/`.

---

## Backend (Django)

| Variável | Obrigatória | Padrão | Descrição |
|----------|-------------|--------|-----------|
| `SECRET_KEY` | Sim (`DEBUG=False`) | dev-only em debug | Chave secreta Django |
| `DEBUG` | Não | `False` (`True` no `.env.example`) | Modo depuração; também controla exposição de `/api/schema/` e `/api/docs/` |
| `DATABASE_URL` | Não | SQLite (`api/db.sqlite3`) | Connection string PostgreSQL |
| `DB_NAME` | Não | `autogestor` | Nome do banco (Docker Compose) |
| `DB_USER` | Não | `autogestor` | Usuário do banco (Docker Compose) |
| `DB_PASSWORD` | Sim (Docker/prod) | — | Senha do banco PostgreSQL |
| `DB_HOST` | Não | `postgres` (Docker) | Host do banco |
| `DB_PORT` | Não | `5432` | Porta do banco |
| `ALLOWED_HOSTS` | Sim (prod) | `[]` | Hosts aceitos, separados por vírgula |
| `CORS_ALLOWED_ORIGINS` | Sim (prod) | `http://localhost:5173,http://localhost:3000` | Origens CORS permitidas, separadas por vírgula |
| `CSRF_TRUSTED_ORIGINS` | Sim (HTTPS prod) | `[]` | Origens confiáveis para CSRF, separadas por vírgula |
| `EMAIL_BACKEND` | Não | `django.core.mail.backends.console.EmailBackend` | Backend de envio de e-mail |
| `EMAIL_HOST` | Prod (SMTP) | `""` | Servidor SMTP |
| `EMAIL_PORT` | Não | `587` | Porta SMTP |
| `EMAIL_HOST_USER` | Prod (SMTP) | `""` | Usuário SMTP |
| `EMAIL_HOST_PASSWORD` | Prod (SMTP) | `""` | Senha SMTP |
| `EMAIL_USE_TLS` | Não | `True` | Usar TLS no SMTP |
| `DEFAULT_FROM_EMAIL` | Não | `no-reply@autogestor.local` | Remetente padrão dos e-mails |
| `PASSWORD_RESET_URL` | Não | `http://localhost:3000/recuperar-senha` | URL base usada nos links de redefinição de senha |
| `THROTTLE_AUTH` | Não | `20/min` | Limite de requisições em login/refresh/reset |
| `THROTTLE_REGISTER` | Não | `5/hour` | Limite de criação de novas oficinas |
| `THROTTLE_LOOKUP` | Não | `60/min` | Limite de consultas de CEP |
| `NUM_PROXIES` | Não | `0` (dev) / `1` (prod) | Quantidade de proxies reversos confiáveis |
| `CACHE_LOCATION` | Não | `/tmp/autogestor_cache` | Diretório do `FileBasedCache` |
| `SECURE_HSTS_SECONDS` | Não | `31536000` | Tempo de HSTS (em segundos) quando `DEBUG=False` |

---

## Frontend (Vite / Electron)

| Variável | Obrigatória | Padrão | Descrição |
|----------|-------------|--------|-----------|
| `VITE_API_URL` | Não | `http://localhost:8000` | URL base da API backend (injetada em tempo de build) |
| `VITE_DESKTOP_WINDOWS_URL` | Não | `/downloads/Autogestor-Setup-x64.exe` | URL alternativa de download do instalador Windows |
| `VITE_DESKTOP_LINUX_APPIMAGE_URL` | Não | `/downloads/Autogestor-Linux-x86_64.AppImage` | URL alternativa de download do `.AppImage` |
| `VITE_DESKTOP_LINUX_RPM_URL` | Não | `/downloads/Autogestor-Linux-x86_64.rpm` | URL alternativa de download do pacote `.rpm` |
| `VITE_DESKTOP_LINUX_DEB_URL` | Não | `/downloads/Autogestor-Linux-amd64.deb` | URL alternativa de download do pacote `.deb` |

---

## Template `.env`

```bash
# Backend (Django)
SECRET_KEY=
DEBUG=True

# Banco de Dados (Docker / PostgreSQL)
DB_NAME=autogestor
DB_USER=autogestor
DB_PASSWORD=

# CORS e Hosts
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173
ALLOWED_HOSTS=localhost,api
CSRF_TRUSTED_ORIGINS=

# E-mail (recuperação de senha)
EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend
EMAIL_HOST=
EMAIL_PORT=587
EMAIL_HOST_USER=
EMAIL_HOST_PASSWORD=
EMAIL_USE_TLS=True
DEFAULT_FROM_EMAIL=no-reply@autogestor.local
PASSWORD_RESET_URL=http://localhost:3000/recuperar-senha

# Limites de requisição
THROTTLE_AUTH=20/min
THROTTLE_LOOKUP=60/min

# Frontend (React/Vite/Electron)
VITE_API_URL=http://localhost:8000
```
