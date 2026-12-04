import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  IconLoader2,
  IconArrowDown,
  IconArrowUp,
  IconAdjustments,
  IconAlertTriangle,
  IconCopy,
} from "@tabler/icons-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Dialog } from "@/components/layout/Dialog";
import { Button } from "@/components/ui/button";
import { FormField, FormSelect, FormTextarea } from "@/components/ui/form";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { Pagination } from "@/components/ui/pagination";
import {
  getStockMovementsPaginated,
  createStockMovement,
  MOVEMENT_TYPE_LABELS,
  type StockMovement,
  type MovementType,
} from "@/services/stock.service";
import { getLowStockProducts, getProducts, type Product } from "@/services/product.service";
import { isInvalidPageError } from "@/services/pagination";
import { formatDateTime } from "@/lib/format";
import { extractApiErrorMessage, extractFieldErrors } from "@/lib/errors";

const movementIcon: Record<MovementType, typeof IconArrowUp> = {
  IN: IconArrowUp,
  OUT: IconArrowDown,
  ADJUST: IconAdjustments,
};

const movementClasses: Record<MovementType, string> = {
  IN: "bg-status-done/10 text-status-done",
  OUT: "bg-status-cancelled/10 text-status-cancelled",
  ADJUST: "bg-status-waiting/10 text-status-waiting",
};

interface FormValues {
  product_id: string;
  movement_type: MovementType;
  quantity: string;
  reason: string;
  invoice_number: string;
  invoice_access_key: string;
}

const emptyForm: FormValues = {
  product_id: "",
  movement_type: "IN",
  quantity: "",
  reason: "",
  invoice_number: "",
  invoice_access_key: "",
};

