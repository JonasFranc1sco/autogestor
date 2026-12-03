# Frontend — Configuração

---

## Vite Web (`front/vite.config.ts`)

- Plugins: `@vitejs/plugin-react` e `@tailwindcss/vite`.
- Alias `@` apontando para `./src`.
- Gera build de produção web em `front/dist/` (`pnpm build:web`), copiando `public/` (incluindo `public/downloads/` com os instaladores desktop, quando gerados).

---

## Electron Vite (`front/electron.vite.config.ts`)

Configura os três alvos do aplicativo desktop em `front/out/`:
- **`main`:** `electron/main.ts` → `out/main/index.js`
- **`preload`:** `electron/preload.ts` → `out/preload/index.mjs`
- **`renderer`:** `index.html` + React/Tailwind → `out/renderer/` (com plugin `exclude-desktop-downloads` que remove `out/renderer/downloads` para evitar cópia recursiva de instaladores dentro do próprio app desktop).

---

## TypeScript

- `tsconfig.json` referencia `tsconfig.app.json` (código React) e `tsconfig.node.json` (configs Vite/Electron).
- `strict: true`, `jsx: react-jsx`, `module: ESNext`.

---

## HTML e Tema (`front/index.html` e `front/src/index.css`)

- `index.html`:
  - `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />`
  - `<meta name="theme-color">` para esquemas claro (`#fafafa`) e escuro (`#18191e`).
  - Script inline antes do React montar para aplicar `.dark` imediatamente a partir do `localStorage` ou `prefers-color-scheme`, evitando flash de tema errado.
- `index.css`:
  - Tailwind CSS v4 + `tw-animate-css` + `shadcn/tailwind.css` + fonte `@fontsource-variable/geist`.
  - Tokens de cor em espaço `oklch` (claro e escuro), animações, `.sidebar-scroll`, `overscroll-behavior-y: none` e `touch-action: manipulation`.

---

## Nginx de Produção (`front/nginx.conf`)

- Serve a SPA em `/usr/share/nginx/html` com fallback `try_files $uri $uri/ /index.html;`.
- Bloco dedicado `location /downloads/ { try_files $uri =404; }` para retornar 404 real caso um instalador desktop ainda não tenha sido gerado (em vez de devolver `index.html`).
- Cache imutável de 1 ano em `/assets` e compressão Gzip.
- Headers de segurança HTTP: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy` e `Content-Security-Policy`.

---

## Playwright E2E (`front/playwright.config.ts`)

Suíte em `front/e2e/` cobrindo autenticação, cadastros e paginação, lookups (CEP/placa), busca e atalhos, ordens de serviço, orçamento e operação (agenda, estoque, caixa, relatórios, tema).

```bash
cd front
pnpm test:e2e
```

---

## Scripts (`front/package.json`)

| Comando | Descrição |
|---------|-----------|
| `pnpm dev` | Modo desenvolvimento Electron (`electron-vite dev`) |
| `pnpm dev:web` | Dev server web (`vite` em `http://localhost:5173`) |
| `pnpm build` | `tsc -b && electron-vite build` (saída em `out/`) |
| `pnpm build:web` | `tsc -b && vite build` (saída em `dist/`) |
| `pnpm package:linux` | Compila e empacota `.AppImage`, `.rpm`, `.deb` + publica em `public/downloads/` |
| `pnpm package:win` | Compila e empacota `.exe` (NSIS) + publica em `public/downloads/` |
| `pnpm package:all` | Gera pacotes Linux e Windows + publica em `public/downloads/` |
| `pnpm preview` | Preview do build Electron |
| `pnpm preview:web` | Preview do build web |
| `pnpm lint` | Executa `oxlint` |
| `pnpm test:e2e` | Executa testes Playwright |
