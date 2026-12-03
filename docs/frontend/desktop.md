# Frontend — Aplicativo Desktop (Electron)

O Autogestor pode ser empacotado e distribuído como aplicativo desktop nativo para **Windows** (`.exe` NSIS) e **Linux** (`.AppImage`, `.rpm`, `.deb`), compartilhando o mesmo código React da aplicação web.

---

## Arquitetura Electron

- **`front/electron/main.ts`:**
  - Cria a `BrowserWindow` com dimensões iniciais `1280×800` e limites mínimos **`minWidth: 360` e `minHeight: 500`** (garantindo redimensionamento limpo até o formato compacto/mobile).
  - Menu superior oculto (`autoHideMenuBar: true`) e links externos abertos no navegador padrão via `shell.openExternal`.
  - Em desenvolvimento carrega `ELECTRON_RENDERER_URL`; empacotado carrega `out/renderer/index.html`.
- **`front/electron/preload.ts`:**
  - Expõe `window.electron = { platform: process.platform }` via `contextBridge` (usado na aba **Configurações → Aplicativo** para indicar quando o usuário já está rodando no app desktop).
- **Roteamento (`src/App.tsx`):**
  - Detecta `window.location.protocol === "file:"` e ativa `HashRouter` automaticamente no app empacotado.

---

## Empacotamento (`front/electron-builder.yml`)

```yaml
appId: com.autogestor.app
productName: Autogestor
directories:
  buildResources: public
  output: release
files:
  - "out/**/*"
  - "!out/renderer/downloads{,/**/*}"
  - "!node_modules/**/*"
  - "package.json"
```

### Decisões importantes de empacotamento
1. **Saída isolada em `front/release/`:** evita que `vite`/`electron-vite` copie recursivamente instaladores antigos de `public/downloads/` para dentro de novos builds (a pasta `release/` é ignorada em `.gitignore` e `.dockerignore`).
2. **Exclusão de `node_modules/` no `app.asar`:** como `out/main`, `out/preload` e `out/renderer` já são bundlados pelo Vite e não importam dependências de terceiros em runtime, excluir `!node_modules/**/*` reduz o `app.asar` de ~186 MB para **~2,6 MB**.
3. **Publicação segura (`front/scripts/publish-downloads.mjs`):** executado automaticamente ao fim dos scripts `package:*`, copia **apenas os instaladores finais** (`.exe`, `.AppImage`, `.deb`, `.rpm`) de `release/` para `public/downloads/`, ignorando arquivos temporários (`__uninstaller`, `.nsis.7z`, `win-unpacked/`) e rejeitando qualquer `.exe` suspeito/incompleto com menos de `5 MB`.

---

## Artefatos Gerados

| Plataforma | Target | Arquivo publicado em `front/public/downloads/` |
|------------|--------|------------------------------------------------|
| Windows (x64) | `nsis` (assistido, permite escolher pasta, cria atalho na Área de Trabalho e Menu Iniciar) | `Autogestor-Setup-x64.exe` |
| Linux (x64) | `AppImage` | `Autogestor-Linux-x86_64.AppImage` |
| Linux (x64) | `rpm` (Fedora / RHEL) | `Autogestor-Linux-x86_64.rpm` |
| Linux (x64) | `deb` (Ubuntu / Debian) | `Autogestor-Linux-amd64.deb` |

---

## Como Gerar os Instaladores

### 1. Definir a URL da API de produção (quando aplicável)
Por padrão, `VITE_API_URL` aponta para `http://localhost:8000`. Para gerar instaladores apontando para uma VPS/domínio:

```bash
VITE_API_URL=https://api.seudominio.com.br pnpm package:all
```

### 2. Comandos na pasta `front/`

```bash
# Linux (.AppImage, .rpm e .deb)
pnpm package:linux

# Windows (.exe NSIS)
pnpm package:win

# Ambos
pnpm package:all
```

### Requisitos para gerar `.exe` no Linux / WSL
O `electron-builder` compila o instalador NSIS em duas etapas e precisa executar o gerador intermediário do desinstalador via **Wine** quando compilado no Linux/WSL:
- **Fedora / WSL Fedora:** `sudo dnf install -y wine`
- **Ubuntu / Debian:** `sudo apt install -y wine`
- **No Windows nativo (PowerShell/CMD):** nenhuma dependência extra é necessária.

> **Atenção:** sem Wine funcional no Linux, o `electron-builder` falha na etapa 1 e não produz o instalador final. O script `publish-downloads.mjs` impede que stubs incompletos sejam copiados para `public/downloads/`.

---

## Distribuição na Interface Web

1. Os arquivos copiados para `front/public/downloads/` ficam disponíveis imediatamente na aba **Configurações → Aplicativo** em desenvolvimento (`pnpm dev:web`).
2. Em **Docker**, após gerar ou atualizar os instaladores em `front/public/downloads/`, reconstrua o container do frontend (`docker compose up -d --build`) para que o `pnpm build:web` os inclua na imagem Nginx (servidos em `/downloads/*`).
3. Alternativamente, é possível hospedar os instaladores em um CDN/GitHub Releases configurando as variáveis `VITE_DESKTOP_WINDOWS_URL`, `VITE_DESKTOP_LINUX_APPIMAGE_URL`, `VITE_DESKTOP_LINUX_RPM_URL` e `VITE_DESKTOP_LINUX_DEB_URL`.