export default function StockPage() {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [lowStock, setLowStock] = useState<Product[]>([]);
  const [lowStockDialogOpen, setLowStockDialogOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [productFilter, setProductFilter] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormValues>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [productLabel, setProductLabel] = useState("");
  const [filterLabel, setFilterLabel] = useState("");
  const requestIdRef = useRef(0);

  const searchProducts = useCallback(async (term: string): Promise<SearchableOption[]> => {
    const list = await getProducts(term || undefined);
    return list.map((product) => ({
      id: product.id,
      primary: product.name,
      secondary: `ID: ${product.id.slice(0, 8)} • Saldo: ${product.stock_quantity} un.`,
    }));
  }, []);

  const loadLowStock = useCallback(async () => {
    try {
      setLowStock(await getLowStockProducts());
    } catch {
      // alerta de estoque baixo é complementar; não bloqueia a listagem
    }
  }, []);

  const load = useCallback(async (targetPage: number, query?: string, productId?: string) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const movementData = await getStockMovementsPaginated({
        page: targetPage,
        search: query,
        product: productId || undefined,
      });
      if (requestId !== requestIdRef.current) return;
      setMovements(movementData.results);
      setTotalCount(movementData.count);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (targetPage > 1 && isInvalidPageError(error)) {
        setPage((current) => Math.max(1, current - 1));
        return;
      }
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar o estoque."));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadLowStock();
  }, [loadLowStock]);

  useEffect(() => {
    if (search === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  useEffect(() => {
    void load(page, debouncedSearch, productFilter);
  }, [page, debouncedSearch, productFilter, load]);

  function copyProductId(id: string) {
    const shortId = id.slice(0, 8);
    void navigator.clipboard?.writeText(shortId).then(
      () => toast.success(`ID ${shortId} copiado.`),
      () => toast.info(`ID do produto: ${shortId}`),
    );
  }

  function openCreate() {
    setForm(emptyForm);
    setProductLabel("");
    setFieldErrors({});
    setDialogOpen(true);
  }

  function validate(): boolean {
    const errors: Record<string, string> = {};
    if (!form.product_id) errors.product_id = "Selecione o produto.";
    const quantity = Number(form.quantity);
    if (!form.quantity.trim() || Number.isNaN(quantity) || quantity === 0) {
      errors.quantity = "Informe uma quantidade diferente de zero.";
    } else if (!Number.isInteger(quantity)) {
      errors.quantity = "A quantidade deve ser um número inteiro.";
    }
    if (form.movement_type === "IN" && quantity < 0) {
      errors.quantity = "Entradas devem ter quantidade positiva.";
    }
    if (form.movement_type === "OUT" && quantity > 0) {
      errors.quantity = "Saídas devem ter quantidade negativa.";
    }
    if (!form.reason.trim()) errors.reason = "Informe o motivo da movimentação.";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit() {
    if (!validate()) return;

    setSaving(true);
    try {
      await createStockMovement({
        product: form.product_id,
        movement_type: form.movement_type,
        quantity: Number(form.quantity),
        reason: form.reason.trim(),
        invoice_number: form.invoice_number.trim() || null,
        invoice_access_key: form.invoice_access_key.replace(/\D/g, "").slice(0, 44) || null,
      });
      toast.success("Movimentação registrada com sucesso.");
      setDialogOpen(false);
      await Promise.all([
        load(page, debouncedSearch, productFilter),
        loadLowStock(),
      ]);
    } catch (error) {
      setFieldErrors(extractFieldErrors(error));
      toast.error(extractApiErrorMessage(error, "Não foi possível registrar a movimentação."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageLayout
      title="Estoque"
      searchPlaceholder="Buscar por produto ou motivo..."
      searchValue={search}
      onSearchChange={setSearch}
      onAdd={openCreate}
      addLabel="Nova Movimentação"
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-sm">
          <SearchableSelect
            label="Filtrar por produto"
            optional
            value={productFilter || null}
            initialLabel={filterLabel || null}
            onChange={(id, option) => {
              setProductFilter(id ?? "");
              setFilterLabel(option?.primary ?? "");
              setPage(1);
            }}
            searchOptions={searchProducts}
            placeholder="Todos os produtos"
          />
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => setLowStockDialogOpen(true)}
          className="h-10 gap-2"
        >
          <IconAlertTriangle
            size={16}
            className={lowStock.length > 0 ? "text-status-waiting" : "text-muted-foreground"}
          />
          <span>Produtos no estoque mínimo</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              lowStock.length > 0
                ? "bg-status-waiting/15 text-status-waiting"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {lowStock.length}
          </span>
        </Button>
      </div>

      <div className="rounded-2xl border border-border bg-surface">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-muted-foreground">
            <IconLoader2 size={18} className="animate-spin" /> Carregando movimentações...
          </div>
        ) : movements.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {search || productFilter
              ? "Nenhuma movimentação encontrada para os filtros."
              : "Nenhuma movimentação de estoque registrada."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="px-4 py-3">Produto</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3 text-right">Qtd.</th>
                    <th className="px-4 py-3 text-right">Saldo após</th>
                    <th className="px-4 py-3 max-md:hidden">Motivo</th>
                    <th className="px-4 py-3 max-lg:hidden">Quando</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((movement) => {
                    const Icon = movementIcon[movement.movement_type];
                    return (
                      <tr key={movement.id} className="border-b border-border/50 last:border-0">
                        <td className="px-4 py-3 font-medium">{movement.product_name}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${movementClasses[movement.movement_type]}`}>
                            <Icon size={12} />
                            {MOVEMENT_TYPE_LABELS[movement.movement_type]}
                          </span>
                        </td>
                        <td className={`px-4 py-3 text-right font-medium whitespace-nowrap ${movement.quantity > 0 ? "text-status-done" : "text-status-cancelled"}`}>
                          {movement.quantity > 0 ? `+${movement.quantity}` : movement.quantity}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">{movement.stock_after}</td>
                        <td className="px-4 py-3 text-muted-foreground max-md:hidden">
                          <p>{movement.reason}</p>
                          {movement.invoice_number && (
                            <p className="text-xs font-mono text-muted-foreground">
                              NF {movement.invoice_number}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap max-lg:hidden">
                          {formatDateTime(movement.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalCount={totalCount}
              onPageChange={setPage}
              itemLabel="movimentação(ões)"
            />
          </>
        )}
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Nova Movimentação de Estoque"
        onSubmit={() => void handleSubmit()}
        submitLabel="Registrar"
        loading={saving}
        maxWidth="max-w-lg"
      >
        <div className="grid grid-cols-1 gap-4">
          <SearchableSelect
            label="Produto"
            value={form.product_id || null}
            initialLabel={productLabel || null}
            onChange={(id, option) => {
              setForm({ ...form, product_id: id ?? "" });
              setProductLabel(option?.primary ?? "");
            }}
            searchOptions={searchProducts}
            placeholder="Digite o nome ou código do produto..."
            error={fieldErrors.product_id}
          />

          <FormSelect
            label="Tipo de movimentação"
            value={form.movement_type}
            onChange={(e) => setForm({ ...form, movement_type: e.target.value as MovementType })}
            error={fieldErrors.movement_type}
          >
            <option value="IN">Entrada (ex.: compra)</option>
            <option value="OUT">Saída (ex.: perda) — use quantidade negativa</option>
            <option value="ADJUST">Ajuste (positivo ou negativo)</option>
          </FormSelect>

          <FormField
            label="Quantidade"
            type="number"
            step={1}
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
            placeholder={form.movement_type === "IN" ? "10" : "-3"}
            error={fieldErrors.quantity}
          />

          <FormTextarea
            label="Motivo"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder="Ex.: Compra NF 123, inventário, perda..."
            error={fieldErrors.reason}
          />

          {form.movement_type === "IN" && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/70 bg-muted/20 p-3.5 sm:grid-cols-2">
              <FormField
                label="Nº da NF de entrada"
                optional
                value={form.invoice_number}
                onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
                placeholder="Ex.: 000123"
                error={fieldErrors.invoice_number}
              />
              <FormField
                label="Chave de acesso (44 dígitos)"
                optional
                value={form.invoice_access_key}
                onChange={(e) =>
                  setForm({
                    ...form,
                    invoice_access_key: e.target.value.replace(/\D/g, "").slice(0, 44),
                  })
                }
                placeholder="Opcional"
                error={fieldErrors.invoice_access_key}
              />
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        open={lowStockDialogOpen}
        onClose={() => setLowStockDialogOpen(false)}
        title="Produtos no estoque mínimo"
        hideSubmit
        maxWidth="max-w-3xl"
      >
        {lowStock.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum produto no estoque mínimo no momento.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2.5 pr-3">ID</th>
                  <th className="py-2.5 pr-3">Nome</th>
                  <th className="py-2.5 pr-3">Referência</th>
                  <th className="py-2.5 text-right">Quantidade</th>
                </tr>
              </thead>
              <tbody>
                {lowStock.map((product) => {
                  const shortId = product.id.slice(0, 8);
                  return (
                    <tr
                      key={product.id}
                      className="border-b border-border/50 last:border-0 hover:bg-foreground/[0.02]"
                    >
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => copyProductId(product.id)}
                          title={`Copiar ID (${product.id})`}
                          className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 font-mono text-xs text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                        >
                          {shortId}
                          <IconCopy size={12} />
                        </button>
                      </td>
                      <td className="py-2.5 pr-3 font-medium">{product.name}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {product.reference_code ?? "—"}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <span className="inline-block rounded-full bg-status-waiting/10 px-2.5 py-0.5 text-xs font-medium text-status-waiting">
                          {product.stock_quantity} un.
                        </span>
                        {product.min_stock_quantity != null && (
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            (mín. {product.min_stock_quantity})
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Dialog>
    </PageLayout>
  );
}
