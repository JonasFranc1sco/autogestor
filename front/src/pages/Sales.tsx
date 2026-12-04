import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { IconLoader2, IconPlus, IconTrash } from "@tabler/icons-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Dialog } from "@/components/layout/Dialog";
import { FormField, FormSelect } from "@/components/ui/form";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { ClientFormDialog } from "@/components/dialogs/client-form-dialog";
import { ProductFormDialog } from "@/components/dialogs/product-form-dialog";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { useAuth } from "@/contexts/AuthContext";
import {
  createSale,
  getSalesPaginated,
  SALE_STATUS_LABELS,
  type Sale,
  type SaleStatus,
} from "@/services/sale.service";
import { getClients, type Client } from "@/services/client.service";
import { getUsers } from "@/services/user.service";
import { getProducts, type Product } from "@/services/product.service";
import { isInvalidPageError } from "@/services/pagination";
import { formatCurrency, formatDate, parseDecimalValue } from "@/lib/format";
import { maskCpfCnpj } from "@/lib/masks";
import { extractApiErrorMessage, extractFieldErrors } from "@/lib/errors";

export const saleStatusClasses: Record<SaleStatus, string> = {
  OPEN: "bg-status-open/10 text-status-open",
  DONE: "bg-status-done/10 text-status-done",
  CANCELLED: "bg-status-cancelled/10 text-status-cancelled",
};

interface ProductItemRow {
  key: number;
  product_id: string;
  quantity: string;
  price: string;
  discount: string;
  label?: string;
}

let rowKey = 0;

