import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  IconBan,
  IconCode,
  IconFileInvoice,
  IconFileTypePdf,
  IconLoader2,
  IconRefresh,
} from "@tabler/icons-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/layout/Dialog";
import { FormTextarea } from "@/components/ui/form";
import {
  cancelFiscalDocument,
  downloadFiscalDocumentPdf,
  downloadFiscalDocumentXml,
  emitFiscalDocument,
  FISCAL_DOCUMENT_STATUS_CLASSES,
  FISCAL_DOCUMENT_STATUS_LABELS,
  FISCAL_DOCUMENT_TYPE_LABELS,
  getFiscalDocumentsPaginated,
  syncFiscalDocument,
  type FiscalDocument,
  type FiscalDocumentType,
} from "@/services/fiscal.service";
import { extractApiErrorMessage } from "@/lib/errors";
import { formatCurrency, formatDateTime } from "@/lib/format";

interface FiscalDocumentsCardProps {
  serviceOrderId?: string;
  saleId?: string;
  hasProducts: boolean;
  hasServices: boolean;
  isCancelled: boolean;
}

export function FiscalDocumentsCard({
  serviceOrderId,
  saleId,
  hasProducts,
  hasServices,
  isCancelled,
}: FiscalDocumentsCardProps) {
  const { user } = useAuth();
  const isMechanic = user?.role === "MECHANIC";
  const canCancel = user?.role === "ADMIN" || user?.role === "MANAGER";

  const [documents, setDocuments] = useState<FiscalDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [emittingType, setEmittingType] = useState<FiscalDocumentType | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FiscalDocument | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    if (isMechanic || (!serviceOrderId && !saleId)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await getFiscalDocumentsPaginated({
        page_size: 50,
        service_order: serviceOrderId,
        sale: saleId,
      });
      setDocuments(data.results);
    } catch {
      // Falha silenciosa para não bloquear a tela principal de OS/Venda
    } finally {
      setLoading(false);
    }
  }, [isMechanic, serviceOrderId, saleId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (isMechanic) return null;

  const hasActiveProductDoc = documents.some(
    (doc) =>
      (doc.document_type === "NFE" || doc.document_type === "NFCE") &&
      (doc.status === "AUTHORIZED" || doc.status === "PROCESSING"),
  );
  const hasActiveServiceDoc = documents.some(
    (doc) =>
      doc.document_type === "NFSE" &&
      (doc.status === "AUTHORIZED" || doc.status === "PROCESSING"),
  );

  async function handleEmit(documentType: FiscalDocumentType) {
    setEmittingType(documentType);
    try {
      const created = await emitFiscalDocument({
        document_type: documentType,
        ...(serviceOrderId ? { service_order_id: serviceOrderId } : {}),
        ...(saleId ? { sale_id: saleId } : {}),
      });
      toast.success(
        `${FISCAL_DOCUMENT_TYPE_LABELS[created.document_type]} #${created.number ?? "—"} emitida com sucesso.`,
      );
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, `Não foi possível emitir a ${FISCAL_DOCUMENT_TYPE_LABELS[documentType]}.`));
    } finally {
      setEmittingType(null);
    }
  }

  async function handleSync(doc: FiscalDocument) {
    setSyncingId(doc.id);
    try {
      await syncFiscalDocument(doc.id);
      toast.success("Status da nota atualizado.");
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível consultar o status da nota."));
    } finally {
      setSyncingId(null);
    }
  }

  async function handleOpenPdf(doc: FiscalDocument) {
    try {
      const blob = await downloadFiscalDocumentPdf(doc.id);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível baixar o PDF."));
    }
  }

  async function handleDownloadXml(doc: FiscalDocument) {
    try {
      const blob = await downloadFiscalDocumentXml(doc.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${doc.document_type.toLowerCase()}-${doc.number ?? doc.id}.xml`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5_000);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível baixar o XML."));
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 15) {
      toast.error("A justificativa de cancelamento deve ter no mínimo 15 caracteres.");
      return;
    }
    setCancelling(true);
    try {
      await cancelFiscalDocument(cancelTarget.id, cancelReason.trim());
      toast.success("Documento fiscal cancelado.");
      setCancelTarget(null);
      setCancelReason("");
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível cancelar a nota."));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section className="border-b border-border p-5 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <IconFileInvoice size={18} /> Notas Fiscais
        </h2>

        {!isCancelled && (
          <div className="flex flex-wrap items-center gap-2">
            {hasServices && serviceOrderId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={hasActiveServiceDoc || emittingType !== null}
                loading={emittingType === "NFSE"}
                onClick={() => void handleEmit("NFSE")}
              >
                Emitir NFS-e
              </Button>
            )}
            {hasProducts && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={hasActiveProductDoc || emittingType !== null}
                  loading={emittingType === "NFCE"}
                  onClick={() => void handleEmit("NFCE")}
                >
                  Emitir NFC-e
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={hasActiveProductDoc || emittingType !== null}
                  loading={emittingType === "NFE"}
                  onClick={() => void handleEmit("NFE")}
                >
                  Emitir NF-e
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <IconLoader2 size={15} className="animate-spin" /> Carregando documentos fiscais...
        </div>
      ) : documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma nota fiscal emitida para este lançamento.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-3">Documento</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Chave / Protocolo</th>
                <th className="py-2 pr-3 text-right">Valor</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((doc) => (
                <tr key={doc.id} className="border-b border-border/50 last:border-0">
                  <td className="py-2.5 pr-3 align-top whitespace-nowrap">
                    <div className="flex items-center gap-1.5 font-medium">
                      <span>
                        {FISCAL_DOCUMENT_TYPE_LABELS[doc.document_type]} #{doc.number ?? "—"}
                      </span>
                      {doc.series && (
                        <span className="text-xs text-muted-foreground">Série {doc.series}</span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {doc.issued_at ? formatDateTime(doc.issued_at) : formatDateTime(doc.created_at)}
                      {doc.provider === "MOCK" ? " · Simulador Mock" : ""}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 align-top whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${FISCAL_DOCUMENT_STATUS_CLASSES[doc.status]}`}
                    >
                      {FISCAL_DOCUMENT_STATUS_LABELS[doc.status]}
                    </span>
                    {doc.error_message && (
                      <p className="mt-1 max-w-xs truncate text-xs text-destructive" title={doc.error_message}>
                        {doc.error_message}
                      </p>
                    )}
                    {doc.cancellation_reason && (
                      <p className="mt-1 max-w-xs truncate text-xs text-muted-foreground" title={doc.cancellation_reason}>
                        Motivo: {doc.cancellation_reason}
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 align-top">
                    {doc.access_key ? (
                      <span className="font-mono text-xs text-muted-foreground" title={doc.access_key}>
                        {doc.access_key.slice(0, 12)}...{doc.access_key.slice(-8)}
                      </span>
                    ) : doc.verification_code ? (
                      <span className="font-mono text-xs text-muted-foreground">
                        Cód. {doc.verification_code}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">{doc.protocol ?? "—"}</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-right align-top font-medium whitespace-nowrap">
                    {formatCurrency(doc.total_amount)}
                  </td>
                  <td className="py-2.5 text-right align-top whitespace-nowrap">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => void handleOpenPdf(doc)}
                        title="Visualizar PDF (DANFE/DANFCE/DANFSE)"
                        aria-label="Visualizar PDF"
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                      >
                        <IconFileTypePdf size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadXml(doc)}
                        title="Baixar XML"
                        aria-label="Baixar XML"
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                      >
                        <IconCode size={16} />
                      </button>
                      <button
                        type="button"
                        disabled={syncingId === doc.id}
                        onClick={() => void handleSync(doc)}
                        title="Consultar status"
                        aria-label="Consultar status"
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                      >
                        <IconRefresh size={16} className={syncingId === doc.id ? "animate-spin" : ""} />
                      </button>
                      {canCancel && doc.status === "AUTHORIZED" && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(doc);
                            setCancelReason("");
                          }}
                          title="Cancelar nota fiscal"
                          aria-label="Cancelar nota fiscal"
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <IconBan size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={cancelTarget !== null}
        onClose={() => {
          if (!cancelling) setCancelTarget(null);
        }}
        title={
          cancelTarget
            ? `Cancelar ${FISCAL_DOCUMENT_TYPE_LABELS[cancelTarget.document_type]} #${cancelTarget.number ?? "—"}`
            : "Cancelar nota fiscal"
        }
        onSubmit={() => void handleConfirmCancel()}
        submitLabel="Confirmar cancelamento"
        loading={cancelling}
        destructive
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Informe a justificativa do cancelamento (mínimo de 15 caracteres, exigido pela SEFAZ/Prefeitura).
          </p>
          <FormTextarea
            label="Justificativa"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ex.: Cancelamento por erro nos dados fiscais do item informado..."
          />
        </div>
      </Dialog>
    </section>
  );
}
