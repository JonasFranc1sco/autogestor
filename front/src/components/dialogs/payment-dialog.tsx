import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  IconCreditCard,
  IconPlus,
  IconQrcode,
  IconTrash,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/layout/Dialog";
import { FormField, FormSelect } from "@/components/ui/form";
import {
  calculatePaymentFeePreview,
  getPaymentMachines,
  getPixAccounts,
  PAYMENT_METHOD_LABELS,
  type PaymentBatchPayload,
  type PaymentCreatePayload,
  type PaymentMachine,
  type PaymentMethod,
  type PixAccount,
} from "@/services/payment.service";
import {
  registerServiceOrderPayment,
  registerServiceOrderPaymentsBatch,
} from "@/services/serviceOrder.service";
import { extractApiErrorMessage } from "@/lib/errors";
import { formatCurrency, parseDecimalValue, tryParseDecimal } from "@/lib/format";

interface PaymentEntryRow {
  key: number;
  method: PaymentMethod;
  amount: string;
  machine_id: string;
  pix_account_id: string;
  pix_via_machine: boolean;
  installments: number;
  notes: string;
}

export interface PayableRecord {
  id: string;
  discount?: string;
  subtotal_price?: string;
  total_price: string;
  paid_total?: string;
  services?: { total_price?: string | number }[];
  products?: { total_price?: string | number }[];
}

interface PaymentDialogProps {
  open: boolean;
  onClose: () => void;
  order: PayableRecord;
  entityLabel?: string;
  onRegisterSingle?: (id: string, data: PaymentCreatePayload) => Promise<unknown>;
  onRegisterBatch?: (id: string, data: PaymentBatchPayload) => Promise<unknown>;
  onSuccess: () => Promise<void> | void;
}

let entrySeq = 0;

