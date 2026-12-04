import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IconLoader2 } from "@tabler/icons-react";
import { ReportHeader } from "@/components/finance/ReportHeader";
import { Pagination } from "@/components/ui/pagination";
import {
  downloadCsv,
  firstDayOfMonthISO,
  getCashFlowReport,
  localDateISO,
  type CashFlowReport,
} from "@/services/finance.service";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";

export default function FinanceCashFlowPage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(localDateISO);
  const [data, setData] = useState<CashFlowReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [dailyPage, setDailyPage] = useState(1);
  const [movPage, setMovPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDailyPage(1);
    setMovPage(1);
    getCashFlowReport(dateFrom, dateTo)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        toast.error(extractApiErrorMessage(err, "Não foi possível carregar o regime de caixa."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dateFrom, dateTo]);

  function handleExport() {
    if (!data) return;
    const rows = [
      "Data;Entradas;Saidas;Saldo do Dia;Saldo Acumulado",
      ...data.daily.map((d) => `${d.date};${d.inflows};${d.outflows};${d.net};${d.accumulated}`),
    ];
    downloadCsv(`regime-caixa-${data.period.date_from}-${data.period.date_to}.csv`, rows);
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <ReportHeader
        title="Regime de Caixa"
        subtitle="Entradas e saídas efetivamente pagas/recebidas por data de liquidação"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onExportCsv={data ? handleExport : undefined}
      />

      {loading || !data ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando fluxo de caixa...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Entradas realizadas</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatCurrency(data.summary.total_inflows)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Saídas realizadas</p>
              <p className="mt-1 text-2xl font-bold text-destructive">
                {formatCurrency(data.summary.total_outflows)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Saldo do período</p>
              <p className="mt-1 text-2xl font-bold text-primary">
                {formatCurrency(data.summary.net_cash_flow)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Pendências em aberto</p>
              <p className="mt-1 text-sm">
                A receber:{" "}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(data.summary.pending_receivables)}
                </strong>
              </p>
              <p className="text-sm">
                A pagar:{" "}
                <strong className="text-destructive">
                  {formatCurrency(data.summary.pending_payables)}
                </strong>
                {Number(data.summary.overdue_payables) > 0 && (
                  <span className="ml-1 text-xs text-destructive">
                    ({formatCurrency(data.summary.overdue_payables)} vencido)
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="mb-4 font-semibold">Fluxo Diário</h2>
              {data.daily.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma movimentação no período.</p>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[440px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                        <th className="py-2">Data</th>
                        <th className="py-2 text-right">Entradas</th>
                        <th className="py-2 text-right">Saídas</th>
                        <th className="py-2 text-right">Saldo</th>
                        <th className="py-2 text-right">Acumulado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.daily
                        .slice((dailyPage - 1) * pageSize, dailyPage * pageSize)
                        .map((d) => (
                          <tr key={d.date} className="border-b border-border/50 last:border-0">
                            <td className="py-2 font-medium">{formatDate(d.date)}</td>
                            <td className="py-2 text-right text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(d.inflows)}
                            </td>
                            <td className="py-2 text-right text-destructive">
                              {formatCurrency(d.outflows)}
                            </td>
                            <td className="py-2 text-right font-medium">{formatCurrency(d.net)}</td>
                            <td className="py-2 text-right font-semibold">
                              {formatCurrency(d.accumulated)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  </div>
                  <div className="mt-3">
                    <Pagination
                      currentPage={dailyPage}
                      totalCount={data.daily.length}
                      pageSize={pageSize}
                      onPageChange={setDailyPage}
                      itemLabel="dia(s)"
                    />
                  </div>
                </>
              )}
            </section>

            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="mb-4 font-semibold">Extrato de Movimentações</h2>
              {data.movements.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sem movimentações registradas.</p>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                        <th className="py-2">Data</th>
                        <th className="py-2">Descrição</th>
                        <th className="py-2 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.movements
                        .slice((movPage - 1) * pageSize, movPage * pageSize)
                        .map((m, idx) => (
                          <tr key={`${m.date}-${idx}`} className="border-b border-border/50 last:border-0">
                            <td className="py-2 text-xs text-muted-foreground">
                              {formatDateTime(m.date)}
                            </td>
                            <td className="py-2">
                              <div className="font-medium">{m.description}</div>
                              <div className="text-xs text-muted-foreground">{m.category}</div>
                            </td>
                            <td
                              className={`py-2 text-right font-semibold ${
                                m.type === "INFLOW"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-destructive"
                              }`}
                            >
                              {m.type === "INFLOW" ? "+" : "-"}
                              {formatCurrency(m.amount)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  </div>
                  <div className="mt-3">
                    <Pagination
                      currentPage={movPage}
                      totalCount={data.movements.length}
                      pageSize={pageSize}
                      onPageChange={setMovPage}
                      itemLabel="movimentação(ões)"
                    />
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