export default function SalesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [sales, setSales] = useState<Sale[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientLabel, setClientLabel] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [sellerLabel, setSellerLabel] = useState("");
  const [productRows, setProductRows] = useState<ProductItemRow[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [productDialogRowKey, setProductDialogRowKey] = useState<number | null>(null);
  const productCache = useRef(new Map<string, Product>());

  const requestIdRef = useRef(0);

  const load = useCallback(
    async (
      targetPage: number,
      filters?: { query?: string; status?: string; date_from?: string; date_to?: string },
    ) => {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      try {
        const data = await getSalesPaginated({
          page: targetPage,
          search: filters?.query,
          status: filters?.status,
          date_from: filters?.date_from,
          date_to: filters?.date_to,
        });
        if (requestId !== requestIdRef.current) return;
        setSales(data.results);
        setTotalCount(data.count);
      } catch (error) {
        if (requestId !== requestIdRef.current) return;
        if (targetPage > 1 && isInvalidPageError(error)) {
          setPage((current) => Math.max(1, current - 1));
          return;
        }
        toast.error(extractApiErrorMessage(error, "Não foi possível carregar as vendas."));
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (search === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  useEffect(() => {
    void load(page, {
      query: debouncedSearch,
      status: statusFilter,
      date_from: dateFrom,
      date_to: dateTo,
    });
  }, [load, page, debouncedSearch, statusFilter, dateFrom, dateTo]);

  const loadClientsOptions = useCallback(async (q: string): Promise<SearchableOption[]> => {
    const list = await getClients(q || undefined);
    return list.map((c) => ({
      id: c.id,
      primary: c.name,
      secondary: c.document ? maskCpfCnpj(c.document) : undefined,
    }));
  }, []);

  const loadUsersOptions = useCallback(async (q: string): Promise<SearchableOption[]> => {
    const list = await getUsers(q || undefined);
    return list.map((u) => ({
      id: u.id,
      primary: u.full_name,
      secondary: u.email,
    }));
  }, []);

  const loadProductsOptions = useCallback(async (q: string): Promise<SearchableOption[]> => {
    const list = await getProducts(q || undefined);
    list.forEach((p) => productCache.current.set(p.id, p));
    return list.map((p) => ({
      id: p.id,
      primary: p.name,
      secondary: `ID: ${p.id.slice(0, 8)} • ${formatCurrency(p.sale_price)} • Estoque: ${p.stock_quantity}`,
    }));
  }, []);

  function openNewDialog() {
    setClientId("");
    setClientLabel("");
    setSellerId(user?.id ?? "");
    setSellerLabel(user?.full_name ?? "");
    setProductRows([
      {
        key: ++rowKey,
        product_id: "",
        quantity: "1",
        price: "",
        discount: "0",
      },
    ]);
    setFieldErrors({});
    setDialogOpen(true);
  }

  function addProductRow() {
    setProductRows((prev) => [
      ...prev,
      {
        key: ++rowKey,
        product_id: "",
        quantity: "1",
        price: "",
        discount: "0",
      },
    ]);
  }

  function removeProductRow(key: number) {
    setProductRows((prev) => prev.filter((row) => row.key !== key));
  }

  function updateProductRow(key: number, patch: Partial<ProductItemRow>) {
    setProductRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function handleSelectProduct(key: number, productId: string | null, option?: SearchableOption | null) {
    const safeId = productId ?? "";
    const cached = safeId ? productCache.current.get(safeId) : undefined;
    updateProductRow(key, {
      product_id: safeId,
      label: option?.primary ?? cached?.name ?? "",
      price: cached ? String(cached.sale_price) : "",
    });
  }

  function handleClientCreated(client?: Client) {
    if (client) {
      setClientId(client.id);
      setClientLabel(client.name);
    }
    setClientDialogOpen(false);
  }

  function handleProductCreated(product?: Product) {
    if (product) {
      productCache.current.set(product.id, product);
      if (productDialogRowKey !== null) {
        updateProductRow(productDialogRowKey, {
          product_id: product.id,
          label: product.name,
          price: String(product.sale_price),
        });
      }
    }
    setProductDialogRowKey(null);
    setProductDialogOpen(false);
  }

  const grandTotal = productRows.reduce((sum, row) => {
    const qty = Math.max(0, Number.parseInt(row.quantity || "0", 10) || 0);
    const price = Math.max(0, parseDecimalValue(row.price));
    const discount = Math.max(0, parseDecimalValue(row.discount));
    return sum + Math.max(0, price * qty - discount);
  }, 0);

  async function handleCreate() {
    const errors: Record<string, string> = {};
    if (!clientId) {
      errors.client_id = "Selecione um cliente.";
    }

    const validProducts = productRows.filter((row) => row.product_id);
    if (validProducts.length === 0) {
      errors.products = "Adicione ao menos um produto à venda.";
    }

    const seenProducts = new Set<string>();
    for (const row of validProducts) {
      if (seenProducts.has(row.product_id)) {
        errors.products = "Não é permitido repetir o mesmo produto na venda.";
        break;
      }
      seenProducts.add(row.product_id);

      const qty = Number.parseInt(row.quantity, 10);
      if (!Number.isFinite(qty) || qty < 1) {
        errors.products = "Informe uma quantidade válida (mínimo 1) para todos os produtos.";
        break;
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      toast.error(Object.values(errors)[0]);
      return;
    }

    setSaving(true);
    setFieldErrors({});
    try {
      const created = await createSale({
        client_id: clientId,
        seller_id: sellerId || null,
        products: validProducts.map((row) => ({
          product_id: row.product_id,
          quantity: Number.parseInt(row.quantity, 10) || 1,
          price: parseDecimalValue(row.price).toFixed(2),
          discount: parseDecimalValue(row.discount).toFixed(2),
        })),
      });
      toast.success(`Venda #${created.number} criada com sucesso.`);
      setDialogOpen(false);
      navigate(`/vendas/${created.id}`);
    } catch (error) {
      const apiFieldErrors = extractFieldErrors(error);
      if (Object.keys(apiFieldErrors).length > 0) {
        setFieldErrors(apiFieldErrors);
      }
      toast.error(extractApiErrorMessage(error, "Não foi possível criar a venda."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageLayout
      title="Vendas"
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder="Buscar por número, cliente ou vendedor..."
      addLabel="Nova venda"
      onAdd={openNewDialog}
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-48">
          <FormSelect
            label="Filtrar por status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos os status</option>
            <option value="OPEN">{SALE_STATUS_LABELS.OPEN}</option>
            <option value="DONE">{SALE_STATUS_LABELS.DONE}</option>
            <option value="CANCELLED">{SALE_STATUS_LABELS.CANCELLED}</option>
          </FormSelect>
        </div>

        <div className="w-full sm:w-44">
          <FormField
            label="Data inicial"
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="h-10 [&_input]:h-full"
          />
        </div>

        <div className="w-full sm:w-44">
          <FormField
            label="Data final"
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="h-10 [&_input]:h-full"
          />
        </div>

        {(statusFilter || dateFrom || dateTo) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setStatusFilter("");
              setDateFrom("");
              setDateTo("");
              setPage(1);
            }}
            className="h-10"
          >
            Limpar filtros
          </Button>
        )}
      </div>
      {loading ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando vendas...
        </div>
      ) : sales.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-12 text-center">
          <p className="text-muted-foreground">Nenhuma venda encontrada.</p>
          <Button type="button" className="mt-4" onClick={openNewDialog}>
            <IconPlus size={16} className="mr-1.5" />
            Registrar primeira venda
          </Button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-3">Nº</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Vendedor</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Saldo</th>
                  <th className="px-4 py-3 text-right">Data</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((sale) => (
                  <tr
                    key={sale.id}
                    onClick={() => navigate(`/vendas/${sale.id}`)}
                    className="cursor-pointer border-b border-border/50 transition-colors last:border-0 hover:bg-muted/40"
                  >
                    <td className="px-4 py-3 font-semibold text-primary">#{sale.number}</td>
                    <td className="px-4 py-3 font-medium">{sale.client.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {sale.seller?.full_name ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${saleStatusClasses[sale.status]}`}
                      >
                        {SALE_STATUS_LABELS[sale.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {formatCurrency(sale.total_price)}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {formatCurrency(sale.balance ?? sale.total_price)}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {formatDate(sale.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={page}
            totalCount={totalCount}
            onPageChange={setPage}
            itemLabel="venda(s)"
          />
        </>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Nova venda"
        onSubmit={() => void handleCreate()}
        submitLabel="Criar venda"
        loading={saving}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <SearchableSelect
                label="Cliente"
                value={clientId || null}
                initialLabel={clientLabel}
                onChange={(val, opt) => {
                  setClientId(val ?? "");
                  setClientLabel(opt?.primary ?? "");
                }}
                searchOptions={loadClientsOptions}
                placeholder="Buscar cliente..."
                error={fieldErrors.client_id}
                onCreate={() => setClientDialogOpen(true)}
                createLabel="Novo cliente"
              />
            </div>

            <div>
              <SearchableSelect
                label="Vendedor"
                optional
                value={sellerId || null}
                initialLabel={sellerLabel}
                onChange={(val, opt) => {
                  setSellerId(val ?? "");
                  setSellerLabel(opt?.primary ?? "");
                }}
                searchOptions={loadUsersOptions}
                placeholder="Selecionar vendedor..."
                error={fieldErrors.seller_id}
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-sm font-medium">Produtos</label>
              <Button type="button" variant="outline" size="sm" onClick={addProductRow}>
                <IconPlus size={15} className="mr-1" />
                Adicionar produto
              </Button>
            </div>

            {fieldErrors.products && (
              <p className="mb-2 text-xs text-destructive">{fieldErrors.products}</p>
            )}

            <div className="space-y-3">
              {productRows.map((row) => {
                const qty = Math.max(0, Number.parseInt(row.quantity || "0", 10) || 0);
                const price = Math.max(0, parseDecimalValue(row.price));
                const discount = Math.max(0, parseDecimalValue(row.discount));
                const rowTotal = Math.max(0, price * qty - discount);

                return (
                  <div
                    key={row.key}
                    className="rounded-xl border border-border/70 bg-muted/20 p-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <SearchableSelect
                          label="Produto"
                          value={row.product_id || null}
                          initialLabel={row.label}
                          onChange={(val, opt) => handleSelectProduct(row.key, val, opt)}
                          searchOptions={loadProductsOptions}
                          placeholder="Buscar por ID, nome ou código..."
                          onCreate={() => {
                            setProductDialogRowKey(row.key);
                            setProductDialogOpen(true);
                          }}
                          createLabel="Novo produto"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <FormField
                          label="Qtd"
                          type="number"
                          min={1}
                          value={row.quantity}
                          onChange={(e) => updateProductRow(row.key, { quantity: e.target.value })}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <FormField
                          label="Preço (R$)"
                          inputMode="decimal"
                          value={row.price}
                          onChange={(e) => updateProductRow(row.key, { price: e.target.value })}
                          placeholder="0,00"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <FormField
                          label="Desc. (R$)"
                          inputMode="decimal"
                          value={row.discount}
                          onChange={(e) => updateProductRow(row.key, { discount: e.target.value })}
                          placeholder="0,00"
                        />
                      </div>

                      <div className="flex items-end justify-end sm:col-span-1">
                        {productRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeProductRow(row.key)}
                            className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            aria-label="Remover produto"
                            title="Remover"
                          >
                            <IconTrash size={16} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex justify-end text-xs text-muted-foreground">
                      Subtotal do item:{" "}
                      <span className="ml-1 font-medium text-foreground">
                        {formatCurrency(rowTotal)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex justify-end border-t border-border pt-3 text-sm font-semibold">
              <span className="mr-2 text-muted-foreground">Total da venda:</span>
              <span className="text-primary">{formatCurrency(grandTotal)}</span>
            </div>
          </div>
        </div>
      </Dialog>

      <ClientFormDialog
        open={clientDialogOpen}
        onClose={() => setClientDialogOpen(false)}
        onSaved={handleClientCreated}
      />

      <ProductFormDialog
        open={productDialogOpen}
        onClose={() => {
          setProductDialogOpen(false);
          setProductDialogRowKey(null);
        }}
        onSaved={handleProductCreated}
      />
    </PageLayout>
  );
}
