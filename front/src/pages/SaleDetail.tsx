import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  IconArrowLeft,
  IconCash,
  IconCheck,
  IconDeviceFloppy,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/layout/Dialog";
import { FormField } from "@/components/ui/form";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { ProductFormDialog } from "@/components/dialogs/product-form-dialog";
import { PaymentDialog } from "@/components/dialogs/payment-dialog";
import {
  changeSaleStatus,
  deleteSale,
  getSale,
  refundSalePayment,
  registerSalePayment,
  registerSalePaymentsBatch,
  SALE_STATUS_LABELS,
  updateSale,
  type Sale,
} from "@/services/sale.service";
import { PAYMENT_METHOD_LABELS } from "@/services/payment.service";
import { getUsers } from "@/services/user.service";
import { getProducts, type Product } from "@/services/product.service";
import { formatCurrency, formatDateTime, parseDecimalValue } from "@/lib/format";
import { maskCpfCnpj } from "@/lib/masks";
import { extractApiErrorMessage } from "@/lib/errors";
import { saleStatusClasses } from "@/pages/Sales";

interface ProductItemRow {
  key: number;
  product_id: string;
  quantity: string;
  price: string;
  discount: string;
  label?: string;
}

let rowKey = 0;

export default function SaleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdminOrManager = user?.role === "ADMIN" || user?.role === "MANAGER";

  const [sale, setSale] = useState<Sale | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);

  const [sellerId, setSellerId] = useState("");
  const [sellerLabel, setSellerLabel] = useState("");
  const [saleDiscount, setSaleDiscount] = useState("0");
  const [productRows, setProductRows] = useState<ProductItemRow[]>([]);

  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [productDialogRowKey, setProductDialogRowKey] = useState<number | null>(null);
  const productCache = useRef(new Map<string, Product>());

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await getSale(id);
      setSale(data);
      setSellerId(data.seller?.id ?? "");
      setSellerLabel(data.seller?.full_name ?? "");
      setSaleDiscount(String(data.discount ?? "0"));
      setProductRows(
        (data.products ?? []).map((item) => ({
          key: ++rowKey,
          product_id: item.product?.id ?? "",
          label: item.product?.name ?? "",
          quantity: String(item.quantity),
          price: String(item.price),
          discount: String(item.discount ?? 0),
        })),
      );
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar a venda."));
      navigate("/vendas");
    } finally {
      setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => {
    void load();
  }, [load]);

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
      secondary: `${formatCurrency(p.sale_price)} • Estoque: ${p.stock_quantity}`,
    }));
  }, []);

  function addProductRow() {
    setProductRows((prev) => [
      ...prev,
      { key: ++rowKey, product_id: "", quantity: "1", price: "", discount: "0" },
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

  const productsTotal = productRows.reduce((sum, row) => {
    const qty = Math.max(0, Number.parseInt(row.quantity || "0", 10) || 0);
    const price = Math.max(0, parseDecimalValue(row.price));
    const discount = Math.max(0, parseDecimalValue(row.discount));
    return sum + Math.max(0, price * qty - discount);
  }, 0);

  async function handleSave() {
    if (!sale) return;
    const validProducts = productRows.filter((row) => row.product_id);
    if (validProducts.length === 0) {
      toast.error("A venda deve conter ao menos um produto.");
      return;
    }

    setSaving(true);
    try {
      await updateSale(sale.id, {
        seller_id: sellerId || null,
        discount: parseDecimalValue(saleDiscount).toFixed(2),
        products: validProducts.map((row) => ({
          product_id: row.product_id,
          quantity: Number.parseInt(row.quantity, 10) || 1,
          price: parseDecimalValue(row.price).toFixed(2),
          discount: parseDecimalValue(row.discount).toFixed(2),
        })),
      });
      toast.success("Venda atualizada com sucesso.");
      setEditing(false);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível salvar a venda."));
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(newStatus: "DONE" | "CANCELLED") {
    if (!sale) return;
    setSaving(true);
    try {
      const updated = await changeSaleStatus(sale.id, newStatus);
      setSale(updated);
      toast.success(
        newStatus === "DONE" ? "Venda concluída com sucesso." : "Venda cancelada e estoque devolvido.",
      );
      setCancelOpen(false);
      setEditing(false);

      if (newStatus === "DONE") {
        const hasNoPayments = (updated.payments ?? []).length === 0;
        const remainingBalance = parseDecimalValue(String(updated.balance ?? updated.total_price));
        const totalSalePrice = parseDecimalValue(String(updated.total_price));

        if ((hasNoPayments && totalSalePrice > 0) || remainingBalance > 0) {
          setPaymentDialogOpen(true);
          toast.info("Registre a forma de pagamento e o valor recebido para esta venda.");
        }
      }
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível alterar o status da venda."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!sale) return;
    setSaving(true);
    try {
      await deleteSale(sale.id);
      toast.success(`Venda #${sale.number} excluída.`);
      navigate("/vendas");
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível excluir a venda."));
    } finally {
      setSaving(false);
      setDeleteOpen(false);
    }
  }

  async function handleRefund(paymentId: string) {
    if (!sale) return;
    try {
      await refundSalePayment(sale.id, paymentId);
      toast.success("Pagamento estornado.");
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível estornar o pagamento."));
    }
  }

  if (loading || !sale) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        <IconLoader2 size={24} className="mr-2 animate-spin" />
        Carregando venda...
      </div>
    );
  }

  const isClosed = sale.status === "DONE" || sale.status === "CANCELLED";

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/vendas"
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Voltar para vendas"
          >
            <IconArrowLeft size={20} />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold">Venda #{sale.number}</h1>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${saleStatusClasses[sale.status]}`}
              >
                {SALE_STATUS_LABELS[sale.status]}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Aberta em {formatDateTime(sale.opened_at ?? sale.created_at)}
              {sale.closed_at ? ` • Encerrada em ${formatDateTime(sale.closed_at)}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isClosed && !editing && (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
                <IconPencil size={16} className="mr-1.5" />
                Editar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleStatusChange("DONE")}
                disabled={saving}
              >
                <IconCheck size={16} className="mr-1.5" />
                Concluir venda
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-destructive hover:bg-destructive/10"
                onClick={() => setCancelOpen(true)}
                disabled={saving}
              >
                <IconX size={16} className="mr-1.5" />
                Cancelar
              </Button>
            </>
          )}

          {editing && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditing(false);
                  void load();
                }}
              >
                Cancelar edição
              </Button>
              <Button type="button" size="sm" onClick={() => void handleSave()} disabled={saving}>
                <IconDeviceFloppy size={16} className="mr-1.5" />
                {saving ? "Salvando..." : "Salvar"}
              </Button>
            </>
          )}

          {isAdminOrManager && !editing && (sale.payments ?? []).length === 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive hover:bg-destructive/10"
              onClick={() => setDeleteOpen(true)}
            >
              <IconTrash size={16} className="mr-1.5" />
              Excluir
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-border">
        {/* 1. CLIENTE E VENDEDOR */}
        <section className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 sm:px-6">
          <div>
            <p className="text-xs font-medium uppercase text-muted-foreground">Cliente</p>
            <p className="mt-1 font-semibold">{sale.client.name}</p>
            {sale.client.document && (
              <p className="text-xs text-muted-foreground">{maskCpfCnpj(sale.client.document)}</p>
            )}
            {sale.client.phone && (
              <p className="text-xs text-muted-foreground">{sale.client.phone}</p>
            )}
          </div>

          <div>
            <p className="text-xs font-medium uppercase text-muted-foreground">Vendedor</p>
            {editing ? (
              <div className="mt-1">
                <SearchableSelect
                  label=""
                  optional
                  value={sellerId || null}
                  initialLabel={sellerLabel}
                  onChange={(val, opt) => {
                    setSellerId(val ?? "");
                    setSellerLabel(opt?.primary ?? "");
                  }}
                  searchOptions={loadUsersOptions}
                  placeholder="Selecionar vendedor..."
                />
              </div>
            ) : (
              <p className="mt-1 font-semibold">{sale.seller?.full_name ?? "—"}</p>
            )}
          </div>
        </section>

        {/* 2. PRODUTOS */}
        <section className="p-5 sm:px-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Produtos</h2>
            {editing && (
              <Button type="button" variant="outline" size="sm" onClick={addProductRow}>
                <IconPlus size={15} className="mr-1" />
                Adicionar produto
              </Button>
            )}
          </div>

          {editing ? (
            <div className="space-y-3">
              {productRows.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-border/70 bg-muted/20 p-3 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <SearchableSelect
                      label="Produto"
                      value={row.product_id || null}
                      initialLabel={row.label}
                      onChange={(val, opt) => handleSelectProduct(row.key, val, opt)}
                      searchOptions={loadProductsOptions}
                      placeholder="Buscar produto..."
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
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FormField
                      label="Desc. (R$)"
                      inputMode="decimal"
                      value={row.discount}
                      onChange={(e) => updateProductRow(row.key, { discount: e.target.value })}
                    />
                  </div>
                  <div className="flex items-end justify-end sm:col-span-1">
                    {productRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeProductRow(row.key)}
                        className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        aria-label="Remover produto"
                      >
                        <IconTrash size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Produto</th>
                    <th className="py-2 text-right">Qtd</th>
                    <th className="py-2 text-right">Preço</th>
                    <th className="py-2 text-right">Desconto</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(sale.products ?? []).map((item) => (
                    <tr key={item.id} className="border-b border-border/50 last:border-0">
                      <td className="py-2 font-medium">{item.product?.name ?? "Produto"}</td>
                      <td className="py-2 text-right">{item.quantity}</td>
                      <td className="py-2 text-right">{formatCurrency(item.price)}</td>
                      <td className="py-2 text-right">{formatCurrency(item.discount ?? 0)}</td>
                      <td className="py-2 text-right font-medium">
                        {formatCurrency(item.total_price ?? 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 3. PAGAMENTOS + RESUMO FINANCEIRO (IGUAL À OS) */}
        <section className="grid grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          <div className="p-5 sm:px-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <IconCash size={18} /> Pagamentos
              </h2>
              {sale.status !== "CANCELLED" && parseDecimalValue(String(sale.balance ?? sale.total_price)) > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPaymentDialogOpen(true)}
                >
                  Registrar pagamento
                </Button>
              )}
            </div>

            {(sale.payments ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum pagamento registrado.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2">Data</th>
                      <th className="py-2">Forma</th>
                      <th className="py-2 text-right">Valor</th>
                      <th className="py-2 text-right">Líquido</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {(sale.payments ?? []).map((payment) => {
                      const feeVal = parseDecimalValue(String(payment.fee_amount ?? "0"));
                      return (
                        <tr key={payment.id} className="border-b border-border/50 last:border-0">
                          <td className="py-2 text-xs text-muted-foreground">
                            {formatDateTime(payment.paid_at)}
                          </td>
                          <td className="py-2">
                            <div className="font-medium">
                              {PAYMENT_METHOD_LABELS[payment.method]}
                              {payment.method === "CREDIT" && payment.installments > 1
                                ? ` ${payment.installments}x`
                                : ""}
                            </div>
                            {payment.machine && (
                              <div className="text-xs text-muted-foreground">
                                {payment.machine.name}
                                {feeVal > 0 ? ` • Taxa ${formatCurrency(feeVal)}` : ""}
                              </div>
                            )}
                            {payment.pix_account && (
                              <div className="text-xs text-muted-foreground">
                                PIX: {payment.pix_account.name}
                              </div>
                            )}
                            {payment.notes && (
                              <div className="text-xs text-muted-foreground">{payment.notes}</div>
                            )}
                          </td>
                          <td className="py-2 text-right font-medium">
                            {formatCurrency(payment.amount)}
                          </td>
                          <td className="py-2 text-right text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(payment.net_amount)}
                          </td>
                          <td className="py-2 text-right">
                            {isAdminOrManager && (
                              <button
                                type="button"
                                onClick={() => void handleRefund(payment.id)}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                aria-label="Estornar pagamento"
                                title="Estornar"
                              >
                                <IconTrash size={16} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between bg-muted/10 p-5 sm:px-6 lg:col-span-5">
            <div>
              <h2 className="mb-3 font-semibold">Resumo financeiro</h2>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Produtos</span>
                  <span>
                    {formatCurrency(
                      editing
                        ? productsTotal
                        : (sale.subtotal_price ??
                            (sale.products ?? []).reduce(
                              (s, i) => s + Number(i.total_price ?? 0),
                              0,
                            )),
                    )}
                  </span>
                </div>

                {editing ? (
                  <div className="pt-1">
                    <FormField
                      label="Desconto da venda (R$)"
                      optional
                      inputMode="decimal"
                      value={saleDiscount}
                      onChange={(e) => setSaleDiscount(e.target.value)}
                      placeholder="0,00"
                    />
                  </div>
                ) : parseDecimalValue(String(sale.discount ?? "0")) > 0 ? (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Desconto da venda</span>
                    <span>-{formatCurrency(sale.discount ?? 0)}</span>
                  </div>
                ) : null}

                <div className="flex justify-between border-t border-border pt-2 font-semibold">
                  <span>Total da venda</span>
                  <span>
                    {formatCurrency(
                      editing
                        ? Math.max(0, productsTotal - parseDecimalValue(saleDiscount))
                        : sale.total_price,
                    )}
                  </span>
                </div>

                <div className="flex justify-between text-muted-foreground">
                  <span>Pago</span>
                  <span>{formatCurrency(sale.paid_total ?? 0)}</span>
                </div>

                {parseDecimalValue(String(sale.total_fees ?? "0")) > 0 && (
                  <>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Taxas de maquininha</span>
                      <span>-{formatCurrency(sale.total_fees ?? 0)}</span>
                    </div>
                    <div className="flex justify-between text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <span>Líquido recebido</span>
                      <span>{formatCurrency(sale.net_paid_total ?? 0)}</span>
                    </div>
                  </>
                )}

                <div className="flex justify-between border-t border-border pt-2 font-semibold">
                  <span>Saldo</span>
                  <span>{formatCurrency(sale.balance ?? sale.total_price)}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <PaymentDialog
        open={paymentDialogOpen}
        onClose={() => setPaymentDialogOpen(false)}
        order={sale}
        entityLabel="venda"
        onRegisterSingle={registerSalePayment}
        onRegisterBatch={registerSalePaymentsBatch}
        onSuccess={load}
      />

      <ProductFormDialog
        open={productDialogOpen}
        onClose={() => {
          setProductDialogOpen(false);
          setProductDialogRowKey(null);
        }}
        onSaved={handleProductCreated}
      />

      <Dialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancelar venda"
        onSubmit={() => void handleStatusChange("CANCELLED")}
        submitLabel="Confirmar cancelamento"
        loading={saving}
      >
        <p className="text-sm text-muted-foreground">
          Tem certeza que deseja cancelar a <strong>Venda #{sale.number}</strong>? Os produtos
          serão devolvidos automaticamente ao estoque.
        </p>
      </Dialog>

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Excluir venda"
        onSubmit={() => void handleDelete()}
        submitLabel="Excluir"
        loading={saving}
      >
        <p className="text-sm text-muted-foreground">
          Tem certeza que deseja excluir permanentemente a <strong>Venda #{sale.number}</strong>?
        </p>
      </Dialog>
    </div>
  );
}
