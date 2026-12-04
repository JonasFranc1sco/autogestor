import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { IconLoader2, IconSearch } from "@tabler/icons-react";
import { ReportHeader } from "@/components/finance/ReportHeader";
import { Input } from "@/components/ui/input";
import { FormSelect } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";
import {
  downloadCsv,
  firstDayOfMonthISO,
  getClientsVehiclesReport,
  localDateISO,
  type ClientsVehiclesReport,
} from "@/services/finance.service";
import { extractApiErrorMessage } from "@/lib/errors";

export default function ReportClientsVehiclesPage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(localDateISO);
  const [data, setData] = useState<ClientsVehiclesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<"ALL" | "RETURNING" | "NEW">("ALL");
  const pageSize = 15;

  const filteredVehicles = useMemo(() => {
    const items = data?.vehicles.items ?? [];
    const q = search.trim().toLowerCase();
    return items.filter((v) => {
      if (filterMode === "RETURNING" && !v.is_returning) return false;
      if (filterMode === "NEW" && v.already_registered) return false;
      if (!q) return true;
      return (
        v.client_name.toLowerCase().includes(q) ||
        (v.license_plate ?? "").toLowerCase().includes(q) ||
        `${v.brand} ${v.model}`.toLowerCase().includes(q)
      );
    });
  }, [data, search, filterMode]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setPage(1);
    getClientsVehiclesReport(dateFrom, dateTo)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        toast.error(extractApiErrorMessage(err, "Não foi possível carregar clientes e veículos."));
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
      "Placa;Marca;Modelo;Cliente;Ja Cadastrado;Retorno;Total OS;OS no Periodo",
      ...data.vehicles.items.map(
        (v) =>
          `${v.license_plate ?? ""};${v.brand};${v.model};${v.client_name};${v.already_registered ? "Sim" : "Novo"};${v.is_returning ? "Sim" : "Nao"};${v.total_orders};${v.orders_in_period}`,
      ),
    ];
    downloadCsv(`relatorio-clientes-veiculos-${data.period.date_from}-${data.period.date_to}.csv`, rows);
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <ReportHeader
        title="Clientes e Veículos"
        subtitle="Novos clientes vs cadastrados, proprietários de veículos e taxa de retorno"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onExportCsv={data ? handleExport : undefined}
      />

      {loading || !data ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando dados...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Novos clientes (período)</p>
              <p className="mt-1 text-3xl font-bold text-primary">{data.clients.new_in_period}</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Total de clientes cadastrados</p>
              <p className="mt-1 text-3xl font-bold">{data.clients.total_registered}</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Veículos cadastrados</p>
              <p className="mt-1 text-3xl font-bold">{data.vehicles.total_registered}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {data.vehicles.new_in_period} novo(s) • {data.vehicles.already_registered} já cadastrado(s)
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-xs uppercase text-muted-foreground">Veículos de retorno</p>
              <p className="mt-1 text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                {data.vehicles.returning_count}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Mais de 1 OS registrada</p>
            </div>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-semibold">Veículos, Clientes e Retorno</h2>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative w-full sm:w-64">
                  <IconSearch
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    placeholder="Buscar placa, modelo ou cliente..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    className="pl-9"
                  />
                </div>
                <div className="w-full sm:w-44">
                  <FormSelect
                    label=""
                    value={filterMode}
                    onChange={(e) => {
                      setFilterMode(e.target.value as "ALL" | "RETURNING" | "NEW");
                      setPage(1);
                    }}
                  >
                    <option value="ALL">Todos os veículos</option>
                    <option value="RETURNING">Apenas retorno</option>
                    <option value="NEW">Novos no período</option>
                  </FormSelect>
                </div>
              </div>
            </div>
            {filteredVehicles.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum veículo encontrado.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2">Veículo</th>
                      <th className="py-2">Placa</th>
                      <th className="py-2">Cliente</th>
                      <th className="py-2">Cadastro</th>
                      <th className="py-2">Retorno</th>
                      <th className="py-2 text-right">OS (período / total)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVehicles
                      .slice((page - 1) * pageSize, page * pageSize)
                      .map((v) => (
                        <tr key={v.id} className="border-b border-border/50 last:border-0">
                          <td className="py-2 font-medium">
                            {v.brand} {v.model} {v.year ? `(${v.year})` : ""}
                          </td>
                          <td className="py-2 font-mono text-xs">{v.license_plate ?? "—"}</td>
                          <td className="py-2">{v.client_name}</td>
                          <td className="py-2">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                                v.already_registered
                                  ? "bg-muted text-muted-foreground"
                                  : "bg-primary/10 text-primary"
                              }`}
                            >
                              {v.already_registered ? "Já cadastrado" : "Novo no período"}
                            </span>
                          </td>
                          <td className="py-2">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                                v.is_returning
                                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {v.is_returning ? "Retorno" : "1ª visita / sem OS"}
                            </span>
                          </td>
                          <td className="py-2 text-right">
                            {v.orders_in_period} / {v.total_orders}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                </div>
                <div className="mt-3">
                  <Pagination
                    currentPage={page}
                    totalCount={filteredVehicles.length}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    itemLabel="veículo(s)"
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
