# Backend — Configuração

Detalhes de configuração em `api/config/settings.py`.

---

## Carregamento de `.env`

Em desenvolvimento local, `settings.py` carrega automaticamente variáveis de `api/.env` (prioridade) ou `.env` na raiz do repositório antes de avaliar `DEBUG`, `SECRET_KEY` e demais parâmetros.

- **`DEBUG`:** padrão `False`. Ative com `DEBUG=True` em desenvolvimento.
- **`SECRET_KEY`:** obrigatória quando `DEBUG=False` (levanta `ImproperlyConfigured` se ausente). Em desenvolvimento ou execução de testes (`manage.py test`), usa chave temporária local.

---

## Principais Variáveis de Ambiente

| Variável | Obrigatória | Padrão | Descrição |
|----------|-------------|--------|-----------|
| `SECRET_KEY` | Sim (`DEBUG=False`) | dev-only em debug | Chave secreta criptográfica do Django |
| `DEBUG` | Não | `False` | Habilita debug e rotas `/api/schema/` e `/api/docs/` |
| `DATABASE_URL` | Não | SQLite (`api/db.sqlite3`) | Connection string PostgreSQL (`dj-database-url`, `conn_max_age=600`) |
| `ALLOWED_HOSTS` | Sim (prod) | `[]` | Hosts aceitos, separados por vírgula |
| `CORS_ALLOWED_ORIGINS` | Não | `http://localhost:5173,http://localhost:3000` | Origens permitidas no CORS (`CORS_ALLOW_CREDENTIALS=True`) |
| `CSRF_TRUSTED_ORIGINS` | Sim (HTTPS prod) | `[]` | Origens confiáveis para CSRF |
| `EMAIL_BACKEND` | Não | `console.EmailBackend` | Backend SMTP ou console para recuperação de senha |
| `EMAIL_HOST` / `PORT` / `USER` / `PASSWORD` / `USE_TLS` | Prod (e-mail) | `587` / `True` | Credenciais SMTP |
| `DEFAULT_FROM_EMAIL` | Não | `no-reply@autogestor.local` | Remetente padrão dos e-mails |
| `PASSWORD_RESET_URL` | Não | `http://localhost:3000/recuperar-senha` | URL base inserida no link de recuperação (expira em 24h) |
| `THROTTLE_AUTH` / `THROTTLE_REGISTER` / `THROTTLE_LOOKUP` | Não | `20/min`, `5/hour`, `60/min` | Limites do `ScopedRateThrottle` |
| `NUM_PROXIES` | Não | `0` (dev) / `1` (prod) | Número de proxies reversos confiáveis para IP real |
| `CACHE_LOCATION` | Não | `/tmp/autogestor_cache` | Diretório do `FileBasedCache` (testes usam `LocMemCache`) |
| `SECURE_HSTS_SECONDS` | Não | `31536000` (1 ano) | Duração do HSTS quando `DEBUG=False` |

Consulte [Guia — Variáveis de Ambiente](../guia/variaveis-ambiente.md) para o template completo.

---

## JWT e Segurança em Produção

```python
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=5),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
}
```

Quando `DEBUG=False`, são ativados automaticamente:
- `SESSION_COOKIE_SECURE = True` e `CSRF_COOKIE_SECURE = True`
- `SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')`
- `SECURE_HSTS_SECONDS`, `SECURE_HSTS_INCLUDE_SUBDOMAINS = True`, `SECURE_HSTS_PRELOAD = True`
- `SECURE_CONTENT_TYPE_NOSNIFF = True`

Arquivos estáticos são servidos pelo **WhiteNoise** (`STATIC_ROOT = api/staticfiles`) e uploads (logotipos da oficina e anexos de OS) ficam em `MEDIA_ROOT = api/media`.

---

## Dependências (`api/requirements.txt`)

```text
Django==6.0.8
djangorestframework==3.17.1
djangorestframework_simplejwt==5.5.1
drf-spectacular==0.30.0
django-cors-headers==4.7.0
django-filter==26.2
django-phonenumber-field==8.1.0
phonenumbers==8.13.37
dj-database-url==3.1.2
psycopg==3.2.10
psycopg-binary==3.2.10
gunicorn==26.2.0
whitenoise==6.12.0
PyJWT==2.13.0
PyYAML==6.0.3
```

## Testes Automatizados

```bash
cd api
python manage.py test
```
