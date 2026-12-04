import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { IconCheck, IconLoader2, IconX } from "@tabler/icons-react";
import { ReportHeader } from "@/components/finance/ReportHeader";
import { Dialog } from "@/components/layout/Dialog";
import { FormField } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";
import {
  downloadCsv,
  firstDayOfMonthISO,
  getBudgetsReport,
  localDateISO,
  type BudgetsReport,
} from "@/services/finance.service";
import { approveBudget, rejectBudget } from "@/services/budget.service";
import { formatCurrency, formatDate } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";

export default function ReportBudgetsPage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(localDateISO);
  const [data, setData] = useState<BudgetsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getBudgetsReport(dateFrom, dateTo);
      setData(res);
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "Não foi possível carregar o relatório de orçamentos."));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    setPage(1);
    void load();
  }, [load]);

  async function handleApprove(id: string) {
    try {
      await approveBudget(id);
      toast.success("Orçamento aprovado.");
      await load();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "Não foi possível aprovar o orçamento."));
    }
  }

  async function handleReject() {
    if (!rejectTargetId || !rejectionReason.trim()) {
      toast.error("Informe o motivo da recusa.");
      return;
    }
    setSaving(true);
    try {
      await rejectBudget(rejectTargetId, rejectionReason.trim());
      toast.success("Orçamento recusado.");
      setRejectTargetId(null);
      setRejectionReason("");
      await load();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "Não foi possível recusar o orçamento."));
    } finally {
      setSaving(false);
    }
  }

  function handleExport() {
    if (!data) return;
    const rows = [
      "Motivo Recusa;Quantidade;Valor Total",
      ...data.rejection_reasons.map((r) => `${r.reason};${r.count};${r.total_value}`),
    ];
    downloadCsv(`relatorio-orcamentos-${data.period.date_from}-${data.period.date_to}.csv`, rows);
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <ReportHeader
        title="Relatório de Orçamentos"
        subtitle="Aprovados, recusados com motivo e taxa de conversão"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onExportCsv={data ? handleExport : undefined}
      />

      {loading || !data ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando orçamentos...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Emitidos no período</p>
              <p className="mt-1 text-3xl font-bold">{data.summary.total}</p>
              <p className="mt-1 text-xs text-muted-foreground">{data.summary.pending} pendente(s)</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Aprovados</p>
              <p className="mt-1 text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                {data.summary.approved}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Valor: {formatCurrency(data.summary.approved_value)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Recusados</p>
              <p className="mt-1 text-3xl font-bold text-destructive">{data.summary.rejected}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Valor: {formatCurrency(data.summary.rejected_value)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Taxa de conversão</p>
              <p className="mt-1 text-3xl font-bold text-primary">{data.summary.conversion_rate}%</p>
            </div>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="mb-4 font-semibold">Motivos de Recusa</h2>
            {data.rejection_reasons.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum orçamento recusado no período.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Motivo</th>
                    <th className="py-2 text-right">Qtd</th>
                    <th className="py-2 text-right">Valor recusado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rejection_reasons.map((r) => (
                    <tr key={r.reason} className="border-b border-border/50 last:border-0">
                      <td className="py-2 font-medium">{r.reason}</td>
                      <td className="py-2 text-right">{r.count}</td>
                      <td className="py-2 text-right">{formatCurrency(r.total_value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <h2 className="mb-4 font-semibold">Orçamentos do Período</h2>
            {data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum orçamento salvo no período. Salve orçamentos pela aba Orçamento da oficina.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Nº</th>
                    <th className="py-2">Cliente</th>
                    <th className="py-2">Veículo</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Motivo recusa</th>
                    <th className="py-2 text-right">Valor</th>
                    <th className="py-2 text-right">Data</th>
                    <th className="py-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items
                    .slice((page - 1) * pageSize, page * pageSize)
                    .map((item) => (
                      <tr key={item.id} className="border-b border-border/50 last:border-0">
                        <td className="py-2 font-semibold text-primary">#{item.number}</td>
                        <td className="py-2">{item.client_name}</td>
                        <td className="py-2 text-muted-foreground">{item.vehicle_label}</td>
                        <td className="py-2">{item.status_label}</td>
                        <td className="py-2 text-muted-foreground">{item.rejection_reason ?? "—"}</td>
                        <td className="py-2 text-right font-medium">{formatCurrency(item.total_price)}</td>
                        <td className="py-2 text-right text-muted-foreground">
                          {formatDate(item.created_at)}
                        </td>
                        <td className="py-2 text-right">
                          {item.status === "PENDING" && (
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => void handleApprove(item.id)}
                                className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/10"
                                title="Aprovar"
                              >
                                <IconCheck size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectTargetId(item.id);
                                  setRejectionReason("");
                                }}
                                className="rounded-lg p-1.5 text-destructive hover:bg-destructive/10"
                                title="Recusar"
                              >
                                <IconX size={16} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              </div>
              <div className="mt-3">
                <Pagination
                  currentPage={page}
                  totalCount={data.items.length}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  itemLabel="orçamento(s)"
                />
              </div>
              </>
            )}
          </section>
        </div>
      )}

      <Dialog
        open={rejectTargetId !== null}
        onClose={() => setRejectTargetId(null)}
        title="Recusar orçamento"
        onSubmit={() => void handleReject()}
        submitLabel="Confirmar recusa"
        loading={saving}
      >
        <FormField
          label="Motivo da recusa"
          value={rejectionReason}
          onChange={(e) => setRejectionReason(e.target.value)}
          placeholder="Ex.: Preço acima do esperado, prazo, cliente desistiu..."
        />
      </Dialog>
    </main>
  );
}