function formatDecimalBR(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

function computeOrderSubtotal(order: PayableRecord): number {
  if (order.subtotal_price != null) {
    return parseDecimalValue(String(order.subtotal_price));
  }
  const servicesSum = (order.services ?? []).reduce(
    (sum, item) => sum + parseDecimalValue(String(item.total_price ?? 0)),
    0,
  );
  const productsSum = (order.products ?? []).reduce(
    (sum, item) => sum + parseDecimalValue(String(item.total_price ?? 0)),
    0,
  );
  if (servicesSum + productsSum > 0) {
    return servicesSum + productsSum;
  }
  return (
    parseDecimalValue(String(order.total_price ?? "0")) +
    parseDecimalValue(String(order.discount ?? "0"))
  );
}

export function PaymentDialog({
  open,
  onClose,
  order,
  entityLabel = "OS",
  onRegisterSingle = registerServiceOrderPayment,
  onRegisterBatch = registerServiceOrderPaymentsBatch,
  onSuccess,
}: PaymentDialogProps) {
  const [machines, setMachines] = useState<PaymentMachine[]>([]);
  const [pixAccounts, setPixAccounts] = useState<PixAccount[]>([]);
  const [discountInput, setDiscountInput] = useState("0,00");
  const [rows, setRows] = useState<PaymentEntryRow[]>([]);
  const [autoSyncAmount, setAutoSyncAmount] = useState(true);
  const [saving, setSaving] = useState(false);

  const defaultMachineId = useMemo(
    () => (machines.find((m) => m.is_default) ?? machines[0])?.id ?? "",
    [machines],
  );
  const defaultPixAccountId = useMemo(
    () => (pixAccounts.find((a) => a.is_default) ?? pixAccounts[0])?.id ?? "",
    [pixAccounts],
  );

  const orderRef = useRef(order);
  orderRef.current = order;

  useEffect(() => {
    if (!open) return;

    const currentOrder = orderRef.current;
    const currentDiscount = parseDecimalValue(String(currentOrder.discount ?? "0"));
    const initialSubtotal = computeOrderSubtotal(currentOrder);
    const initialPaid = parseDecimalValue(String(currentOrder.paid_total ?? "0"));
    const initialBalance = Math.max(0, Math.max(0, initialSubtotal - currentDiscount) - initialPaid);

    setDiscountInput(currentDiscount > 0 ? formatDecimalBR(currentDiscount) : "");
    setAutoSyncAmount(true);
    setRows([
      {
        key: ++entrySeq,
        method: "CASH",
        amount: initialBalance > 0 ? formatDecimalBR(initialBalance) : "",
        machine_id: "",
        pix_account_id: "",
        pix_via_machine: false,
        installments: 1,
        notes: "",
      },
    ]);

    Promise.all([
      getPaymentMachines().catch(() => []),
      getPixAccounts().catch(() => []),
    ]).then(([loadedMachines, loadedPix]) => {
      setMachines(loadedMachines);
      setPixAccounts(loadedPix);
    });
  }, [open, order.id]);

  const subtotal = useMemo(() => computeOrderSubtotal(order), [order]);

  const paidTotal = parseDecimalValue(String(order.paid_total ?? "0"));
  const originalDiscount = parseDecimalValue(String(order.discount ?? "0"));
  const discountValue = Math.max(0, parseDecimalValue(discountInput));
  const finalOrderTotal = Math.max(0, subtotal - discountValue);
  const availableBalance = Math.max(0, finalOrderTotal - paidTotal);

  const rowSummaries = useMemo(() => {
    return rows.map((row) => {
      const amount = parseDecimalValue(row.amount);
      const selectedMachineId =
        row.method === "CREDIT" || row.method === "DEBIT" || (row.method === "PIX" && row.pix_via_machine)
          ? row.machine_id
          : "";
      const machine = machines.find((m) => m.id === selectedMachineId);
      const preview = calculatePaymentFeePreview(amount, machine, row.method, row.installments);
      return { amount, machine, preview };
    });
  }, [rows, machines]);

  const totalPayingNow = rowSummaries.reduce((sum, item) => sum + item.amount, 0);
  const totalFeesNow = rowSummaries.reduce((sum, item) => sum + item.preview.feeAmount, 0);
  const totalNetNow = rowSummaries.reduce((sum, item) => sum + item.preview.netAmount, 0);
  const remainingAfter = availableBalance - totalPayingNow;

  function updateRow(key: number, updater: (row: PaymentEntryRow) => PaymentEntryRow) {
    setRows((current) => current.map((row) => (row.key === key ? updater(row) : row)));
  }

  function handleMethodChange(key: number, nextMethod: PaymentMethod) {
    updateRow(key, (row) => {
      const next: PaymentEntryRow = {
        ...row,
        method: nextMethod,
        installments: nextMethod === "CREDIT" ? row.installments : 1,
        pix_via_machine: false,
      };
      if (nextMethod === "CREDIT" || nextMethod === "DEBIT") {
        next.machine_id = row.machine_id || defaultMachineId;
        next.pix_account_id = "";
      } else if (nextMethod === "PIX") {
        next.pix_account_id = row.pix_account_id || defaultPixAccountId;
        next.machine_id = "";
      } else {
        next.machine_id = "";
        next.pix_account_id = "";
      }
      return next;
    });
  }

  function handleAddPaymentRow() {
    setAutoSyncAmount(false);
    const remaining = Math.max(0, availableBalance - totalPayingNow);
    setRows((current) => [
      ...current,
      {
        key: ++entrySeq,
        method: "PIX",
        amount: remaining > 0 ? formatDecimalBR(remaining) : "",
        machine_id: "",
        pix_account_id: defaultPixAccountId,
        pix_via_machine: false,
        installments: 1,
        notes: "",
      },
    ]);
  }

  function handleDiscountChange(nextValue: string) {
    setDiscountInput(nextValue);
    if (autoSyncAmount && rows.length === 1) {
      const nextDiscount = Math.max(0, parseDecimalValue(nextValue));
      const nextBalance = Math.max(0, Math.max(0, subtotal - nextDiscount) - paidTotal);
      setRows((current) =>
        current.length === 1
          ? [
              {
                ...current[0],
                amount: nextBalance > 0 ? formatDecimalBR(nextBalance) : "",
              },
            ]
          : current,
      );
    }
  }

  function handleFillRemaining(key: number) {
    const othersTotal = rows.reduce(
      (sum, row) => (row.key === key ? sum : sum + parseDecimalValue(row.amount)),
      0,
    );
    const remaining = Math.max(0, availableBalance - othersTotal);
    if (rows.length === 1) {
      setAutoSyncAmount(true);
    }
    updateRow(key, (row) => ({
      ...row,
      amount: remaining > 0 ? formatDecimalBR(remaining) : "",
    }));
  }

  function getInstallmentOptions(machine?: PaymentMachine): number[] {
    const configured = (machine?.fees ?? [])
      .filter((f) => f.method === "CREDIT")
      .map((f) => f.installments);
    const maxConfigured = configured.length > 0 ? Math.max(...configured, 12) : 12;
    const options: number[] = [];
    for (let i = 1; i <= Math.min(24, maxConfigured); i += 1) {
      options.push(i);
    }
    return options;
  }

  async function handleSubmit() {
    const parsedDiscount = discountInput.trim() === "" ? "0.00" : tryParseDecimal(discountInput);
    if (parsedDiscount === null || Number.parseFloat(parsedDiscount) < 0) {
      toast.error("Informe um valor de desconto válido.");
      return;
    }
    if (Number.parseFloat(parsedDiscount) > subtotal) {
      toast.error(`O desconto não pode ser maior que o subtotal da ${entityLabel}.`);
      return;
    }
    if (subtotal - Number.parseFloat(parsedDiscount) < paidTotal) {
      toast.error(`O valor final da ${entityLabel} não pode ficar menor que o valor já pago.`);
      return;
    }

    const preparedPayments: {
      method: PaymentMethod;
      amount: string;
      machine_id?: string | null;
      pix_account_id?: string | null;
      installments?: number;
      notes?: string | null;
    }[] = [];

    for (const row of rows) {
      const amount = tryParseDecimal(row.amount);
      if (amount === null || Number.parseFloat(amount) <= 0) {
        toast.error("Informe um valor de pagamento válido em todas as formas selecionadas.");
        return;
      }

      const useMachine =
        row.method === "CREDIT" ||
        row.method === "DEBIT" ||
        (row.method === "PIX" && row.pix_via_machine);

      const usePixAccount = row.method === "PIX" && !row.pix_via_machine;

      preparedPayments.push({
        method: row.method,
        amount,
        machine_id: useMachine && row.machine_id ? row.machine_id : null,
        pix_account_id: usePixAccount && row.pix_account_id ? row.pix_account_id : null,
        installments: row.method === "CREDIT" ? row.installments : 1,
        notes: row.notes.trim() || null,
      });
    }

    if (totalPayingNow > availableBalance + 0.001) {
      toast.error(
        `O total dos pagamentos (${formatCurrency(totalPayingNow)}) excede o saldo da ${entityLabel} (${formatCurrency(availableBalance)}).`,
      );
      return;
    }

    const discountChanged = Math.abs(Number.parseFloat(parsedDiscount) - originalDiscount) > 0.001;

    setSaving(true);
    try {
      if (preparedPayments.length === 1) {
        await onRegisterSingle(order.id, {
          ...preparedPayments[0],
          ...(discountChanged ? { discount: parsedDiscount } : {}),
        });
        toast.success("Pagamento registrado com sucesso.");
      } else {
        await onRegisterBatch(order.id, {
          ...(discountChanged ? { discount: parsedDiscount } : {}),
          payments: preparedPayments,
        });
        toast.success(`${preparedPayments.length} pagamentos registrados com sucesso.`);
      }
      onClose();
      await onSuccess();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível registrar o pagamento."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Registrar pagamento"
      onSubmit={() => void handleSubmit()}
      submitLabel="Registrar"
      loading={saving}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* RESUMO DO SALDO */}
        <div className="rounded-xl border border-border/70 bg-muted/20 p-4">
          <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3 sm:gap-4">
            <div className="flex items-center justify-between sm:flex-col sm:items-start">
              <span className="text-xs text-muted-foreground">Subtotal dos itens</span>
              <span className="font-medium tabular-nums">{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between sm:flex-col sm:items-start">
              <span className="text-xs text-muted-foreground">Já pago na {entityLabel}</span>
              <span className="font-medium tabular-nums">{formatCurrency(paidTotal)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-border/60 pt-2 sm:flex-col sm:items-start sm:border-t-0 sm:pt-0">
              <span className="text-xs font-medium text-muted-foreground">Saldo a receber</span>
              <span className="text-base font-bold tabular-nums text-primary">
                {formatCurrency(availableBalance)}
              </span>
            </div>
          </div>
          {discountValue > 0 && (
            <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 text-xs text-muted-foreground">
              <span>Desconto aplicado</span>
              <span className="font-medium tabular-nums text-amber-600 dark:text-amber-400">
                - {formatCurrency(discountValue)}
              </span>
            </div>
          )}
        </div>

        {/* FORMAS DE PAGAMENTO (1 OU MAIS) */}
        <div className="space-y-3">
          {rows.map((row, idx) => {
            const summary = rowSummaries[idx];
            const isCard = row.method === "CREDIT" || row.method === "DEBIT";
            const isCredit = row.method === "CREDIT";
            const isPix = row.method === "PIX";

            return (
              <div
                key={row.key}
                className="rounded-xl border border-border bg-surface/60 p-4 space-y-3"
              >
                {rows.length > 1 && (
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Pagamento #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                      aria-label={`Remover pagamento ${idx + 1}`}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormSelect
                    label="Forma de pagamento"
                    id={`payment-method-${idx}`}
                    value={row.method}
                    onChange={(e) => handleMethodChange(row.key, e.target.value as PaymentMethod)}
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
                      <option key={method} value={method}>
                        {PAYMENT_METHOD_LABELS[method]}
                      </option>
                    ))}
                  </FormSelect>

                  <div>
                    <div className="relative">
                      <FormField
                        label="Valor (R$)"
                        id={`payment-amount-${idx}`}
                        value={row.amount}
                        inputMode="decimal"
                        onChange={(e) => {
                          setAutoSyncAmount(false);
                          updateRow(row.key, (current) => ({ ...current, amount: e.target.value }));
                        }}
                        placeholder="0,00"
                      />
                    </div>
                    {availableBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => handleFillRemaining(row.key)}
                        className="mt-1 text-xs font-medium text-primary hover:underline"
                      >
                        Preencher saldo restante
                      </button>
                    )}
                  </div>
                </div>

                {/* MAQUININHA E PARCELAMENTO (CRÉDITO / DÉBITO) */}
                {isCard && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FormSelect
                      label="Maquininha"
                      optional
                      id={`payment-machine-${idx}`}
                      value={row.machine_id}
                      onChange={(e) =>
                        updateRow(row.key, (current) => ({
                          ...current,
                          machine_id: e.target.value,
                        }))
                      }
                    >
                      <option value="">
                        {machines.length === 0
                          ? "Nenhuma maquininha cadastrada"
                          : "Sem maquininha / não informada"}
                      </option>
                      {machines.map((machine) => (
                        <option key={machine.id} value={machine.id}>
                          {machine.name}
                          {machine.acquirer ? ` (${machine.acquirer})` : ""}
                        </option>
                      ))}
                    </FormSelect>

                    {isCredit && (
                      <FormSelect
                        label="Parcelas"
                        id={`payment-installments-${idx}`}
                        value={String(row.installments)}
                        onChange={(e) =>
                          updateRow(row.key, (current) => ({
                            ...current,
                            installments: Number.parseInt(e.target.value, 10) || 1,
                          }))
                        }
                      >
                        {getInstallmentOptions(summary.machine).map((inst) => {
                          const feeRule = summary.machine?.fees.find(
                            (f) => f.method === "CREDIT" && f.installments === inst,
                          );
                          const feeSuffix = feeRule
                            ? ` — taxa ${feeRule.fee_percentage.replace(".", ",")}%`
                            : "";
                          return (
                            <option key={inst} value={inst}>
                              {inst}x{inst === 1 ? " (à vista)" : ""}
                              {feeSuffix}
                            </option>
                          );
                        })}
                      </FormSelect>
                    )}
                  </div>
                )}

                {/* CONTA PIX OU PIX NA MAQUININHA */}
                {isPix && (
                  <div className="space-y-3">
                    {machines.length > 0 && (
                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={row.pix_via_machine}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateRow(row.key, (current) => ({
                              ...current,
                              pix_via_machine: checked,
                              machine_id: checked ? current.machine_id || defaultMachineId : "",
                              pix_account_id: checked ? "" : current.pix_account_id || defaultPixAccountId,
                            }));
                          }}
                        />
                        Recebido via QR Code na maquininha (aplicar taxa da maquininha)
                      </label>
                    )}

                    {row.pix_via_machine ? (
                      <FormSelect
                        label="Maquininha (PIX QR Code)"
                        id={`payment-pix-machine-${idx}`}
                        value={row.machine_id}
                        onChange={(e) =>
                          updateRow(row.key, (current) => ({
                            ...current,
                            machine_id: e.target.value,
                          }))
                        }
                      >
                        <option value="">Selecione a maquininha</option>
                        {machines.map((machine) => {
                          const pixFee = machine.fees.find((f) => f.method === "PIX");
                          return (
                            <option key={machine.id} value={machine.id}>
                              {machine.name}
                              {pixFee ? ` — taxa ${pixFee.fee_percentage.replace(".", ",")}%` : ""}
                            </option>
                          );
                        })}
                      </FormSelect>
                    ) : (
                      <FormSelect
                        label="Conta PIX de destino"
                        optional
                        id={`payment-pix-account-${idx}`}
                        value={row.pix_account_id}
                        onChange={(e) =>
                          updateRow(row.key, (current) => ({
                            ...current,
                            pix_account_id: e.target.value,
                          }))
                        }
                      >
                        <option value="">
                          {pixAccounts.length === 0
                            ? "Nenhuma conta PIX cadastrada"
                            : "Não especificada"}
                        </option>
                        {pixAccounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name}
                            {account.bank_name ? ` (${account.bank_name})` : ""} — {account.pix_key}
                          </option>
                        ))}
                      </FormSelect>
                    )}
                  </div>
                )}

                {/* PREVIEW DA TAXA E VALOR LÍQUIDO */}
                {summary.amount > 0 && (summary.machine || (isPix && row.pix_account_id)) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    {summary.machine ? (
                      <>
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <IconCreditCard size={14} /> {summary.machine.name}
                        </span>
                        {isCredit && row.installments > 1 && (
                          <span>
                            {row.installments}x de {formatCurrency(summary.preview.installmentValue)}
                          </span>
                        )}
                        <span>
                          Taxa ({summary.preview.feePercentage.toFixed(2).replace(".", ",")}%
                          {summary.preview.feeFixed > 0
                            ? ` + ${formatCurrency(summary.preview.feeFixed)}`
                            : ""}
                          ):{" "}
                          <strong className="text-foreground">
                            -{formatCurrency(summary.preview.feeAmount)}
                          </strong>
                        </span>
                        <span>
                          Líquido:{" "}
                          <strong className="text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(summary.preview.netAmount)}
                          </strong>
                        </span>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <IconQrcode size={14} /> Cai na conta:{" "}
                        <strong className="text-foreground">
                          {pixAccounts.find((a) => a.id === row.pix_account_id)?.name}
                        </strong>
                      </span>
                    )}
                  </div>
                )}

                <FormField
                  label="Observação / Comprovante"
                  optional
                  id={`payment-notes-${idx}`}
                  value={row.notes}
                  onChange={(e) =>
                    updateRow(row.key, (current) => ({ ...current, notes: e.target.value }))
                  }
                  placeholder="Ex: NSU, autorização, sinal de entrada..."
                />
              </div>
            );
          })}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddPaymentRow}
            className="w-full"
          >
            <IconPlus size={15} /> Adicionar outra forma de pagamento
          </Button>
        </div>

        {/* DESCONTO NO FECHAMENTO */}
        <div className="rounded-xl border border-border bg-surface/60 p-4">
          <FormField
            label={`Desconto na ${entityLabel} (R$)`}
            optional
            id="checkout-order-discount"
            inputMode="decimal"
            value={discountInput}
            onChange={(e) => handleDiscountChange(e.target.value)}
            placeholder="0,00"
          />
        </div>

        {/* TOTALIZADOR DO LANÇAMENTO */}
        <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-sm space-y-1">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Total sendo registrado agora:</span>
            <span className="font-semibold">{formatCurrency(totalPayingNow)}</span>
          </div>
          {totalFeesNow > 0 && (
            <>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Taxas de maquininha estimadas:</span>
                <span>-{formatCurrency(totalFeesNow)}</span>
              </div>
              <div className="flex justify-between text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <span>Valor líquido no caixa:</span>
                <span>{formatCurrency(totalNetNow)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between border-t border-border/70 pt-1.5 font-medium">
            <span className="text-muted-foreground">
              {remainingAfter > 0.009
                ? "Saldo restante (pagamento parcial):"
                : remainingAfter < -0.009
                  ? "Valor excedente:"
                  : "Situação após registro:"}
            </span>
            <span
              className={
                remainingAfter < -0.009
                  ? "text-destructive"
                  : remainingAfter <= 0.009
                    ? "text-emerald-600 dark:text-emerald-400"
                    : ""
              }
            >
              {remainingAfter <= 0.009 && remainingAfter >= -0.009
                ? `${entityLabel === "OS" ? "OS" : "Venda"} quitada`
                : formatCurrency(Math.abs(remainingAfter))}
            </span>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
