import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  IconArrowLeft,
  IconLoader2,
  IconPlus,
  IconTrash,
  IconPencil,
  IconDeviceFloppy,
  IconPrinter,
  IconCash,
  IconPaperclip,
  IconUpload,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/layout/Dialog";
import { FormField, FormTextarea } from "@/components/ui/form";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { ProductFormDialog } from "@/components/dialogs/product-form-dialog";
import { PaymentDialog } from "@/components/dialogs/payment-dialog";
import { FiscalDocumentsCard } from "@/components/fiscal/FiscalDocumentsCard";
import {
  getServiceOrder,
  updateServiceOrder,
  changeServiceOrderStatus,
  refundServiceOrderPayment,
  getServiceOrderAttachments,
  uploadServiceOrderAttachment,
  deleteServiceOrderAttachment,
  downloadServiceOrderAttachment,
  STATUS_CLASSES,
  STATUS_LABELS,
  STATUS_TRANSITIONS,
  PAYMENT_METHOD_LABELS,
  type ServiceOrder,
  type ServiceOrderPayment,
  type ServiceOrderStatus,
  type ServiceOrderAttachment,
} from "@/services/serviceOrder.service";
import { getEmployees } from "@/services/employee.service";
import { getUsers } from "@/services/user.service";
import { getServices, type Service } from "@/services/service.service";
import { getProducts, type Product } from "@/services/product.service";
import { formatCurrency, formatDateTime, parseDecimalValue } from "@/lib/format";
import { maskCpfCnpj } from "@/lib/masks";
import { extractApiErrorMessage } from "@/lib/errors";

interface ServiceItemRow {
  key: number;
  service_id: string;
  service_name: string;
  mechanic_id: string;
  mechanic_label?: string;
  price: string;
  discount: string;
  label?: string;
}

interface ProductItemRow {
  key: number;
  product_id: string;
  seller_id: string;
  seller_label?: string;
  quantity: string;
  price: string;
  discount: string;
  label?: string;
}

let rowKey = 0;

const transitionLabels: Partial<Record<ServiceOrderStatus, string>> = {
  IN_PROGRESS: "Iniciar atendimento",
  WAITING_PARTS: "Aguardar peças",
  WAITING_CLIENT: "Aguardar cliente",
  DONE: "Concluir OS",
  CANCELLED: "Cancelar OS",
};

