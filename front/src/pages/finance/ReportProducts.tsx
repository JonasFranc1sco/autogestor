import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IconLoader2 } from "@tabler/icons-react";
import { ReportHeader } from "@/components/finance/ReportHeader";
import { Pagination } from "@/components/ui/pagination";
import {
  downloadCsv,
  firstDayOfMonthISO,
  getProductsReport,
  localDateISO,
  type ProductsReport,
} from "@/services/finance.service";
import { formatCurrency } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";

export default function ReportProductsPage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(localDateISO);
  const [data, setData] = useState<ProductsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [soldPage, setSoldPage] = useState(1);
  const [stockPage, setStockPage] = useState(1);
  const soldPageSize = 10;
  const stockPageSize = 15;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSoldPage(1);
    setStockPage(1);
    getProductsReport(dateFrom, dateTo)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        toast.error(extractApiErrorMessage(err, "Não foi possível carregar o relatório de produtos."));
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
      "Produto;Fornecedor;Qtd Vendida;Receita;Custo;Lucro;Margem %",
      ...data.top_sold.map(
        (p) => `${p.name};${p.supplier};${p.quantity};${p.revenue};${p.cost};${p.profit};${p.margin_pct}%`,
      ),
    ];
    downloadCsv(`relatorio-produtos-${data.period.date_from}-${data.period.date_to}.csv`, rows);
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <ReportHeader
        title="Produtos e Estoque"
        subtitle="Estoque atual, produtos mais vendidos, lucro bruto e visão por fornecedor"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onExportCsv={data ? handleExport : undefined}
      />

      {loading || !data ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando produtos...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Estoque atual</p>
              <p className="mt-1 text-2xl font-bold">{data.stock_summary.total_units} un.</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {data.stock_summary.total_products} produtos • {data.stock_summary.low_stock_count} em alerta
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Valor em estoque (custo)</p>
              <p className="mt-1 text-2xl font-bold">
                {formatCurrency(data.stock_summary.stock_cost_value)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Venda potencial: {formatCurrency(data.stock_summary.stock_sale_value)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Vendas de produtos (período)</p>
              <p className="mt-1 text-2xl font-bold">
                {formatCurrency(data.stock_summary.sold_revenue)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Custo (CMV): {formatCurrency(data.stock_summary.sold_cost)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Lucro bruto (produtos)</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatCurrency(data.stock_summary.sold_profit)}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <h2 className="mb-4 font-semibold">Mais Vendidos e Lucro</h2>
            {data.top_sold.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum produto vendido no período.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2">Produto</th>
                      <th className="py-2">Fornecedor</th>
                      <th className="py-2 text-right">Qtd</th>
                      <th className="py-2 text-right">Receita</th>
                      <th className="py-2 text-right">Custo</th>
                      <th className="py-2 text-right">Lucro</th>
                      <th className="py-2 text-right">Margem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.top_sold
                      .slice((soldPage - 1) * soldPageSize, soldPage * soldPageSize)
                      .map((p) => (
                        <tr key={`${p.name}-${p.supplier}`} className="border-b border-border/50 last:border-0">
                          <td className="py-2 font-medium">{p.name}</td>
                          <td className="py-2 text-muted-foreground">{p.supplier}</td>
                          <td className="py-2 text-right">{p.quantity}</td>
                          <td className="py-2 text-right">{formatCurrency(p.revenue)}</td>
                          <td className="py-2 text-right text-muted-foreground">{formatCurrency(p.cost)}</td>
                          <td className="py-2 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(p.profit)}
                          </td>
                          <td className="py-2 text-right text-xs text-muted-foreground">{p.margin_pct}%</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                </div>
                <div className="mt-3">
                  <Pagination
                    currentPage={soldPage}
                    totalCount={data.top_sold.length}
                    pageSize={soldPageSize}
                    onPageChange={setSoldPage}
                    itemLabel="produto(s)"
                  />
                </div>
              </>
            )}
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="mb-4 font-semibold">Por Fornecedor</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[380px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Fornecedor</th>
                    <th className="py-2 text-right">Estoque</th>
                    <th className="py-2 text-right">Vendidos</th>
                    <th className="py-2 text-right">Lucro</th>
                  </tr>
                </thead>
                <tbody>
                  {data.by_supplier.map((s) => (
                    <tr key={s.supplier} className="border-b border-border/50 last:border-0">
                      <td className="py-2 font-medium">{s.supplier}</td>
                      <td className="py-2 text-right">{s.stock_units}</td>
                      <td className="py-2 text-right">{s.sold_quantity}</td>
                      <td className="py-2 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(s.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="mb-4 font-semibold">Posição de Estoque Atual</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[400px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Produto</th>
                    <th className="py-2 text-right">Qtd</th>
                    <th className="py-2 text-right">Custo</th>
                    <th className="py-2 text-right">Venda</th>
                  </tr>
                </thead>
                <tbody>
                  {data.current_stock
                    .slice((stockPage - 1) * stockPageSize, stockPage * stockPageSize)
                    .map((p) => (
                      <tr key={p.id} className="border-b border-border/50 last:border-0">
                        <td className="py-2 font-medium">
                          {p.name}
                          {p.is_low_stock && (
                            <span className="ml-2 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                              Baixo
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-right font-semibold">{p.stock_quantity}</td>
                        <td className="py-2 text-right text-muted-foreground">
                          {formatCurrency(p.cost_price)}
                        </td>
                        <td className="py-2 text-right">{formatCurrency(p.sale_price)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              </div>
              <div className="mt-3">
                <Pagination
                  currentPage={stockPage}
                  totalCount={data.current_stock.length}
                  pageSize={stockPageSize}
                  onPageChange={setStockPage}
                  itemLabel="produto(s)"
                />
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
