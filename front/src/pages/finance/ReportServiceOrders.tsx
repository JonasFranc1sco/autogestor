import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IconClock, IconLoader2 } from "@tabler/icons-react";
import { ReportHeader } from "@/components/finance/ReportHeader";
import {
  downloadCsv,
  firstDayOfMonthISO,
  getServiceOrdersReport,
  localDateISO,
  type ServiceOrdersReport,
} from "@/services/finance.service";
import { formatCurrency } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";

export default function ReportServiceOrdersPage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(localDateISO);
  const [data, setData] = useState<ServiceOrdersReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getServiceOrdersReport(dateFrom, dateTo)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        toast.error(extractApiErrorMessage(err, "Não foi possível carregar o relatório de OS."));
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
      "Indicador;Valor",
      `Total no periodo;${data.counts.total}`,
      `Abertas;${data.counts.open}`,
      `Em execucao;${data.counts.in_progress}`,
      `Aguardando pecas;${data.counts.waiting_parts}`,
      `Aguardando cliente;${data.counts.waiting_client}`,
      `Total em aberto;${data.counts.pending_open}`,
      `Concluidas;${data.counts.done}`,
      `Canceladas;${data.counts.cancelled}`,
      `Tempo medio de fechamento (horas);${data.avg_closing_hours}`,
      `Tempo medio de fechamento (dias);${data.avg_closing_days}`,
      `Faturamento concluidas;${data.revenue_done}`,
    ];
    downloadCsv(`relatorio-os-${data.period.date_from}-${data.period.date_to}.csv`, rows);
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <ReportHeader
        title="Relatório de Ordens de Serviço"
        subtitle="Distribuição por status e tempo médio de fechamento das OS"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onExportCsv={data ? handleExport : undefined}
      />

      {loading || !data ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando relatório de OS...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Total de OS no período</p>
              <p className="mt-1 text-3xl font-bold">{data.counts.total}</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Concluídas</p>
              <p className="mt-1 text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                {data.counts.done}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Faturamento: {formatCurrency(data.revenue_done)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Em aberto / Em execução</p>
              <p className="mt-1 text-3xl font-bold text-primary">
                {data.counts.pending_open + data.counts.in_progress}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {data.counts.in_progress} em execução • {data.counts.pending_open} em aberto
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="flex items-center gap-1.5 text-xs uppercase text-muted-foreground">
                <IconClock size={14} /> Tempo médio de fechamento
              </p>
              <p className="mt-1 text-3xl font-bold">{data.avg_closing_hours}h</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Equivalente a {data.avg_closing_days} dia(s)
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="mb-4 font-semibold">Detalhamento por Status</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: "Abertas", value: data.counts.open },
                { label: "Em execução", value: data.counts.in_progress },
                { label: "Aguard. peças", value: data.counts.waiting_parts },
                { label: "Aguard. cliente", value: data.counts.waiting_client },
                { label: "Concluídas", value: data.counts.done },
                { label: "Canceladas", value: data.counts.cancelled },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-border/60 bg-muted/20 p-4 text-center">
                  <p className="text-xs text-muted-foreground">{item.label}</p>
                  <p className="mt-1 text-2xl font-bold">{item.value}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
