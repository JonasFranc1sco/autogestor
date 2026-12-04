import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { IconLoader2, IconPencil, IconTrash } from "@tabler/icons-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Dialog } from "@/components/layout/Dialog";
import { FormField, FormTextarea } from "@/components/ui/form";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { Pagination } from "@/components/ui/pagination";
import {
  getServicesPaginated,
  createService,
  updateService,
  deleteService,
  type Service,
} from "@/services/service.service";
import { getEmployees } from "@/services/employee.service";
import { isInvalidPageError } from "@/services/pagination";
import { formatCurrency, tryParseDecimal } from "@/lib/format";
import { extractApiErrorMessage, extractFieldErrors } from "@/lib/errors";
import { useAuth } from "@/contexts/AuthContext";

interface FormValues {
  name: string;
  category: string;
  description: string;
  employee_id: string;
  is_outsourced: boolean;
  outsourced_cost: string;
  commission_percentage: string;
  cost_price: string;
  sale_price: string;
  lc116_code: string;
  municipal_service_code: string;
  iss_rate: string;
}

const emptyForm: FormValues = {
  name: "",
  category: "",
  description: "",
  employee_id: "",
  is_outsourced: false,
  outsourced_cost: "0",
  commission_percentage: "",
  cost_price: "0",
  sale_price: "",
  lc116_code: "14.01",
  municipal_service_code: "",
  iss_rate: "0",
};

