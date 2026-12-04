import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  IconArrowLeft,
  IconCash,
  IconDeviceFloppy,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/layout/Dialog";
import { FormField } from "@/components/ui/form";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { ProductFormDialog } from "@/components/dialogs/product-form-dialog";
import { PaymentDialog } from "@/components/dialogs/payment-dialog";
import { FiscalDocumentsCard } from "@/components/fiscal/FiscalDocumentsCard";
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
import { PAYMENT_METHOD_LABELS, type Payment } from "@/services/payment.service";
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
  const [refundTarget, setRefundTarget] = useState<Payment | null>(null);
  const [refunding, setRefunding] = useState(false);

  const [sellerId, setSellerId] = useState("");
  const [sellerLabel, setSellerLabel] = useState("");
  const [saleDiscount, setSaleDiscount] = useState("");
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
      const parsedDisc = parseDecimalValue(String(data.discount ?? "0"));
      setSaleDiscount(parsedDisc > 0 ? parsedDisc.toFixed(2).replace(".", ",") : "");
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
      secondary: `ID: ${p.id.slice(0, 8)} • ${formatCurrency(p.sale_price)} • Estoque: ${p.stock_quantity}`,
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

  async function handleConfirmRefund() {
    if (!sale || !refundTarget) return;
    setRefunding(true);
    try {
      await refundSalePayment(sale.id, refundTarget.id);
      toast.success("Pagamento estornado.");
      setRefundTarget(null);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível estornar o pagamento."));
    } finally {
      setRefunding(false);
    }
  }

  if (loading || !sale) {
    return (
      <main className="flex-1 p-6">
        <div className="flex items-center gap-2 text-muted-foreground">
          <IconLoader2 size={18} className="animate-spin" /> Carregando venda...
        </div>
      </main>
    );
  }

  const isClosed = sale.status === "DONE" || sale.status === "CANCELLED";

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl rounded-2xl border border-border bg-surface shadow-sm">
        {/* 1. CABEÇALHO DA FICHA DA VENDA */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:p-5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/vendas")}
              aria-label="Voltar para vendas"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <IconArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold sm:text-xl">Venda #{sale.number}</h1>
                <span
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${saleStatusClasses[sale.status]}`}
                >
                  {SALE_STATUS_LABELS[sale.status]}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Aberta em {formatDateTime(sale.opened_at ?? sale.created_at)}
                {sale.closed_at ? ` · Encerrada em ${formatDateTime(sale.closed_at)}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!editing && !isClosed && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <IconPencil size={16} /> Editar
              </Button>
            )}

            {isAdminOrManager && !editing && (sale.payments ?? []).length === 0 && (
              <Button
                variant="outline"
                className="text-destructive hover:bg-destructive/10"
                onClick={() => setDeleteOpen(true)}
              >
                <IconTrash size={16} /> Excluir
              </Button>
            )}
          </div>
        </div>

        {/* 2. IDENTIFICAÇÃO: CLIENTE E VENDEDOR */}
        <section className="grid grid-cols-1 divide-y divide-border border-b border-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <div className="p-5 sm:px-6">
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Cliente
            </h2>
            <p className="font-medium">{sale.client.name}</p>
            <p className="text-sm text-muted-foreground">
              {sale.client.document ? maskCpfCnpj(sale.client.document) : "Sem documento"}
            </p>
            {sale.client.phone && (
              <p className="mt-0.5 text-xs text-muted-foreground">{sale.client.phone}</p>
            )}
          </div>

          <div className="p-5 sm:px-6">
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Vendedor
            </h2>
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
              <>
                <p className="font-medium">{sale.seller?.full_name ?? "Não informado"}</p>
                {sale.seller?.email && (
                  <p className="text-sm text-muted-foreground">{sale.seller.email}</p>
                )}
              </>
            )}
          </div>
        </section>

        {/* 3. PRODUTOS */}
        <section className="border-b border-border p-5 sm:px-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-semibold">Produtos</h2>
            {editing && (
              <Button type="button" variant="outline" size="sm" onClick={addProductRow}>
                <IconPlus size={14} /> Adicionar
              </Button>
            )}
          </div>

          {editing ? (
            <div className="space-y-3">
              {productRows.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-border/50 p-3 sm:grid-cols-2 lg:grid-cols-12"
                >
                  <div className="sm:col-span-2 lg:col-span-5">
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
                  <div className="lg:col-span-2">
                    <FormField
                      label="Qtd"
                      type="number"
                      min={1}
                      value={row.quantity}
                      onChange={(e) => updateProductRow(row.key, { quantity: e.target.value })}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <FormField
                      label="Preço (R$)"
                      inputMode="decimal"
                      value={row.price}
                      onChange={(e) => updateProductRow(row.key, { price: e.target.value })}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <FormField
                      label="Desconto (R$)"
                      inputMode="decimal"
                      value={row.discount}
                      onChange={(e) => updateProductRow(row.key, { discount: e.target.value })}
                    />
                  </div>
                  <div className="flex items-end justify-end lg:col-span-1">
                    {productRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeProductRow(row.key)}
                        className="mb-1 rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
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
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-4">Produto</th>
                    <th className="py-2 pr-4 text-right">Qtd</th>
                    <th className="py-2 pr-4 text-right">Preço</th>
                    <th className="py-2 pr-4 text-right">Desconto</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(sale.products ?? []).map((item) => (
                    <tr key={item.id} className="border-b border-border/50 last:border-0">
                      <td className="py-2.5 pr-4 font-medium">{item.product?.name ?? "Produto"}</td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">{item.quantity}</td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                        {formatCurrency(item.price)}
                      </td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                        {formatCurrency(item.discount ?? 0)}
                      </td>
                      <td className="py-2.5 text-right font-medium whitespace-nowrap">
                        {formatCurrency(item.total_price ?? 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 4. NOTAS FISCAIS DA VENDA */}
        <FiscalDocumentsCard
          saleId={sale.id}
          hasProducts={(sale.products ?? []).length > 0}
          hasServices={false}
          isCancelled={sale.status === "CANCELLED"}
        />

        {/* 5. FINANCEIRO UNIFICADO: PAGAMENTOS (ESQUERDA) + RESUMO (DIREITA) */}
        <section className="grid grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          <div className="p-5 sm:px-6 lg:col-span-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold">
                <IconCash size={18} /> Pagamentos
              </h2>
              {sale.status !== "CANCELLED" &&
                parseDecimalValue(String(sale.balance ?? sale.total_price)) > 0 && (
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
                <table className="w-full min-w-[460px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2 pr-3">Data</th>
                      <th className="py-2 pr-3">Forma / Destino</th>
                      <th className="py-2 pr-3 text-right">Valor</th>
                      <th className="py-2 pr-2 text-right">Líquido</th>
                      <th className="py-2 print:hidden" />
                    </tr>
                  </thead>
                  <tbody>
                    {(sale.payments ?? []).map((payment) => {
                      const feeVal = parseDecimalValue(String(payment.fee_amount ?? "0"));
                      return (
                        <tr key={payment.id} className="border-b border-border/50 last:border-0">
                          <td className="py-2.5 pr-3 align-top whitespace-nowrap">
                            <div>{formatDateTime(payment.paid_at)}</div>
                            {payment.created_by_name && (
                              <div className="text-xs text-muted-foreground">
                                {payment.created_by_name}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 align-top">
                            <div className="font-medium">
                              {PAYMENT_METHOD_LABELS[payment.method]}
                              {payment.method === "CREDIT" && payment.installments > 1
                                ? ` (${payment.installments}x)`
                                : ""}
                            </div>
                            {payment.machine && (
                              <div className="text-xs text-muted-foreground">
                                Maquininha: {payment.machine.name}
                                {feeVal > 0
                                  ? ` · Taxa ${payment.fee_percentage.replace(".", ",")}%`
                                  : ""}
                              </div>
                            )}
                            {payment.pix_account && (
                              <div className="text-xs text-muted-foreground">
                                Conta PIX: {payment.pix_account.name}
                              </div>
                            )}
                            {payment.notes && (
                              <div className="text-xs text-muted-foreground">{payment.notes}</div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-right align-top font-medium whitespace-nowrap">
                            {formatCurrency(payment.amount)}
                          </td>
                          <td className="py-2.5 pr-2 text-right align-top whitespace-nowrap">
                            <div className="font-medium">{formatCurrency(payment.net_amount)}</div>
                            {feeVal > 0 && (
                              <div className="text-xs text-muted-foreground">
                                -{formatCurrency(payment.fee_amount)}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 text-right align-top print:hidden">
                            {isAdminOrManager && (
                              <button
                                type="button"
                                onClick={() => setRefundTarget(payment)}
                                className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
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
              <div className="space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Produtos</span>
                  <span className="whitespace-nowrap">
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
                  <div className="flex justify-between gap-4 text-emerald-600 dark:text-emerald-400">
                    <span>Desconto da venda</span>
                    <span className="whitespace-nowrap">-{formatCurrency(sale.discount ?? 0)}</span>
                  </div>
                ) : null}

                <div className="flex justify-between gap-4 border-t border-border pt-2 font-semibold">
                  <span>Total da venda</span>
                  <span className="whitespace-nowrap">
                    {formatCurrency(
                      editing
                        ? Math.max(0, productsTotal - parseDecimalValue(saleDiscount))
                        : sale.total_price,
                    )}
                  </span>
                </div>

                <div className="flex justify-between gap-4 text-muted-foreground">
                  <span>Pago</span>
                  <span className="whitespace-nowrap">{formatCurrency(sale.paid_total ?? 0)}</span>
                </div>

                {parseDecimalValue(String(sale.total_fees ?? "0")) > 0 && (
                  <>
                    <div className="flex justify-between gap-4 text-xs text-muted-foreground">
                      <span>Taxas de maquininha</span>
                      <span className="whitespace-nowrap">
                        -{formatCurrency(sale.total_fees ?? 0)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <span>Líquido recebido</span>
                      <span className="whitespace-nowrap">
                        {formatCurrency(sale.net_paid_total ?? 0)}
                      </span>
                    </div>
                  </>
                )}

                <div className="flex justify-between gap-4 border-t border-border pt-2 font-semibold">
                  <span>Saldo</span>
                  <span className="whitespace-nowrap">
                    {formatCurrency(sale.balance ?? sale.total_price)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. RODAPÉ INTEGRADO DE AÇÕES / TRANSIÇÕES DE STATUS */}
        {(editing || !isClosed) && (
          <div className="flex flex-wrap justify-end gap-2 rounded-b-2xl border-t border-border bg-muted/20 px-4 py-3 sm:px-6 sm:py-4">
            {editing ? (
              <>
                <Button variant="outline" onClick={() => void load().then(() => setEditing(false))}>
                  Cancelar edição
                </Button>
                <Button onClick={() => void handleSave()} loading={saving}>
                  <IconDeviceFloppy size={16} /> Salvar alterações
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="destructive"
                  loading={saving}
                  onClick={() => setCancelOpen(true)}
                >
                  Cancelar venda
                </Button>
                <Button
                  variant="default"
                  loading={saving}
                  onClick={() => void handleStatusChange("DONE")}
                >
                  Concluir venda
                </Button>
              </>
            )}
          </div>
        )}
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
        submitLabel="Cancelar venda"
        loading={saving}
        destructive
        maxWidth="max-w-md"
      >
        <p className="text-sm">
          Tem certeza que deseja cancelar a <strong>Venda #{sale.number}</strong>? Os produtos
          serão devolvidos automaticamente ao estoque e esta ação é definitiva.
        </p>
      </Dialog>

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Excluir venda"
        onSubmit={() => void handleDelete()}
        submitLabel="Excluir"
        loading={saving}
        destructive
        maxWidth="max-w-md"
      >
        <p className="text-sm">
          Tem certeza que deseja excluir permanentemente a <strong>Venda #{sale.number}</strong>?
        </p>
      </Dialog>

      <Dialog
        open={refundTarget !== null}
        onClose={() => {
          if (!refunding) setRefundTarget(null);
        }}
        title="Estornar pagamento"
        onSubmit={() => void handleConfirmRefund()}
        submitLabel="Estornar"
        loading={refunding}
        destructive
        maxWidth="max-w-md"
      >
        <p className="text-sm">
          Você tem certeza que deseja estornar esse pagamento?
        </p>
        {refundTarget && (
          <p className="mt-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {PAYMENT_METHOD_LABELS[refundTarget.method]} —{" "}
            <strong className="text-foreground">{formatCurrency(refundTarget.amount)}</strong>
          </p>
        )}
      </Dialog>
    </main>
  );
}
