import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  IconCash,
  IconCreditCard,
  IconLoader2,
  IconPercentage,
  IconQrcode,
  IconWallet,
} from "@tabler/icons-react";
import { getCashRegister, type CashRegisterData } from "@/services/cash.service";
import { formatCurrency } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";
import { FormField } from "@/components/ui/form";

function localDateISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function CashRegisterPage() {
  const [data, setData] = useState<CashRegisterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState(localDateISO);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getCashRegister(date)
      .then((response) => {
        if (active) setData(response);
      })
      .catch((error) => {
        toast.error(extractApiErrorMessage(error, "Não foi possível carregar o caixa."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date]);

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Caixa</h1>
          <p className="text-sm text-muted-foreground">
            Fechamento diário por forma de pagamento, maquininha e conta PIX
          </p>
        </div>
        <div className="w-full sm:max-w-xs">
          <FormField
            label="Data"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </header>

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <IconLoader2 size={18} className="animate-spin" /> Carregando caixa...
        </div>
      ) : !data ? (
        <p className="text-sm text-muted-foreground">Sem dados para a data selecionada.</p>
      ) : (
        <>
          <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Total recebido</p>
                  <p className="mt-1 text-2xl font-bold">{formatCurrency(data.total)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {data.payments_count} pagamento(s)
                  </p>
                </div>
                <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
                  <IconCash size={20} stroke={1.8} />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Taxas de maquininha</p>
                  <p className="mt-1 text-2xl font-bold">{formatCurrency(data.total_fees ?? 0)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Descontado pelas operadoras</p>
                </div>
                <div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-600 dark:text-amber-400">
                  <IconPercentage size={20} stroke={1.8} />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Total líquido</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(data.net_total ?? data.total)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">Entrada efetiva no caixa</p>
                </div>
                <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-600 dark:text-emerald-400">
                  <IconWallet size={20} stroke={1.8} />
                </div>
              </div>
            </div>
          </section>

          <section className="mb-6 rounded-2xl border border-border bg-surface overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-3">Forma de pagamento</th>
                  <th className="px-4 py-3 text-right">Bruto</th>
                  <th className="px-4 py-3 text-right">Taxas</th>
                  <th className="px-4 py-3 text-right">Líquido</th>
                </tr>
              </thead>
              <tbody>
                {data.methods.map((method) => (
                  <tr key={method.method} className="border-b border-border/50 last:border-0">
                    <td className="px-4 py-3">{method.label}</td>
                    <td className="px-4 py-3 text-right font-medium">
                      {formatCurrency(method.total)}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {formatCurrency(method.fees ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {formatCurrency(method.net_total ?? method.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border">
                  <td className="px-4 py-3 font-semibold">Total do dia</td>
                  <td className="px-4 py-3 text-right font-semibold">
                    {formatCurrency(data.total)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-muted-foreground">
                    {formatCurrency(data.total_fees ?? 0)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(data.net_total ?? data.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </section>

          {((data.by_machine ?? []).length > 0 || (data.by_pix_account ?? []).length > 0) && (
            <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              {(data.by_machine ?? []).length > 0 && (
                <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
                  <h2 className="mb-4 flex items-center gap-2 font-semibold">
                    <IconCreditCard size={18} /> Resumo por maquininha
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                          <th className="py-2 pr-3">Maquininha</th>
                          <th className="py-2 pr-3 text-right">Qtd.</th>
                          <th className="py-2 pr-3 text-right">Bruto</th>
                          <th className="py-2 pr-3 text-right">Taxas</th>
                          <th className="py-2 text-right">Líquido</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.by_machine.map((item) => (
                          <tr
                            key={item.machine_id}
                            className="border-b border-border/50 last:border-0"
                          >
                            <td className="py-2 pr-3 font-medium">{item.machine_name}</td>
                            <td className="py-2 pr-3 text-right whitespace-nowrap">{item.count}</td>
                            <td className="py-2 pr-3 text-right whitespace-nowrap">{formatCurrency(item.gross_total)}</td>
                            <td className="py-2 pr-3 text-right text-muted-foreground whitespace-nowrap">
                              -{formatCurrency(item.fees_total)}
                            </td>
                            <td className="py-2 text-right font-medium text-emerald-600 whitespace-nowrap dark:text-emerald-400">
                              {formatCurrency(item.net_total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(data.by_pix_account ?? []).length > 0 && (
                <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
                  <h2 className="mb-4 flex items-center gap-2 font-semibold">
                    <IconQrcode size={18} /> Resumo por conta PIX
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                          <th className="py-2 pr-3">Conta PIX</th>
                          <th className="py-2 pr-3 text-right">Qtd.</th>
                          <th className="py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.by_pix_account.map((item) => (
                          <tr
                            key={item.pix_account_id}
                            className="border-b border-border/50 last:border-0"
                          >
                            <td className="py-2 pr-3">
                              <div className="font-medium">{item.pix_account_name}</div>
                              <div className="text-xs text-muted-foreground">{item.pix_key}</div>
                            </td>
                            <td className="py-2 pr-3 text-right whitespace-nowrap">{item.count}</td>
                            <td className="py-2 text-right font-medium whitespace-nowrap">
                              {formatCurrency(item.total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