export default function ServicesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const canManageServices = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [services, setServices] = useState<Service[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [employeeLabel, setEmployeeLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormValues>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<Service | null>(null);
  const [deleting, setDeleting] = useState(false);
  const requestIdRef = useRef(0);

  const load = useCallback(async (targetPage: number, query?: string) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const data = await getServicesPaginated({ page: targetPage, search: query });
      if (requestId !== requestIdRef.current) return;
      setServices(data.results);
      setTotalCount(data.count);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (targetPage > 1 && isInvalidPageError(error)) {
        setPage((current) => Math.max(1, current - 1));
        return;
      }
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar os serviços."));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (search === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  useEffect(() => {
    void load(page, debouncedSearch);
  }, [page, debouncedSearch, load]);

  useEffect(() => {
    if ((location.state as { openCreate?: boolean } | null)?.openCreate) {
      openCreate();
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchEmployees = useCallback(async (term: string): Promise<SearchableOption[]> => {
    const list = await getEmployees(term || undefined);
    return list.map((employee) => ({
      id: employee.id,
      primary: employee.name,
      secondary: employee.email ?? undefined,
    }));
  }, []);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setEmployeeLabel("");
    setFieldErrors({});
    setDialogOpen(true);
  }

  function openEdit(service: Service) {
    setEditingId(service.id);
    setForm({
      name: service.name,
      category: service.category ?? "",
      description: service.description ?? "",
      employee_id: service.employee?.id ?? "",
      is_outsourced: Boolean(service.is_outsourced),
      outsourced_cost: service.outsourced_cost ?? "0",
      commission_percentage: service.commission_percentage ?? "",
      cost_price: service.cost_price ?? "0",
      sale_price: service.sale_price,
      lc116_code: service.lc116_code ?? "14.01",
      municipal_service_code: service.municipal_service_code ?? "",
      iss_rate: service.iss_rate ?? "0",
    });
    setEmployeeLabel(service.employee?.name ?? "");
    setFieldErrors({});
    setDialogOpen(true);
  }

  function validate(): boolean {
    const errors: Record<string, string> = {};
    if (!form.name.trim()) errors.name = "Informe o nome do serviço.";
    if (tryParseDecimal(form.sale_price) === null) errors.sale_price = "Informe o preço de venda.";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit() {
    if (!validate()) return;

    setSaving(true);
    const parsedCost = tryParseDecimal(form.cost_price);
    const parsedOutsourcedCost = tryParseDecimal(form.outsourced_cost);
    const parsedCommission = form.commission_percentage.trim()
      ? tryParseDecimal(form.commission_percentage)
      : null;
    const parsedIssRate = tryParseDecimal(form.iss_rate);
    const payload = {
      name: form.name.trim(),
      category: form.category.trim() || null,
      description: form.description.trim() || null,
      employee_id: form.employee_id || null,
      is_outsourced: form.is_outsourced,
      ...(parsedOutsourcedCost !== null ? { outsourced_cost: parsedOutsourcedCost } : {}),
      commission_percentage: parsedCommission,
      ...(parsedCost !== null ? { cost_price: parsedCost } : {}),
      sale_price: tryParseDecimal(form.sale_price) ?? "0.00",
      lc116_code: form.lc116_code.trim() || "14.01",
      municipal_service_code: form.municipal_service_code.trim() || null,
      ...(parsedIssRate !== null ? { iss_rate: parsedIssRate } : {}),
    };

    try {
      if (editingId) {
        await updateService(editingId, payload);
        toast.success("Serviço atualizado com sucesso.");
      } else {
        await createService(payload);
        toast.success("Serviço cadastrado com sucesso.");
      }
      setDialogOpen(false);
      await load(page, debouncedSearch);
    } catch (error) {
      setFieldErrors(extractFieldErrors(error));
      toast.error(extractApiErrorMessage(error, "Não foi possível salvar o serviço."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteService(deleteTarget.id);
      toast.success("Serviço removido com sucesso.");
      setDeleteTarget(null);
      await load(page, debouncedSearch);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível remover o serviço."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageLayout
      title="Serviços"
      searchPlaceholder="Buscar serviço..."
      searchValue={search}
      onSearchChange={setSearch}
      onAdd={canManageServices ? openCreate : undefined}
      addLabel="Novo Serviço"
    >
      <div className="rounded-2xl border border-border bg-surface">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-muted-foreground">
            <IconLoader2 size={18} className="animate-spin" /> Carregando serviços...
          </div>
        ) : services.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {search ? "Nenhum serviço encontrado para esta busca." : "Nenhum serviço cadastrado ainda."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="px-4 py-3">Serviço</th>
                    <th className="px-4 py-3 max-md:hidden">Responsável</th>
                    <th className="px-4 py-3">Preço</th>
                    {canManageServices && <th className="px-4 py-3 text-right">Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {services.map((service) => (
                    <tr key={service.id} className="border-b border-border/50 last:border-0 hover:bg-foreground/[0.02]">
                      <td className="px-4 py-3">
                        <p className="font-medium">{service.name}</p>
                        {service.description && (
                          <p className="max-w-xs truncate text-xs text-muted-foreground">{service.description}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground max-md:hidden">
                        {service.employee?.name ?? "—"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatCurrency(service.sale_price)}</td>
                      {canManageServices && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(service)}
                              aria-label={`Editar ${service.name}`}
                              title="Editar"
                              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                            >
                              <IconPencil size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(service)}
                              aria-label={`Remover ${service.name}`}
                              title="Remover"
                              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                            >
                              <IconTrash size={16} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalCount={totalCount}
              onPageChange={setPage}
              itemLabel="serviço(s)"
            />
          </>
        )}
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingId ? "Editar Serviço" : "Novo Serviço"}
        onSubmit={() => void handleSubmit()}
        submitLabel={editingId ? "Salvar alterações" : "Cadastrar"}
        loading={saving}
        maxWidth="max-w-lg"
      >
        <div className="grid grid-cols-1 gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Nome"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Troca de óleo e filtro"
              error={fieldErrors.name}
            />

            <FormField
              label="Categoria"
              optional
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Revisão, Freios, Motor..."
              error={fieldErrors.category}
            />
          </div>

          <SearchableSelect
            label="Responsável"
            optional
            value={form.employee_id || null}
            initialLabel={employeeLabel || null}
            onChange={(id, option) => {
              setForm({ ...form, employee_id: id ?? "" });
              setEmployeeLabel(option?.primary ?? "");
            }}
            searchOptions={searchEmployees}
            placeholder="Digite o nome do funcionário..."
            error={fieldErrors.employee_id}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Preço de custo (R$)"
              value={form.cost_price}
              onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
              placeholder="0,00"
              inputMode="decimal"
              error={fieldErrors.cost_price}
            />

            <FormField
              label="Preço de venda (R$)"
              value={form.sale_price}
              onChange={(e) => setForm({ ...form, sale_price: e.target.value })}
              placeholder="100,00"
              inputMode="decimal"
              error={fieldErrors.sale_price}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Comissão específica (%)"
              optional
              value={form.commission_percentage}
              onChange={(e) => setForm({ ...form, commission_percentage: e.target.value })}
              placeholder="Usa padrão do técnico se vazio"
              inputMode="decimal"
            />

            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={form.is_outsourced}
                  onChange={(e) => setForm({ ...form, is_outsourced: e.target.checked })}
                  className="h-4 w-4 rounded border-border"
                />
                Serviço terceirizado
              </label>
              {form.is_outsourced && (
                <FormField
                  label="Custo terceirizado (R$)"
                  value={form.outsourced_cost}
                  onChange={(e) => setForm({ ...form, outsourced_cost: e.target.value })}
                  placeholder="0,00"
                  inputMode="decimal"
                />
              )}
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Dados fiscais (NFS-e)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField
                label="Código LC 116"
                value={form.lc116_code}
                onChange={(e) => setForm({ ...form, lc116_code: e.target.value })}
                placeholder="14.01"
                error={fieldErrors.lc116_code}
              />
              <FormField
                label="Cód. Municipal"
                optional
                value={form.municipal_service_code}
                onChange={(e) => setForm({ ...form, municipal_service_code: e.target.value })}
                placeholder="Opcional"
                error={fieldErrors.municipal_service_code}
              />
              <FormField
                label="Alíquota ISS (%)"
                optional
                inputMode="decimal"
                value={form.iss_rate}
                onChange={(e) => setForm({ ...form, iss_rate: e.target.value })}
                placeholder="0,00"
                error={fieldErrors.iss_rate}
              />
            </div>
          </div>

          <FormTextarea
            label="Descrição"
            optional
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Descrição do serviço"
            error={fieldErrors.description}
          />
        </div>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Remover serviço"
        onSubmit={() => void handleDelete()}
        submitLabel="Remover"
        loading={deleting}
        destructive
        maxWidth="max-w-md"
      >
        <p className="text-sm">
          Tem certeza que deseja remover <strong>{deleteTarget?.name}</strong>? O registro será
          ocultado e poderá ser restaurado manualmente.
        </p>
      </Dialog>
    </PageLayout>
  );
}