export default function ServiceOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isMechanic = user?.role === "MECHANIC";
  const canManageCatalogServices = user?.role === "ADMIN" || user?.role === "MANAGER";
  const canEditItems = canManageCatalogServices || user?.role === "ATTENDANT";
  const canEdit = canEditItems || isMechanic;

  const [order, setOrder] = useState<ServiceOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [productDialogRowKey, setProductDialogRowKey] = useState<number | null>(null);
  const productCache = useRef(new Map<string, Product>());
  const serviceCache = useRef(new Map<string, Service>());

  const [observations, setObservations] = useState("");
  const [serviceRows, setServiceRows] = useState<ServiceItemRow[]>([]);
  const [productRows, setProductRows] = useState<ProductItemRow[]>([]);
  const [odometer, setOdometer] = useState("");
  const [orderDiscount, setOrderDiscount] = useState("");
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [refundTarget, setRefundTarget] = useState<ServiceOrderPayment | null>(null);
  const [refunding, setRefunding] = useState(false);
  const [attachments, setAttachments] = useState<ServiceOrderAttachment[]>([]);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await getServiceOrder(id);
      setOrder(data);
      setObservations(data.observations ?? "");
      setOdometer(data.odometer != null ? String(data.odometer) : "");
      const parsedDisc = parseDecimalValue(String(data.discount ?? "0"));
      setOrderDiscount(parsedDisc > 0 ? parsedDisc.toFixed(2).replace(".", ",") : "");
      setServiceRows(
        (data.services ?? []).map((item) => ({
          key: ++rowKey,
          service_id: item.service?.id ?? "",
          service_name: "",
          mechanic_id: item.mechanic?.id ?? "",
          mechanic_label: item.mechanic?.name ?? "",
          label: item.service?.name ?? "",
          price: String(item.price),
          discount: String(item.discount ?? 0),
        })),
      );
      setProductRows(
        (data.products ?? []).map((item) => ({
          key: ++rowKey,
          product_id: item.product?.id ?? "",
          seller_id: item.seller?.id ?? "",
          seller_label: item.seller?.full_name ?? "",
          label: item.product?.name ?? "",
          quantity: String(item.quantity),
          price: String(item.price),
          discount: String(item.discount ?? 0),
        })),
      );
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar a ordem de serviço."));
      navigate("/os");
    } finally {
      setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!id) return;
    getServiceOrderAttachments(id)
      .then(setAttachments)
      .catch(() => toast.error("Não foi possível carregar os anexos."));
  }, [id]);

  const searchMechanics = useCallback(async (term: string): Promise<SearchableOption[]> => {
    const list = await getEmployees(term || undefined);
    return list.map((employee) => ({
      id: employee.id,
      primary: employee.name,
      secondary: employee.email ?? undefined,
    }));
  }, []);

  const searchUsers = useCallback(async (term: string): Promise<SearchableOption[]> => {
    const list = await getUsers(term || undefined);
    return list.map((u) => ({
      id: u.id,
      primary: u.full_name,
      secondary: u.email,
    }));
  }, []);

  const searchServices = useCallback(async (term: string): Promise<SearchableOption[]> => {
    const list = await getServices(term || undefined);
    for (const service of list) serviceCache.current.set(service.id, service);
    return list.map((service) => ({
      id: service.id,
      primary: service.name,
      secondary: `R$ ${service.sale_price}`,
    }));
  }, []);

  const searchProducts = useCallback(async (term: string): Promise<SearchableOption[]> => {
    const list = await getProducts(term || undefined);
    for (const product of list) productCache.current.set(product.id, product);
    return list.map((product) => ({
      id: product.id,
      primary: product.name,
      secondary: `ID: ${product.id.slice(0, 8)} • Estoque: ${product.stock_quantity} un.`,
    }));
  }, []);

  function handleProductCreated(product: Product) {
    productCache.current.set(product.id, product);
    if (productDialogRowKey != null) {
      setProductRows((rows) =>
        rows.map((item) =>
          item.key === productDialogRowKey
            ? { ...item, product_id: product.id, label: product.name, price: product.sale_price }
            : item,
        ),
      );
      setProductDialogRowKey(null);
    }
    setProductDialogOpen(false);
  }

  const servicesTotal = serviceRows.reduce(
    (sum, row) => sum + (parseDecimalValue(row.price) - parseDecimalValue(row.discount)),
    0,
  );
  const productsTotal = productRows.reduce(
    (sum, row) => sum + (parseDecimalValue(row.price) * (Number(row.quantity) || 1) - parseDecimalValue(row.discount)),
    0,
  );

  function openPaymentDialog() {
    setPaymentDialogOpen(true);
  }

  async function handleStatusChange(status: ServiceOrderStatus) {
    if (!order) return;
    setSaving(true);
    try {
      const updated = await changeServiceOrderStatus(order.id, status);
      setOrder(updated);
      toast.success(`Status atualizado para "${STATUS_LABELS[status]}".`);

      if (status === "DONE" && !isMechanic) {
        const hasNoPayments = (updated.payments ?? []).length === 0;
        const remainingBalance = parseDecimalValue(String(updated.balance ?? updated.total_price));
        const totalOrderPrice = parseDecimalValue(String(updated.total_price));

        // Abre o modal se nenhum pagamento foi registrado (ou se ainda houver saldo a receber)
        if ((hasNoPayments && totalOrderPrice > 0) || remainingBalance > 0) {
          openPaymentDialog();
          toast.info("Registre a forma de pagamento e o valor recebido para esta OS.");
        }
      }
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível alterar o status."));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdits() {
    if (!order) return;

    if (canEditItems) {
      const invalidService = serviceRows.some(
        (row) => !row.service_id && !row.service_name.trim(),
      );
      const invalidProduct = productRows.some((row) => !row.product_id);
      if (invalidService || invalidProduct) {
        toast.error("Preencha o serviço e o produto em todas as linhas antes de salvar.");
        return;
      }
    }

    setSaving(true);
    try {
      const payload = canEditItems
        ? {
            observations,
            odometer: odometer.trim() ? Number(odometer) : null,
            discount: parseDecimalValue(orderDiscount).toFixed(2),
            services: serviceRows.map((row) => ({
              service_id: row.service_id || null,
              service_name: row.service_id ? undefined : row.service_name.trim() || undefined,
              mechanic_id: row.mechanic_id || null,
              price: parseDecimalValue(row.price).toFixed(2),
              discount: parseDecimalValue(row.discount).toFixed(2),
            })),
            products: productRows.map((row) => ({
              product_id: row.product_id,
              seller_id: row.seller_id || null,
              quantity: Number(row.quantity) || 1,
              price: parseDecimalValue(row.price).toFixed(2),
              discount: parseDecimalValue(row.discount).toFixed(2),
            })),
          }
        : { observations };

      const updated = await updateServiceOrder(order.id, payload);
      setOrder(updated);
      setEditing(false);
      toast.success("Ordem de serviço atualizada.");
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível salvar as alterações."));
    } finally {
      setSaving(false);
    }
  }

  async function handleUpload(file: File | undefined) {
    if (!order || !file) return;
    setUploading(true);
    try {
      await uploadServiceOrderAttachment(order.id, file);
      toast.success("Anexo enviado com sucesso.");
      setAttachments(await getServiceOrderAttachments(order.id));
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível enviar o anexo."));
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteAttachment(attachmentId: string) {
    if (!order) return;
    try {
      await deleteServiceOrderAttachment(order.id, attachmentId);
      setAttachments((items) => items.filter((item) => item.id !== attachmentId));
      toast.success("Anexo removido.");
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível remover o anexo."));
    }
  }

  async function handleOpenAttachment(attachment: ServiceOrderAttachment) {
    if (!order) return;
    try {
      const blob = await downloadServiceOrderAttachment(order.id, attachment.id);
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível abrir o anexo."));
    }
  }

  async function handleConfirmRefund() {
    if (!order || !refundTarget) return;
    setRefunding(true);
    try {
      await refundServiceOrderPayment(order.id, refundTarget.id);
      toast.success("Pagamento estornado.");
      setRefundTarget(null);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível estornar o pagamento."));
    } finally {
      setRefunding(false);
    }
  }

  if (loading || !order) {
    return (
      <main className="flex-1 p-6">
        <div className="flex items-center gap-2 text-muted-foreground">
          <IconLoader2 size={18} className="animate-spin" /> Carregando ordem de serviço...
        </div>
      </main>
    );
  }

  const transitions = STATUS_TRANSITIONS[order.status] ?? [];

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl rounded-2xl border border-border bg-surface shadow-sm">
        {/* 1. CABEÇALHO DA FICHA DA OS */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:p-5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/os")}
              aria-label="Voltar para ordens de serviço"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <IconArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold sm:text-xl">OS #{order.number}</h1>
                <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${STATUS_CLASSES[order.status]}`}>
                  {STATUS_LABELS[order.status]}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Aberta em {formatDateTime(order.opened_at ?? order.created_at)}
                {order.closed_at ? ` · Encerrada em ${formatDateTime(order.closed_at)}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/os/${order.id}/imprimir`}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-muted"
            >
              <IconPrinter size={16} /> Imprimir
            </Link>

            {!editing && canEdit && order.status !== "DONE" && order.status !== "CANCELLED" && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <IconPencil size={16} /> Editar
              </Button>
            )}
          </div>
        </div>

        {/* 2. IDENTIFICAÇÃO: CLIENTE, VEÍCULO E DADOS DO ATENDIMENTO */}
        <section className="grid grid-cols-1 divide-y divide-border border-b border-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          <div className="p-5 sm:px-6">
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Cliente
            </h2>
            <p className="font-medium">{order.client.name}</p>
            <p className="text-sm text-muted-foreground">
              {order.client.document ? maskCpfCnpj(order.client.document) : "Sem documento"}
            </p>
            {order.client.phone && (
              <p className="text-xs text-muted-foreground">{order.client.phone}</p>
            )}
          </div>

          <div className="p-5 sm:px-6">
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Veículo
            </h2>
            <p className="font-medium">
              {order.vehicle.brand} {order.vehicle.model}
            </p>
            <p className="text-sm text-muted-foreground">
              {order.vehicle.license_plate ?? "Sem placa"} ·{" "}
              {order.vehicle.mileage ? `${order.vehicle.mileage} km` : "Sem quilometragem"}
            </p>
          </div>

          <div className="p-5 sm:px-6">
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Dados do Atendimento
            </h2>
            {editing && canEditItems ? (
              <FormField
                label="Quilometragem (km)"
                type="number"
                min={0}
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="Ex.: 120000"
              />
            ) : (
              <>
                <p className="font-medium">
                  {order.odometer != null ? `${order.odometer} km` : "Hodômetro não informado"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Descrição:</span>{" "}
                  {order.description || "—"}
                </p>
              </>
            )}
          </div>
        </section>

        {/* 3. ITENS DA OS: SERVIÇOS E PEÇAS */}
        <section className="border-b border-border p-5 sm:px-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Serviços</h2>
            {editing && canEditItems && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setServiceRows((rows) => [
                    ...rows,
                    { key: ++rowKey, service_id: "", service_name: "", mechanic_id: "", price: "", discount: "" },
                  ])
                }
              >
                <IconPlus size={14} /> Adicionar
              </Button>
            )}
          </div>

          {(editing && canEditItems ? serviceRows.length : (order.services ?? []).length) === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum serviço registrado.</p>
          ) : editing && canEditItems ? (
            <div className="space-y-3">
              {serviceRows.map((row) => (
                <div key={row.key} className="grid grid-cols-1 gap-3 rounded-lg border border-border/50 p-3 sm:grid-cols-2 lg:grid-cols-12">
                  <div className="lg:col-span-4">
                    <SearchableSelect
                      label="Catálogo"
                      optional={canManageCatalogServices}
                      value={row.service_id || null}
                      initialLabel={row.label ?? null}
                      onChange={(id, option) => {
                        const service = id ? serviceCache.current.get(id) : undefined;
                        setServiceRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key
                              ? {
                                  ...item,
                                  service_id: id ?? "",
                                  service_name: "",
                                  label: option?.primary ?? "",
                                  price: service ? service.sale_price : item.price,
                                }
                              : item,
                          ),
                        );
                      }}
                      searchOptions={searchServices}
                      placeholder={
                        canManageCatalogServices
                          ? "Serviço livre ou busque no catálogo..."
                          : "Busque um serviço no catálogo..."
                      }
                    />
                  </div>
                  {canManageCatalogServices && !row.service_id && (
                    <div className="lg:col-span-4">
                      <FormField
                        label="Nome do serviço"
                        value={row.service_name}
                        onChange={(e) =>
                          setServiceRows((rows) =>
                            rows.map((item) =>
                              item.key === row.key ? { ...item, service_name: e.target.value } : item,
                            ),
                          )
                        }
                      />
                    </div>
                  )}
                  <div className={row.service_id || !canManageCatalogServices ? "lg:col-span-3" : "lg:col-span-4"}>
                    <SearchableSelect
                      label="Mecânico"
                      optional
                      value={row.mechanic_id || null}
                      initialLabel={row.mechanic_label || null}
                      onChange={(id, option) =>
                        setServiceRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key
                              ? { ...item, mechanic_id: id ?? "", mechanic_label: option?.primary ?? "" }
                              : item,
                          ),
                        )
                      }
                      searchOptions={searchMechanics}
                      placeholder="Selecione o mecânico..."
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <FormField
                      label="Preço (R$)"
                      value={row.price}
                      inputMode="decimal"
                      onChange={(e) =>
                        setServiceRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key ? { ...item, price: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <FormField
                      label="Desconto (R$)"
                      value={row.discount}
                      inputMode="decimal"
                      onChange={(e) =>
                        setServiceRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key ? { ...item, discount: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="flex items-end justify-end lg:col-span-1">
                    <button
                      type="button"
                      onClick={() => setServiceRows((rows) => rows.filter((item) => item.key !== row.key))}
                      aria-label="Remover serviço"
                      className="mb-1 rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <IconTrash size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-3">Serviço</th>
                    <th className="py-2 pr-3">Mecânico</th>
                    <th className="py-2 pr-3 text-right">Preço</th>
                    <th className="py-2 pr-3 text-right">Desconto</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(order.services ?? []).map((item) => (
                    <tr key={item.id} className="border-b border-border/50 last:border-0">
                      <td className="py-2 pr-3">{item.service?.name ?? "Serviço"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{item.mechanic?.name ?? "—"}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{formatCurrency(item.price)}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{formatCurrency(item.discount ?? 0)}</td>
                      <td className="py-2 text-right font-medium whitespace-nowrap">{formatCurrency(item.total_price ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="border-b border-border p-5 sm:px-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Peças</h2>
            {editing && canEditItems && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setProductRows((rows) => [
                    ...rows,
                    { key: ++rowKey, product_id: "", seller_id: "", quantity: "1", price: "", discount: "" },
                  ])
                }
              >
                <IconPlus size={14} /> Adicionar
              </Button>
            )}
          </div>

          {(editing && canEditItems ? productRows.length : (order.products ?? []).length) === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma peça registrada.</p>
          ) : editing && canEditItems ? (
            <div className="space-y-3">
              {productRows.map((row) => (
                <div key={row.key} className="grid grid-cols-1 gap-3 rounded-lg border border-border/50 p-3 sm:grid-cols-2 lg:grid-cols-12">
                  <div className="lg:col-span-3">
                    <SearchableSelect
                      label="Produto"
                      value={row.product_id || null}
                      initialLabel={row.label ?? null}
                      onChange={(id, option) => {
                        const product = id ? productCache.current.get(id) : undefined;
                        setProductRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key
                              ? {
                                  ...item,
                                  product_id: id ?? "",
                                  label: option?.primary ?? "",
                                  price: product ? product.sale_price : item.price,
                                }
                              : item,
                          ),
                        );
                      }}
                      searchOptions={searchProducts}
                      placeholder="Digite o ID, nome ou código do produto..."
                      createLabel="Novo produto"
                      onCreate={() => {
                        setProductDialogRowKey(row.key);
                        setProductDialogOpen(true);
                      }}
                    />
                  </div>
                  <div className="lg:col-span-3">
                    <SearchableSelect
                      label="Vendedor (Atendente)"
                      optional
                      value={row.seller_id || null}
                      initialLabel={row.seller_label || null}
                      onChange={(id, option) =>
                        setProductRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key
                              ? { ...item, seller_id: id ?? "", seller_label: option?.primary ?? "" }
                              : item,
                          ),
                        )
                      }
                      searchOptions={searchUsers}
                      placeholder="Selecione o vendedor..."
                    />
                  </div>
                  <div className="lg:col-span-1">
                    <FormField
                      label="Qtd."
                      type="number"
                      min={1}
                      value={row.quantity}
                      onChange={(e) =>
                        setProductRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key ? { ...item, quantity: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <FormField
                      label="Preço (R$)"
                      value={row.price}
                      inputMode="decimal"
                      onChange={(e) =>
                        setProductRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key ? { ...item, price: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <FormField
                      label="Desconto (R$)"
                      value={row.discount}
                      inputMode="decimal"
                      onChange={(e) =>
                        setProductRows((rows) =>
                          rows.map((item) =>
                            item.key === row.key ? { ...item, discount: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="flex items-end justify-end lg:col-span-1">
                    <button
                      type="button"
                      onClick={() => setProductRows((rows) => rows.filter((item) => item.key !== row.key))}
                      aria-label="Remover peça"
                      className="mb-1 rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <IconTrash size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-3">Produto</th>
                    <th className="py-2 pr-3">Vendedor</th>
                    <th className="py-2 pr-3 text-right">Qtd.</th>
                    <th className="py-2 pr-3 text-right">Preço</th>
                    <th className="py-2 pr-3 text-right">Desconto</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(order.products ?? []).map((item) => (
                    <tr key={item.id} className="border-b border-border/50 last:border-0">
                      <td className="py-2 pr-3">{item.product?.name ?? "Produto"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{item.seller?.full_name ?? "—"}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{item.quantity}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{formatCurrency(item.price)}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{formatCurrency(item.discount ?? 0)}</td>
                      <td className="py-2 text-right font-medium whitespace-nowrap">{formatCurrency(item.total_price ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 4. OBSERVAÇÕES, ANEXOS E HISTÓRICO LADO A LADO */}
        <section className="grid grid-cols-1 divide-y divide-border border-b border-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <div className="divide-y divide-border">
            <div className="p-5 sm:px-6">
              <h2 className="mb-2 font-semibold">Observações internas</h2>
              {editing ? (
                <FormTextarea
                  label=""
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Observações internas"
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {order.observations || "Sem observações."}
                </p>
              )}
            </div>

            <div className="p-5 sm:px-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-semibold">
                  <IconPaperclip size={18} /> Anexos
                </h2>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-muted">
                  <IconUpload size={16} />
                  {uploading ? "Enviando..." : "Enviar anexo"}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*,.pdf"
                    disabled={uploading}
                    onChange={(e) => {
                      void handleUpload(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>

              {attachments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum anexo enviado.</p>
              ) : (
                <ul className="space-y-2">
                  {attachments.map((attachment) => (
                    <li key={attachment.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/50 px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => void handleOpenAttachment(attachment)}
                          className="block max-w-full truncate text-left font-medium text-primary hover:underline"
                        >
                          {attachment.description ?? "Anexo"}
                        </button>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(attachment.created_at)}
                          {attachment.uploaded_by_name ? ` · ${attachment.uploaded_by_name}` : ""}
                        </p>
                      </div>
                      {(user?.role === "ADMIN" || user?.role === "MANAGER") && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteAttachment(attachment.id)}
                          aria-label="Remover anexo"
                          title="Remover"
                          className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <IconTrash size={16} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="p-5 sm:px-6">
            <h2 className="mb-4 font-semibold">Histórico</h2>
            {(order.events ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum evento registrado.</p>
            ) : (
              <ol className="space-y-3">
                {(order.events ?? []).map((event) => (
                  <li key={event.id} className="flex items-start gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    <div>
                      <p>{event.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(event.created_at)}
                        {event.created_by_name ? ` · ${event.created_by_name}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>

        {/* 5. NOTAS FISCAIS DA OS */}
        <FiscalDocumentsCard
          serviceOrderId={order.id}
          hasProducts={(order.products ?? []).length > 0}
          hasServices={(order.services ?? []).length > 0}
          isCancelled={order.status === "CANCELLED"}
        />

        {/* 6. FINANCEIRO UNIFICADO NO FINAL: PAGAMENTOS (ESQUERDA) + RESUMO (DIREITA) */}
        <section className="grid grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          <div className="p-5 sm:px-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <IconCash size={18} /> Pagamentos
              </h2>
              {!isMechanic && order.status !== "CANCELLED" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openPaymentDialog()}
                >
                  Registrar pagamento
                </Button>
              )}
            </div>

            {(order.payments ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum pagamento registrado.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2 pr-2">Data</th>
                      <th className="py-2 pr-2">Forma / Destino</th>
                      <th className="py-2 pr-2 text-right">Valor</th>
                      <th className="py-2 pr-2 text-right">Líquido</th>
                      <th className="py-2 print:hidden" />
                    </tr>
                  </thead>
                  <tbody>
                    {(order.payments ?? []).map((payment) => {
                      const feeVal = parseDecimalValue(payment.fee_amount);
                      return (
                        <tr key={payment.id} className="border-b border-border/50 last:border-0">
                          <td className="py-2.5 pr-2 align-top">
                            <div>{formatDateTime(payment.paid_at)}</div>
                            {payment.created_by_name && (
                              <div className="text-xs text-muted-foreground">
                                {payment.created_by_name}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pr-2 align-top">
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
                          <td className="py-2.5 pr-2 text-right align-top font-medium">
                            {formatCurrency(payment.amount)}
                          </td>
                          <td className="py-2.5 pr-2 text-right align-top">
                            <div className="font-medium">{formatCurrency(payment.net_amount)}</div>
                            {feeVal > 0 && (
                              <div className="text-xs text-muted-foreground">
                                -{formatCurrency(payment.fee_amount)}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 text-right align-top print:hidden">
                            {(user?.role === "ADMIN" || user?.role === "MANAGER") && (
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
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Serviços</span>
                  <span>
                    {formatCurrency(
                      editing && canEditItems
                        ? servicesTotal
                        : (order.services ?? []).reduce((s, i) => s + Number(i.total_price ?? 0), 0),
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Peças</span>
                  <span>
                    {formatCurrency(
                      editing && canEditItems
                        ? productsTotal
                        : (order.products ?? []).reduce((s, i) => s + Number(i.total_price ?? 0), 0),
                    )}
                  </span>
                </div>
                {editing && canEditItems ? (
                  <div className="pt-1">
                    <FormField
                      label="Desconto da OS (R$)"
                      optional
                      inputMode="decimal"
                      value={orderDiscount}
                      onChange={(e) => setOrderDiscount(e.target.value)}
                      placeholder="0,00"
                    />
                  </div>
                ) : parseDecimalValue(String(order.discount ?? "0")) > 0 ? (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Desconto da OS</span>
                    <span>-{formatCurrency(order.discount ?? 0)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between border-t border-border pt-2 font-semibold">
                  <span>Total da OS</span>
                  <span>
                    {formatCurrency(
                      editing && canEditItems
                        ? Math.max(0, servicesTotal + productsTotal - parseDecimalValue(orderDiscount))
                        : order.total_price,
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Pago</span>
                  <span>{formatCurrency(order.paid_total ?? 0)}</span>
                </div>
                {parseDecimalValue(String(order.total_fees ?? "0")) > 0 && (
                  <>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Taxas de maquininha</span>
                      <span>-{formatCurrency(order.total_fees ?? 0)}</span>
                    </div>
                    <div className="flex justify-between text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <span>Líquido recebido</span>
                      <span>{formatCurrency(order.net_paid_total ?? 0)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between border-t border-border pt-2 font-semibold">
                  <span>Saldo</span>
                  <span>{formatCurrency(order.balance ?? order.total_price)}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. RODAPÉ INTEGRADO DE AÇÕES / TRANSIÇÕES DE STATUS */}
        {(editing || transitions.length > 0) && (
          <div className="flex flex-wrap justify-end gap-2 rounded-b-2xl border-t border-border bg-muted/20 px-4 py-3 sm:px-6 sm:py-4">
            {editing ? (
              <>
                <Button variant="outline" onClick={() => void load().then(() => setEditing(false))}>
                  {isMechanic ? "Cancelar" : "Cancelar edição"}
                </Button>
                <Button onClick={() => void handleSaveEdits()} loading={saving}>
                  <IconDeviceFloppy size={16} /> Salvar alterações
                </Button>
              </>
            ) : (
              transitions.map((status) => (
                <Button
                  key={status}
                  variant={status === "CANCELLED" ? "destructive" : "default"}
                  loading={saving}
                  onClick={() => {
                    if (status === "CANCELLED") {
                      setCancelOpen(true);
                    } else {
                      void handleStatusChange(status);
                    }
                  }}
                >
                  {transitionLabels[status] ?? STATUS_LABELS[status]}
                </Button>
              ))
            )}
          </div>
        )}
      </div>

      <PaymentDialog
        open={paymentDialogOpen}
        onClose={() => setPaymentDialogOpen(false)}
        order={order}
        onSuccess={load}
      />

      <ProductFormDialog
        open={productDialogOpen}
        onClose={() => {
          setProductDialogOpen(false);
          setProductDialogRowKey(null);
        }}
        onSaved={(product) => product && handleProductCreated(product)}
      />

      <Dialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancelar ordem de serviço"
        onSubmit={() => {
          setCancelOpen(false);
          void handleStatusChange("CANCELLED");
        }}
        submitLabel="Cancelar OS"
        loading={saving}
        destructive
        maxWidth="max-w-md"
      >
        <p className="text-sm">
          Tem certeza que deseja cancelar a <strong>OS #{order.number}</strong>? Esta ação é definitiva.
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
