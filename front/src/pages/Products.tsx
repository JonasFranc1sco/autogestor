import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { IconCopy, IconLoader2, IconPencil, IconTrash } from "@tabler/icons-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Dialog } from "@/components/layout/Dialog";
import { ProductFormDialog } from "@/components/dialogs/product-form-dialog";
import { Pagination } from "@/components/ui/pagination";
import {
  getProductsPaginated,
  deleteProduct,
  type Product,
} from "@/services/product.service";
import { isInvalidPageError } from "@/services/pagination";
import { formatCurrency } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";
import { useAuth } from "@/contexts/AuthContext";

export default function ProductsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const canManageProducts = user?.role !== "MECHANIC";
  const canDeleteProducts = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [products, setProducts] = useState<Product[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const requestIdRef = useRef(0);

  const load = useCallback(async (targetPage: number, query?: string) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const data = await getProductsPaginated({ page: targetPage, search: query });
      if (requestId !== requestIdRef.current) return;
      setProducts(data.results);
      setTotalCount(data.count);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (targetPage > 1 && isInvalidPageError(error)) {
        setPage((current) => Math.max(1, current - 1));
        return;
      }
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar os produtos."));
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
      setEditing(null);
      setDialogOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setDialogOpen(true);
  }

  function copyProductId(id: string) {
    const shortId = id.slice(0, 8);
    void navigator.clipboard?.writeText(shortId).then(
      () => toast.success(`ID ${shortId} copiado.`),
      () => toast.info(`ID do produto: ${shortId}`),
    );
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProduct(deleteTarget.id);
      toast.success("Produto removido com sucesso.");
      setDeleteTarget(null);
      await load(page, debouncedSearch);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível remover o produto."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageLayout
      title="Produtos"
      searchPlaceholder="Buscar por ID, nome, código de barras ou referência..."
      searchValue={search}
      onSearchChange={setSearch}
      onAdd={canManageProducts ? openCreate : undefined}
      addLabel="Novo Produto"
    >
      <div className="rounded-2xl border border-border bg-surface">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-muted-foreground">
            <IconLoader2 size={18} className="animate-spin" /> Carregando produtos...
          </div>
        ) : products.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {search ? "Nenhum produto encontrado para esta busca." : "Nenhum produto cadastrado ainda."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="px-4 py-3 max-sm:hidden">ID</th>
                    <th className="px-4 py-3">Produto</th>
                    <th className="px-4 py-3 max-sm:hidden">Referência</th>
                    <th className="px-4 py-3">Preço</th>
                    <th className="px-4 py-3">Estoque</th>
                    {canManageProducts && <th className="px-4 py-3 text-right">Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => {
                    const lowStock =
                      product.min_stock_quantity != null && product.stock_quantity <= product.min_stock_quantity;
                    const shortId = product.id.slice(0, 8);
                    return (
                      <tr key={product.id} className="border-b border-border/50 last:border-0 hover:bg-foreground/[0.02]">
                        <td className="px-4 py-3 whitespace-nowrap max-sm:hidden">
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
                        <td className="px-4 py-3">
                          <p className="font-medium">{product.name}</p>
                          <p className="text-xs text-muted-foreground sm:hidden">
                            <span className="font-mono">ID: {shortId}</span>
                            {product.reference_code ? ` · ${product.reference_code}` : ""}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground max-sm:hidden">
                          {product.reference_code ?? "—"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatCurrency(product.sale_price)}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${
                              lowStock ? "bg-status-waiting/10 text-status-waiting" : "bg-status-done/10 text-status-done"
                            }`}
                          >
                            {product.stock_quantity} un.
                          </span>
                        </td>
                        {canManageProducts && (
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEdit(product)}
                                aria-label={`Editar ${product.name}`}
                                title="Editar"
                                className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                              >
                                <IconPencil size={16} />
                              </button>
                              {canDeleteProducts && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(product)}
                                  aria-label={`Remover ${product.name}`}
                                  title="Remover"
                                  className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                >
                                  <IconTrash size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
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
              itemLabel="produto(s)"
            />
          </>
        )}
      </div>

      <ProductFormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        editing={editing}
        onSaved={() => void load(page, debouncedSearch)}
      />

      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Remover produto"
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
