import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { IconX } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";

// Controle de modais empilhados: apenas o topo responde a Escape e gerencia o scroll do body.
let dialogSeq = 0;
const openDialogs = new Set<number>();

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  onSubmit?: () => void;
  submitLabel?: string;
  loading?: boolean;
  maxWidth?: string;
  zIndex?: string;
  hideSubmit?: boolean;
  destructive?: boolean;
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  onSubmit,
  submitLabel = "Salvar",
  loading = false,
  maxWidth = "max-w-lg",
  zIndex = "z-50",
  hideSubmit = false,
  destructive = false,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dialogIdRef = useRef(0);
  if (dialogIdRef.current === 0) dialogIdRef.current = ++dialogSeq;

  useEffect(() => {
    if (!open) return;

    const dialogId = dialogIdRef.current;
    openDialogs.add(dialogId);
    const isTop = () => Math.max(...openDialogs) === dialogId;

    if (isTop()) document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && isTop()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        onCloseRef.current();
      }
    }

    document.addEventListener("keydown", handleKeyDown, true);

    const firstFocusable = panelRef.current?.querySelector<HTMLElement>(
      "input, select, textarea, button",
    );
    firstFocusable?.focus();

    return () => {
      openDialogs.delete(dialogId);
      if (openDialogs.size === 0) document.body.style.overflow = "";
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className={`fixed inset-0 ${zIndex} flex items-center justify-center p-2 sm:p-4`}>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity" onClick={onClose} aria-hidden="true" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative ${zIndex} flex max-h-[90dvh] w-full ${maxWidth} flex-col rounded-xl border border-border bg-background p-4 shadow-2xl animate-in fade-in-0 zoom-in-95 duration-150 sm:rounded-2xl sm:p-6`}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-border/40 pb-3 sm:mb-4">
          <h2 className="min-w-0 truncate text-base font-semibold sm:text-lg">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <IconX size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1 pr-1">{children}</div>

        <div className="mt-3 flex shrink-0 flex-wrap justify-end gap-2 border-t border-border/40 pt-3 sm:mt-4 sm:gap-3 sm:pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            {hideSubmit ? "Fechar" : "Cancelar"}
          </Button>
          {!hideSubmit && onSubmit && (
            <Button
              type="button"
              onClick={onSubmit}
              loading={loading}
              variant={destructive ? "destructive" : "default"}
            >
              {submitLabel}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
