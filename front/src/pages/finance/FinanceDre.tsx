import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IconLoader2 } from "@tabler/icons-react";
import { ReportHeader } from "@/components/finance/ReportHeader";
import {
  downloadCsv,
  firstDayOfMonthISO,
  getDreReport,
  localDateISO,
  type DreReport,
} from "@/services/finance.service";
import { formatCurrency } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";

export default function FinanceDrePage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(localDateISO);
  const [data, setData] = useState<DreReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDreReport(dateFrom, dateTo)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        toast.error(extractApiErrorMessage(err, "Não foi possível carregar o demonstrativo."));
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
      "Linha;Valor;Percentual",
      `Receita bruta servicos;${data.revenue.gross_services};`,
      `Receita bruta produtos;${data.revenue.gross_products};`,
      `Outras receitas (contas a receber);${data.revenue.other_receivables};`,
      `Faturamento bruto;${data.revenue.gross_total};100.00%`,
      `Descontos aplicados;-${data.revenue.discounts_total};`,
      `Taxas de maquininha;-${data.revenue.machine_fees_total};`,
      `Faturamento liquido;${data.revenue.net_revenue};`,
      ...data.operating_costs.map((c) => `${c.label};-${c.amount};${c.percentage}%`),
      `Total custos operacionais;-${data.total_operating_costs};${data.total_operating_costs_pct}%`,
      `Resultado liquido;${data.net_profit};${data.net_margin_pct}%`,
    ];
    downloadCsv(`dre-${data.period.date_from}-${data.period.date_to}.csv`, rows);
  }

  const netProfitNum = Number(data?.net_profit ?? 0);

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <ReportHeader
        title="Demonstrativo Gerencial (DRE)"
        subtitle="Faturamento bruto, descontos, taxas, percentual dos custos operacionais e resultado líquido"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onExportCsv={data ? handleExport : undefined}
      />

      {loading || !data ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando demonstrativo...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Faturamento bruto</p>
              <p className="mt-1 text-2xl font-bold">{formatCurrency(data.revenue.gross_total)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Serviços {formatCurrency(data.revenue.gross_services)} • Produtos{" "}
                {formatCurrency(data.revenue.gross_products)}
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Faturamento líquido</p>
              <p className="mt-1 text-2xl font-bold text-primary">
                {formatCurrency(data.revenue.net_revenue)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Desc. {formatCurrency(data.revenue.discounts_total)} • Taxas{" "}
                {formatCurrency(data.revenue.machine_fees_total)}
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Custos operacionais</p>
              <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
                {formatCurrency(data.total_operating_costs)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {data.total_operating_costs_pct}% do faturamento bruto
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Resultado líquido</p>
              <p
                className={`mt-1 text-2xl font-bold ${
                  netProfitNum >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-destructive"
                }`}
              >
                {formatCurrency(data.net_profit)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Margem líquida: {data.net_margin_pct}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-2xl border border-border bg-surface p-5 lg:col-span-7">
              <h2 className="mb-4 font-semibold">Estrutura do Demonstrativo (DRE)</h2>
              <div className="divide-y divide-border/60 text-sm">
                <div className="flex justify-between py-2.5">
                  <span className="font-medium">(+) Faturamento Bruto (Serviços + Produtos)</span>
                  <span className="font-semibold">{formatCurrency(data.revenue.gross_total)}</span>
                </div>
                <div className="flex justify-between py-2 text-muted-foreground">
                  <span className="pl-4">Serviços</span>
                  <span>{formatCurrency(data.revenue.gross_services)}</span>
                </div>
                <div className="flex justify-between py-2 text-muted-foreground">
                  <span className="pl-4">Produtos (OS + Vendas)</span>
                  <span>{formatCurrency(data.revenue.gross_products)}</span>
                </div>
                {Number(data.revenue.other_receivables) > 0 && (
                  <div className="flex justify-between py-2 text-muted-foreground">
                    <span className="pl-4">Outras receitas (Contas a receber)</span>
                    <span>{formatCurrency(data.revenue.other_receivables)}</span>
                  </div>
                )}
                <div className="flex justify-between py-2.5 text-destructive">
                  <span>(-) Descontos aplicados</span>
                  <span>-{formatCurrency(data.revenue.discounts_total)}</span>
                </div>
                <div className="flex justify-between py-2.5 text-destructive">
                  <span>(-) Taxas de maquininha</span>
                  <span>-{formatCurrency(data.revenue.machine_fees_total)}</span>
                </div>
                <div className="flex justify-between bg-muted/20 px-2 py-2.5 font-semibold">
                  <span>(=) Faturamento Líquido</span>
                  <span>{formatCurrency(data.revenue.net_revenue)}</span>
                </div>
                {data.operating_costs.map((cost) => (
                  <div key={cost.key} className="flex justify-between py-2.5">
                    <span>
                      (-) {cost.label}{" "}
                      <span className="text-xs text-muted-foreground">({cost.percentage}%)</span>
                    </span>
                    <span className="text-destructive">-{formatCurrency(cost.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between bg-primary/5 px-2 py-3 text-base font-bold">
                  <span>(=) Resultado Líquido</span>
                  <span
                    className={
                      netProfitNum >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive"
                    }
                  >
                    {formatCurrency(data.net_profit)} ({data.net_margin_pct}%)
                  </span>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-surface p-5 lg:col-span-5">
              <h2 className="mb-4 font-semibold">% dos Custos Operacionais</h2>
              <div className="space-y-4">
                {data.operating_costs.map((cost) => {
                  const pct = Math.min(100, Math.max(0, Number(cost.percentage) || 0));
                  return (
                    <div key={cost.key}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-medium">{cost.label}</span>
                        <span className="text-muted-foreground">
                          {formatCurrency(cost.amount)} ({cost.percentage}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 space-y-3">
                <div className="rounded-xl border border-border/70 bg-muted/20 p-4 text-sm">
                  <p className="mb-2 font-semibold">Contas a pagar no período (Competência)</p>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Total lançado (fixas + vencimento)</span>
                    <span className="font-medium text-foreground">
                      {formatCurrency(data.entries_summary.payables_total)}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                    <span>Já pago</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(data.entries_summary.payables_paid)}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                    <span>Pendente</span>
                    <span className="text-amber-600 dark:text-amber-400">
                      {formatCurrency(data.entries_summary.payables_pending)}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-border/70 bg-muted/20 p-4 text-sm">
                  <p className="mb-2 font-semibold">Recebimento efetivo (Caixa)</p>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Bruto recebido no período</span>
                    <span>{formatCurrency(data.revenue.cash_received_gross)}</span>
                  </div>
                  <div className="mt-1 flex justify-between font-medium text-emerald-600 dark:text-emerald-400">
                    <span>Líquido recebido (pós taxas)</span>
                    <span>{formatCurrency(data.revenue.cash_received_net)}</span>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
