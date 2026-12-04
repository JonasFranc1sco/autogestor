import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  IconBan,
  IconCode,
  IconFileInvoice,
  IconFileTypePdf,
  IconLoader2,
  IconRefresh,
  IconSettings,
} from "@tabler/icons-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Dialog } from "@/components/layout/Dialog";
import { Button } from "@/components/ui/button";
import { FormField, FormSelect, FormTextarea } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";
import {
  cancelFiscalDocument,
  downloadFiscalDocumentPdf,
  downloadFiscalDocumentXml,
  FISCAL_DOCUMENT_STATUS_CLASSES,
  FISCAL_DOCUMENT_STATUS_LABELS,
  FISCAL_DOCUMENT_TYPE_LABELS,
  getFiscalDocumentsPaginated,
  getFiscalDocumentsSummary,
  syncFiscalDocument,
  type FiscalDocument,
  type FiscalDocumentsSummary,
  type FiscalDocumentStatus,
  type FiscalDocumentType,
} from "@/services/fiscal.service";
import { isInvalidPageError } from "@/services/pagination";
import { extractApiErrorMessage } from "@/lib/errors";
import { formatCurrency, formatDateTime } from "@/lib/format";

export default function FinanceFiscalDocumentsPage() {
  const [documents, setDocuments] = useState<FiscalDocument[]>([]);
  const [summary, setSummary] = useState<FiscalDocumentsSummary | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [docType, setDocType] = useState<FiscalDocumentType | "">("");
  const [statusFilter, setStatusFilter] = useState<FiscalDocumentStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FiscalDocument | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const requestIdRef = useRef(0);

  useEffect(() => {
    if (search === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const filters = {
        search: debouncedSearch || undefined,
        document_type: docType || undefined,
        status: statusFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      };
      const [pageData, summaryData] = await Promise.all([
        getFiscalDocumentsPaginated({ page, ...filters }),
        getFiscalDocumentsSummary(filters),
      ]);
      if (requestId !== requestIdRef.current) return;
      setDocuments(pageData.results);
      setTotalCount(pageData.count);
      setSummary(summaryData);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (page > 1 && isInvalidPageError(error)) {
        setPage((curr) => Math.max(1, curr - 1));
        return;
      }
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar as notas fiscais."));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, docType, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleOpenPdf(doc: FiscalDocument) {
    try {
      const blob = await downloadFiscalDocumentPdf(doc.id);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível abrir o PDF."));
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

  async function handleSync(doc: FiscalDocument) {
    setSyncingId(doc.id);
    try {
      await syncFiscalDocument(doc.id);
      toast.success("Status atualizado.");
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível sincronizar a nota."));
    } finally {
      setSyncingId(null);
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
    <PageLayout
      title="Notas Fiscais"
      searchPlaceholder="Buscar por número, chave, protocolo ou cliente..."
      searchValue={search}
      onSearchChange={setSearch}
    >
      {/* KPIs */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Autorizado</p>
          <p className="mt-1 text-xl font-bold text-primary">
            {formatCurrency(summary?.total_authorized_amount ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {summary?.status_counts.AUTHORIZED ?? 0} nota(s) autorizada(s)
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted-foreground">NF-e (Modelo 55)</p>
          <p className="mt-1 text-xl font-bold">
            {formatCurrency(summary?.by_type.NFE.total ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {summary?.by_type.NFE.count ?? 0} emitida(s)
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted-foreground">NFC-e (Modelo 65)</p>
          <p className="mt-1 text-xl font-bold">
            {formatCurrency(summary?.by_type.NFCE.total ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {summary?.by_type.NFCE.count ?? 0} emitida(s)
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted-foreground">NFS-e (Serviços)</p>
          <p className="mt-1 text-xl font-bold">
            {formatCurrency(summary?.by_type.NFSE.total ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {summary?.by_type.NFSE.count ?? 0} emitida(s)
          </p>
        </div>
      </div>

      {/* FILTROS */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="grid w-full flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FormSelect
            label="Tipo de documento"
            value={docType}
            onChange={(e) => {
              setDocType(e.target.value as FiscalDocumentType | "");
              setPage(1);
            }}
          >
            <option value="">Todos os tipos</option>
            <option value="NFE">NF-e (Produtos)</option>
            <option value="NFCE">NFC-e (Consumidor)</option>
            <option value="NFSE">NFS-e (Serviços)</option>
          </FormSelect>

          <FormSelect
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as FiscalDocumentStatus | "");
              setPage(1);
            }}
          >
            <option value="">Todos os status</option>
            <option value="AUTHORIZED">Autorizada</option>
            <option value="PROCESSING">Processando</option>
            <option value="REJECTED">Rejeitada</option>
            <option value="CANCELLED">Cancelada</option>
          </FormSelect>

          <FormField
            label="Data inicial"
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="h-10 [&_input]:h-full"
          />

          <FormField
            label="Data final"
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="h-10 [&_input]:h-full"
          />
        </div>

        <div className="flex items-center gap-2">
          {(docType || statusFilter || dateFrom || dateTo) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-10"
              onClick={() => {
                setDocType("");
                setStatusFilter("");
                setDateFrom("");
                setDateTo("");
                setPage(1);
              }}
            >
              Limpar filtros
            </Button>
          )}
          <Link
            to="/financeiro/configuracoes"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            <IconSettings size={16} /> Config. Fiscal
          </Link>
        </div>
      </div>

      {/* TABELA */}
      <div className="rounded-2xl border border-border bg-surface">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-muted-foreground">
            <IconLoader2 size={18} className="animate-spin" /> Carregando notas fiscais...
          </div>
        ) : documents.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            <IconFileInvoice size={28} className="mx-auto mb-2 opacity-40" />
            <p>Nenhuma nota fiscal encontrada para os filtros selecionados.</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="px-4 py-3">Documento</th>
                    <th className="px-4 py-3">Origem</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Emissão</th>
                    <th className="px-4 py-3 text-right">Valor</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc) => (
                    <tr key={doc.id} className="border-b border-border/50 last:border-0 hover:bg-foreground/[0.02]">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium">
                          {FISCAL_DOCUMENT_TYPE_LABELS[doc.document_type]} #{doc.number ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Série {doc.series ?? "—"} · {doc.provider === "MOCK" ? "Mock" : doc.provider}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {doc.service_order && doc.service_order_number ? (
                          <Link
                            to={`/os/${doc.service_order}`}
                            className="font-medium text-primary hover:underline"
                          >
                            OS #{doc.service_order_number}
                          </Link>
                        ) : doc.sale && doc.sale_number ? (
                          <Link
                            to={`/vendas/${doc.sale}`}
                            className="font-medium text-primary hover:underline"
                          >
                            Venda #{doc.sale_number}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3">{doc.client_name ?? "Consumidor Final"}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${FISCAL_DOCUMENT_STATUS_CLASSES[doc.status]}`}
                        >
                          {FISCAL_DOCUMENT_STATUS_LABELS[doc.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {formatDateTime(doc.issued_at ?? doc.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium whitespace-nowrap">
                        {formatCurrency(doc.total_amount)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void handleOpenPdf(doc)}
                            title="Visualizar PDF"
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
                          {doc.status === "AUTHORIZED" && (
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
            <Pagination
              currentPage={page}
              totalCount={totalCount}
              onPageChange={setPage}
              itemLabel="nota(s) fiscal(is)"
            />
          </>
        )}
      </div>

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
            Informe a justificativa do cancelamento (mínimo de 15 caracteres).
          </p>
          <FormTextarea
            label="Justificativa"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ex.: Cancelamento por erro nos dados fiscais do item informado..."
          />
        </div>
      </Dialog>
    </PageLayout>
  );
}
