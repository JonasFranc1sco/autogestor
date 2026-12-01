import {
  IconBrandUbuntu,
  IconBrandWindows,
  IconCheck,
  IconDeviceDesktop,
  IconDownload,
  IconTerminal2,
} from "@tabler/icons-react";

const WINDOWS_INSTALLER_URL =
  import.meta.env.VITE_DESKTOP_WINDOWS_URL || "/downloads/Autogestor-Setup-x64.exe";
const LINUX_APPIMAGE_URL =
  import.meta.env.VITE_DESKTOP_LINUX_APPIMAGE_URL || "/downloads/Autogestor-Linux-x86_64.AppImage";
const LINUX_RPM_URL =
  import.meta.env.VITE_DESKTOP_LINUX_RPM_URL || "/downloads/Autogestor-Linux-x86_64.rpm";
const LINUX_DEB_URL =
  import.meta.env.VITE_DESKTOP_LINUX_DEB_URL || "/downloads/Autogestor-Linux-amd64.deb";

function detectCurrentOS(): "windows" | "linux" | "other" {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) return "windows";
  if (ua.includes("linux")) return "linux";
  return "other";
}

export function DesktopAppSettings() {
  const currentOS = detectCurrentOS();
  const isRunningInElectron =
    typeof window !== "undefined" &&
    ("electron" in window || navigator.userAgent.toLowerCase().includes("electron"));

  return (
    <section className="max-w-4xl rounded-2xl border border-border bg-surface p-4 sm:p-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <IconDeviceDesktop size={18} /> Aplicativo Desktop
          </h2>
          <p className="text-xs text-muted-foreground">
            Instale o Autogestor diretamente no seu computador Windows ou Linux para acesso rápido via atalho na área de trabalho.
          </p>
        </div>

        {isRunningInElectron && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-500">
            <IconCheck size={14} /> Você já está usando o aplicativo Desktop
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Card Windows */}
        <div
          className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
            currentOS === "windows"
              ? "border-primary/60 bg-primary/5"
              : "border-border/80 bg-background/40"
          }`}
        >
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500">
                <IconBrandWindows size={24} />
              </div>
              {currentOS === "windows" && (
                <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary">
                  Recomendado para seu sistema
                </span>
              )}
            </div>

            <h3 className="text-base font-semibold">Autogestor para Windows</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Compatível com Windows 10 e Windows 11 (64 bits). Cria automaticamente o ícone na Área de Trabalho e no Menu Iniciar.
            </p>

            <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
              <li className="flex items-center gap-2">
                <IconCheck size={14} className="text-emerald-500 shrink-0" />
                Instalador executável (.exe)
              </li>
              <li className="flex items-center gap-2">
                <IconCheck size={14} className="text-emerald-500 shrink-0" />
                Atalho automático na Área de Trabalho
              </li>
              <li className="flex items-center gap-2">
                <IconCheck size={14} className="text-emerald-500 shrink-0" />
                Impressão rápida de Ordens de Serviço
              </li>
            </ul>
          </div>

          <div className="mt-6">
            <a
              href={WINDOWS_INSTALLER_URL}
              download
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <IconDownload size={16} />
              Baixar para Windows (.exe)
            </a>
          </div>
        </div>

        {/* Card Linux */}
        <div
          className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
            currentOS === "linux"
              ? "border-primary/60 bg-primary/5"
              : "border-border/80 bg-background/40"
          }`}
        >
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-500/10 text-orange-500">
                <IconBrandUbuntu size={24} />
              </div>
              {currentOS === "linux" && (
                <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary">
                  Recomendado para seu sistema
                </span>
              )}
            </div>

            <h3 className="text-base font-semibold">Autogestor para Linux</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Compatível com Ubuntu, Debian, Fedora, Linux Mint e demais distribuições Linux (64 bits).
            </p>

            <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
              <li className="flex items-center gap-2">
                <IconCheck size={14} className="text-emerald-500 shrink-0" />
                <strong>AppImage:</strong> executável portátil (universal para qualquer distro)
              </li>
              <li className="flex items-center gap-2">
                <IconCheck size={14} className="text-emerald-500 shrink-0" />
                <strong>Pacote .rpm:</strong> instalação nativa no Fedora / RHEL com atalho no menu
              </li>
              <li className="flex items-center gap-2">
                <IconCheck size={14} className="text-emerald-500 shrink-0" />
                <strong>Pacote .deb:</strong> instalação nativa no Ubuntu / Debian com atalho no menu
              </li>
            </ul>
          </div>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <a
              href={LINUX_APPIMAGE_URL}
              download
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <IconDownload size={16} />
              .AppImage
            </a>
            <a
              href={LINUX_RPM_URL}
              download
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <IconDownload size={16} />
              .rpm (Fedora)
            </a>
            <a
              href={LINUX_DEB_URL}
              download
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <IconDownload size={16} />
              .deb (Ubuntu)
            </a>
          </div>
        </div>
      </div>

      {/* Instruções de geração dos pacotes */}
      <div className="mt-6 rounded-xl border border-border/70 bg-background/40 p-4">
        <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <IconTerminal2 size={15} /> Como gerar ou atualizar os instaladores
        </h4>
        <p className="mt-1 text-xs text-muted-foreground">
          Para compilar os instaladores e disponibilizá-los automaticamente para download nesta página (em <code>public/downloads/</code>), execute na pasta <code>front/</code>:
        </p>
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-border/60 bg-background px-3 py-2 font-mono text-xs">
            <span className="text-muted-foreground"># Gerar Linux (.AppImage e .deb)</span>
            <br />
            pnpm package:linux
          </div>
          <div className="rounded-lg border border-border/60 bg-background px-3 py-2 font-mono text-xs">
            <span className="text-muted-foreground"># Gerar Windows (.exe)</span>
            <br />
            pnpm package:win
          </div>
        </div>
      </div>
    </section>
  );
}
