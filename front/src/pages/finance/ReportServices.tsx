import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IconLoader2 } from "@tabler/icons-react";
import { ReportHeader } from "@/components/finance/ReportHeader";
import { Pagination } from "@/components/ui/pagination";
import {
  downloadCsv,
  firstDayOfMonthISO,
  getServicesReport,
  localDateISO,
  type ServicesReport,
} from "@/services/finance.service";
import { formatCurrency } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";

export default function ReportServicesPage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(localDateISO);
  const [data, setData] = useState<ServicesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [mechPage, setMechPage] = useState(1);
  const [outPage, setOutPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setMechPage(1);
    setOutPage(1);
    getServicesReport(dateFrom, dateTo)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        toast.error(extractApiErrorMessage(err, "Não foi possível carregar o relatório de serviços."));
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
      "Tecnico;OS;Servicos;Faturamento;Comissao Media %;Comissao Total",
      ...data.commissions_by_mechanic.map(
        (m) =>
          `${m.mechanic_name};${m.orders_count};${m.services_count};${m.revenue};${m.avg_commission_pct}%;${m.commission_total}`,
      ),
    ];
    downloadCsv(`relatorio-servicos-${data.period.date_from}-${data.period.date_to}.csv`, rows);
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <ReportHeader
        title="Serviços, Comissões e Terceirizados"
        subtitle="Faturamento por categoria, comissão por técnico e serviços terceirizados"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onExportCsv={data ? handleExport : undefined}
      />

      {loading || !data ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando serviços...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="mb-4 font-semibold">Por Categoria</h2>
              {data.by_category.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum serviço executado no período.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[340px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2">Categoria</th>
                      <th className="py-2 text-right">Qtd</th>
                      <th className="py-2 text-right">Faturamento</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_category.map((c) => (
                      <tr key={c.category} className="border-b border-border/50 last:border-0">
                        <td className="py-2 font-medium">{c.category}</td>
                        <td className="py-2 text-right">{c.quantity}</td>
                        <td className="py-2 text-right font-semibold">{formatCurrency(c.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="mb-4 font-semibold">Comissão por Técnico</h2>
              {data.commissions_by_mechanic.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhuma comissão apurada no período. Configure a % de comissão em Funcionários ou Serviços.
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[440px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2">Técnico</th>
                      <th className="py-2 text-right">OS</th>
                      <th className="py-2 text-right">Faturamento</th>
                      <th className="py-2 text-right">%</th>
                      <th className="py-2 text-right">Comissão</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.commissions_by_mechanic
                      .slice((mechPage - 1) * pageSize, mechPage * pageSize)
                      .map((m) => (
                        <tr key={m.mechanic_id} className="border-b border-border/50 last:border-0">
                          <td className="py-2 font-medium">{m.mechanic_name}</td>
                          <td className="py-2 text-right">{m.orders_count}</td>
                          <td className="py-2 text-right">{formatCurrency(m.revenue)}</td>
                          <td className="py-2 text-right text-muted-foreground">{m.avg_commission_pct}%</td>
                          <td className="py-2 text-right font-semibold text-primary">
                            {formatCurrency(m.commission_total)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                </div>
                <div className="mt-3">
                  <Pagination
                    currentPage={mechPage}
                    totalCount={data.commissions_by_mechanic.length}
                    pageSize={pageSize}
                    onPageChange={setMechPage}
                    itemLabel="técnico(s)"
                  />
                </div>
                </>
              )}
            </section>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Serviços Terceirizados ({data.outsourced.count})</h2>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span>
                  Receita: <strong>{formatCurrency(data.outsourced.revenue)}</strong>
                </span>
                <span>
                  Custo: <strong className="text-destructive">{formatCurrency(data.outsourced.cost)}</strong>
                </span>
                <span>
                  Margem:{" "}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(data.outsourced.margin)}
                  </strong>
                </span>
              </div>
            </div>

            {data.outsourced.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum serviço terceirizado executado no período.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">OS</th>
                    <th className="py-2">Serviço</th>
                    <th className="py-2">Categoria</th>
                    <th className="py-2 text-right">Receita</th>
                    <th className="py-2 text-right">Custo terceirizado</th>
                    <th className="py-2 text-right">Margem</th>
                  </tr>
                </thead>
                <tbody>
                  {data.outsourced.items
                    .slice((outPage - 1) * pageSize, outPage * pageSize)
                    .map((item, idx) => (
                      <tr key={`${item.order_number}-${idx}`} className="border-b border-border/50 last:border-0">
                        <td className="py-2 font-semibold text-primary">#{item.order_number}</td>
                        <td className="py-2 font-medium">{item.service_name}</td>
                        <td className="py-2 text-muted-foreground">{item.category}</td>
                        <td className="py-2 text-right">{formatCurrency(item.revenue)}</td>
                        <td className="py-2 text-right text-destructive">
                          {formatCurrency(item.outsourced_cost)}
                        </td>
                        <td className="py-2 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(item.margin)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              </div>
              <div className="mt-3">
                <Pagination
                  currentPage={outPage}
                  totalCount={data.outsourced.items.length}
                  pageSize={pageSize}
                  onPageChange={setOutPage}
                  itemLabel="serviço(s)"
                />
              </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
