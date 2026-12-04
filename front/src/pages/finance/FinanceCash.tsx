import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IconCreditCard, IconLoader2, IconQrcode } from "@tabler/icons-react";
import { ReportHeader } from "@/components/finance/ReportHeader";
import { Button } from "@/components/ui/button";
import {
  downloadCsv,
  firstDayOfMonthISO,
  getCashSummaryReport,
  localDateISO,
  type CashSummaryReport,
} from "@/services/finance.service";
import { formatCurrency } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";

export default function FinanceCashPage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(localDateISO);
  const [data, setData] = useState<CashSummaryReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getCashSummaryReport(dateFrom, dateTo)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        toast.error(extractApiErrorMessage(err, "Não foi possível carregar o caixa."));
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
      "Forma;Produtos;Servicos;Bruto;Taxas;Liquido;Qtd",
      ...data.methods.map(
        (m) =>
          `${m.label};${m.products_total};${m.services_total};${m.gross_total};${m.fees_total};${m.net_total};${m.count}`,
      ),
      "",
      "Maquininha;Produtos;Servicos;Bruto;Taxas;Liquido;Qtd",
      ...data.by_machine.map(
        (m) =>
          `${m.machine_name};${m.products_total};${m.services_total};${m.gross_total};${m.fees_total};${m.net_total};${m.count}`,
      ),
      "",
      "Conta PIX;Chave;Produtos;Servicos;Total;Qtd",
      ...data.by_pix_account.map(
        (p) =>
          `${p.pix_account_name};${p.pix_key};${p.products_total};${p.services_total};${p.total};${p.count}`,
      ),
    ];
    downloadCsv(`caixa-${data.period.date_from}-${data.period.date_to}.csv`, rows);
  }

  function setToday() {
    const today = localDateISO();
    setDateFrom(today);
    setDateTo(today);
  }

  function setCurrentMonth() {
    setDateFrom(firstDayOfMonthISO());
    setDateTo(localDateISO());
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <ReportHeader
        title="Caixa Financeiro"
        subtitle="Total de produtos e serviços separados por forma de pagamento, maquininha e conta PIX"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onExportCsv={data ? handleExport : undefined}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={setToday}>
          Fechamento de hoje
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={setCurrentMonth}>
          Mês atual
        </Button>
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando caixa...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Faturamento bruto recebido</p>
              <p className="mt-1 text-2xl font-bold">{formatCurrency(data.summary.gross_revenue)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {data.summary.payments_count} pagamento(s) no período
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Produtos vs Serviços</p>
              <p className="mt-1 text-lg font-semibold">
                Produtos: {formatCurrency(data.summary.products_total)}
              </p>
              <p className="text-sm text-muted-foreground">
                Serviços: {formatCurrency(data.summary.services_total)}
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Líquido / Descontos / Taxas</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatCurrency(data.summary.net_revenue)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Descontos: {formatCurrency(data.summary.discounts_total)} • Taxas maquininha:{" "}
                {formatCurrency(data.summary.fees_total)}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <h2 className="mb-4 font-semibold">Por Forma de Pagamento (Produtos vs Serviços)</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2">Forma</th>
                  <th className="py-2 text-right">Qtd</th>
                  <th className="py-2 text-right">Produtos</th>
                  <th className="py-2 text-right">Serviços</th>
                  <th className="py-2 text-right">Bruto</th>
                  <th className="py-2 text-right">Taxas</th>
                  <th className="py-2 text-right">Líquido</th>
                </tr>
              </thead>
              <tbody>
                {data.methods.map((m) => (
                  <tr key={m.method} className="border-b border-border/50 last:border-0">
                    <td className="py-2.5 font-medium">{m.label}</td>
                    <td className="py-2.5 text-right text-muted-foreground">{m.count}</td>
                    <td className="py-2.5 text-right">{formatCurrency(m.products_total)}</td>
                    <td className="py-2.5 text-right">{formatCurrency(m.services_total)}</td>
                    <td className="py-2.5 text-right font-medium">{formatCurrency(m.gross_total)}</td>
                    <td className="py-2.5 text-right text-destructive">
                      {formatCurrency(m.fees_total)}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(m.net_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="mb-4 flex items-center gap-2 font-semibold">
                <IconCreditCard size={18} /> Por Maquininha
              </h2>
              {data.by_machine.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum pagamento em maquininha no período.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2">Maquininha</th>
                      <th className="py-2 text-right">Produtos</th>
                      <th className="py-2 text-right">Serviços</th>
                      <th className="py-2 text-right">Taxas</th>
                      <th className="py-2 text-right">Líquido</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_machine.map((m) => (
                      <tr key={m.machine_id} className="border-b border-border/50 last:border-0">
                        <td className="py-2 font-medium">
                          {m.machine_name}{" "}
                          <span className="text-xs text-muted-foreground">({m.count})</span>
                        </td>
                        <td className="py-2 text-right">{formatCurrency(m.products_total)}</td>
                        <td className="py-2 text-right">{formatCurrency(m.services_total)}</td>
                        <td className="py-2 text-right text-destructive">
                          {formatCurrency(m.fees_total)}
                        </td>
                        <td className="py-2 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(m.net_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="mb-4 flex items-center gap-2 font-semibold">
                <IconQrcode size={18} /> Por Conta PIX
              </h2>
              {data.by_pix_account.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum pagamento em conta PIX no período.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2">Conta PIX</th>
                      <th className="py-2 text-right">Produtos</th>
                      <th className="py-2 text-right">Serviços</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_pix_account.map((p) => (
                      <tr key={p.pix_account_id} className="border-b border-border/50 last:border-0">
                        <td className="py-2">
                          <div className="font-medium">{p.pix_account_name}</div>
                          <div className="text-xs text-muted-foreground">{p.pix_key}</div>
                        </td>
                        <td className="py-2 text-right">{formatCurrency(p.products_total)}</td>
                        <td className="py-2 text-right">{formatCurrency(p.services_total)}</td>
                        <td className="py-2 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(p.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
