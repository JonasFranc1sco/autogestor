import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  IconCreditCard,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconStar,
  IconTrash,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/layout/Dialog";
import { FormField } from "@/components/ui/form";
import {
  createPaymentMachine,
  deletePaymentMachine,
  getPaymentMachines,
  updatePaymentMachine,
  type MachineFeeMethod,
  type PaymentMachine,
  type PaymentMachinePayload,
} from "@/services/payment.service";
import { extractApiErrorMessage } from "@/lib/errors";
import { tryParseDecimal } from "@/lib/format";

interface CreditInstallmentRow {
  installments: number;
  fee_percentage: string;
  fee_fixed: string;
}

function formatPercentInput(value?: string | null): string {
  if (!value) return "";
  const num = Number.parseFloat(value);
  if (!Number.isFinite(num) || num === 0) return "";
  return value.replace(".", ",");
}

export function PaymentMachinesSettings() {
  const [machines, setMachines] = useState<PaymentMachine[]>([]);
  const [loading, setLoading] = useState(true);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentMachine | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [acquirer, setAcquirer] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [debitPercent, setDebitPercent] = useState("");
  const [debitFixed, setDebitFixed] = useState("");
  const [pixPercent, setPixPercent] = useState("");
  const [pixFixed, setPixFixed] = useState("");
  const [creditRows, setCreditRows] = useState<CreditInstallmentRow[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [deleteTarget, setDeleteTarget] = useState<PaymentMachine | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setMachines(await getPaymentMachines());
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar as maquininhas."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreateDialog() {
    setEditing(null);
    setName("");
    setAcquirer("");
    setIsDefault(machines.length === 0);
    setDebitPercent("");
    setDebitFixed("");
    setPixPercent("");
    setPixFixed("");
    setCreditRows([
      { installments: 1, fee_percentage: "", fee_fixed: "" },
      { installments: 2, fee_percentage: "", fee_fixed: "" },
      { installments: 3, fee_percentage: "", fee_fixed: "" },
    ]);
    setErrors({});
    setDialogOpen(true);
  }

  function openEditDialog(machine: PaymentMachine) {
    setEditing(machine);
    setName(machine.name);
    setAcquirer(machine.acquirer ?? "");
    setIsDefault(machine.is_default);

    const debit = machine.fees.find((f) => f.method === "DEBIT" && f.installments === 1);
    const pix = machine.fees.find((f) => f.method === "PIX" && f.installments === 1);
    const credits = machine.fees
      .filter((f) => f.method === "CREDIT")
      .sort((a, b) => a.installments - b.installments)
      .map((f) => ({
        installments: f.installments,
        fee_percentage: formatPercentInput(f.fee_percentage),
        fee_fixed: formatPercentInput(f.fee_fixed),
      }));

    setDebitPercent(formatPercentInput(debit?.fee_percentage));
    setDebitFixed(formatPercentInput(debit?.fee_fixed));
    setPixPercent(formatPercentInput(pix?.fee_percentage));
    setPixFixed(formatPercentInput(pix?.fee_fixed));
    setCreditRows(
      credits.length > 0 ? credits : [{ installments: 1, fee_percentage: "", fee_fixed: "" }],
    );
    setErrors({});
    setDialogOpen(true);
  }

  function handleAddCreditInstallment() {
    const existing = new Set(creditRows.map((r) => r.installments));
    let next = 1;
    while (existing.has(next) && next <= 24) next += 1;
    if (next > 24) {
      toast.info("Limite máximo de 24 parcelas atingido.");
      return;
    }
    setCreditRows((rows) =>
      [...rows, { installments: next, fee_percentage: "", fee_fixed: "" }].sort(
        (a, b) => a.installments - b.installments,
      ),
    );
  }

  function handleGenerate12Installments() {
    setCreditRows((rows) => {
      const byInstallment = new Map(rows.map((r) => [r.installments, r]));
      const result: CreditInstallmentRow[] = [];
      for (let i = 1; i <= 12; i += 1) {
        result.push(byInstallment.get(i) ?? { installments: i, fee_percentage: "", fee_fixed: "" });
      }
      for (const row of rows) {
        if (row.installments > 12) result.push(row);
      }
      return result.sort((a, b) => a.installments - b.installments);
    });
  }

  function parseOptionalDecimal(raw: string): string | null {
    if (!raw.trim()) return "0.00";
    return tryParseDecimal(raw);
  }

  async function handleSave() {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = "Informe o nome da maquininha.";

    const fees: NonNullable<PaymentMachinePayload["fees"]> = [];

    function pushFee(method: MachineFeeMethod, installments: number, pctRaw: string, fixRaw: string, fieldKey: string) {
      const pct = parseOptionalDecimal(pctRaw);
      const fix = parseOptionalDecimal(fixRaw);
      if (pct === null || Number.parseFloat(pct) < 0 || Number.parseFloat(pct) > 100) {
        nextErrors[fieldKey] = "Informe um percentual entre 0 e 100.";
        return;
      }
      if (fix === null || Number.parseFloat(fix) < 0) {
        nextErrors[fieldKey] = "Taxa fixa inválida.";
        return;
      }
      if (pctRaw.trim() !== "" || fixRaw.trim() !== "" || method === "CREDIT") {
        fees.push({
          method,
          installments,
          fee_percentage: pct,
          fee_fixed: fix,
        });
      }
    }

    if (debitPercent.trim() || debitFixed.trim()) {
      pushFee("DEBIT", 1, debitPercent, debitFixed, "debit");
    }
    if (pixPercent.trim() || pixFixed.trim()) {
      pushFee("PIX", 1, pixPercent, pixFixed, "pix");
    }

    const seenInstallments = new Set<number>();
    for (const row of creditRows) {
      if (row.installments < 1 || row.installments > 24) {
        nextErrors.credit = "Parcelas devem estar entre 1x e 24x.";
        break;
      }
      if (seenInstallments.has(row.installments)) {
        nextErrors.credit = `Parcela ${row.installments}x está duplicada.`;
        break;
      }
      seenInstallments.add(row.installments);

      if (row.fee_percentage.trim() !== "" || row.fee_fixed.trim() !== "") {
        pushFee("CREDIT", row.installments, row.fee_percentage, row.fee_fixed, `credit_${row.installments}`);
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload: PaymentMachinePayload = {
      name: name.trim(),
      acquirer: acquirer.trim() || null,
      is_default: isDefault,
      fees,
    };

    setSaving(true);
    try {
      if (editing) {
        await updatePaymentMachine(editing.id, payload);
        toast.success("Maquininha atualizada.");
      } else {
        await createPaymentMachine(payload);
        toast.success("Maquininha cadastrada com sucesso.");
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível salvar a maquininha."));
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deletePaymentMachine(deleteTarget.id);
      toast.success("Maquininha removida.");
      setDeleteTarget(null);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível remover a maquininha."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="max-w-4xl rounded-2xl border border-border bg-surface p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <IconCreditCard size={18} /> Maquininhas e taxas
          </h2>
          <p className="text-xs text-muted-foreground">
            Cadastre suas maquininhas e defina as taxas de débito, crédito parcelado e PIX na maquininha.
          </p>
        </div>
        <Button type="button" onClick={openCreateDialog}>
          <IconPlus size={16} /> Nova maquininha
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <IconLoader2 size={16} className="animate-spin" /> Carregando maquininhas...
        </div>
      ) : machines.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center">
          <p className="text-sm font-medium">Nenhuma maquininha cadastrada</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Cadastre uma maquininha para escolher na finalização das OS e calcular automaticamente as taxas no caixa.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {machines.map((machine) => {
            const debitFee = machine.fees.find((f) => f.method === "DEBIT");
            const pixFee = machine.fees.find((f) => f.method === "PIX");
            const creditFees = machine.fees
              .filter((f) => f.method === "CREDIT")
              .sort((a, b) => a.installments - b.installments);

            return (
              <div
                key={machine.id}
                className="rounded-xl border border-border/80 bg-background/40 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold">{machine.name}</h3>
                      {machine.acquirer && (
                        <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          {machine.acquirer}
                        </span>
                      )}
                      {machine.is_default && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                          <IconStar size={12} /> Padrão
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        <strong>Débito:</strong>{" "}
                        {debitFee ? `${debitFee.fee_percentage.replace(".", ",")}%` : "Sem taxa configurada"}
                      </span>
                      <span>
                        <strong>PIX maquininha:</strong>{" "}
                        {pixFee ? `${pixFee.fee_percentage.replace(".", ",")}%` : "Sem taxa configurada"}
                      </span>
                      <span>
                        <strong>Crédito:</strong>{" "}
                        {creditFees.length > 0
                          ? `${creditFees.length} faixa(s) (${creditFees[0].installments}x: ${creditFees[0].fee_percentage.replace(".", ",")}% até ${creditFees[creditFees.length - 1].installments}x: ${creditFees[creditFees.length - 1].fee_percentage.replace(".", ",")}%)`
                          : "Sem taxas configuradas"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditDialog(machine)}
                    >
                      <IconPencil size={15} /> Editar
                    </Button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(machine)}
                      aria-label={`Remover maquininha ${machine.name}`}
                      className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <IconTrash size={16} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? "Editar maquininha" : "Nova maquininha"}
        onSubmit={() => void handleSave()}
        submitLabel={editing ? "Salvar alterações" : "Cadastrar"}
        loading={saving}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Nome da maquininha"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Stone Balcão 1"
              error={errors.name}
            />
            <FormField
              label="Operadora / Adquirente"
              optional
              value={acquirer}
              onChange={(e) => setAcquirer(e.target.value)}
              placeholder="Ex: Stone, PagBank, Rede"
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            Definir como maquininha padrão na finalização de OS
          </label>

          {/* TAXAS À VISTA: DÉBITO E PIX NA MAQUININHA */}
          <div className="rounded-xl border border-border/70 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Taxas à vista (1x)</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border/50 p-3 space-y-2">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Cartão de débito</p>
                <div className="grid grid-cols-2 gap-2">
                  <FormField
                    label="Taxa (%)"
                    inputMode="decimal"
                    value={debitPercent}
                    onChange={(e) => setDebitPercent(e.target.value)}
                    placeholder="1,39"
                    error={errors.debit}
                  />
                  <FormField
                    label="Fixa (R$)"
                    optional
                    inputMode="decimal"
                    value={debitFixed}
                    onChange={(e) => setDebitFixed(e.target.value)}
                    placeholder="0,00"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-border/50 p-3 space-y-2">
                <p className="text-xs font-semibold uppercase text-muted-foreground">PIX na maquininha</p>
                <div className="grid grid-cols-2 gap-2">
                  <FormField
                    label="Taxa (%)"
                    inputMode="decimal"
                    value={pixPercent}
                    onChange={(e) => setPixPercent(e.target.value)}
                    placeholder="0,75"
                    error={errors.pix}
                  />
                  <FormField
                    label="Fixa (R$)"
                    optional
                    inputMode="decimal"
                    value={pixFixed}
                    onChange={(e) => setPixFixed(e.target.value)}
                    placeholder="0,00"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* CRÉDITO POR PARCELA */}
          <div className="rounded-xl border border-border/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Cartão de crédito — taxa por parcela</h3>
                <p className="text-xs text-muted-foreground">
                  Informe a taxa (%) para cada opção de parcelamento aceita nesta maquininha.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleGenerate12Installments}
                >
                  Gerar 1x a 12x
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddCreditInstallment}
                >
                  <IconPlus size={14} /> Parcela
                </Button>
              </div>
            </div>

            {errors.credit && <p className="text-xs text-destructive">{errors.credit}</p>}

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {creditRows.map((row, idx) => (
                <div
                  key={`${row.installments}-${idx}`}
                  className="grid grid-cols-12 items-end gap-2 rounded-lg border border-border/50 p-2.5"
                >
                  <div className="col-span-3">
                    <FormField
                      label="Parcelas"
                      type="number"
                      min={1}
                      max={24}
                      id={`credit-inst-${idx}`}
                      value={String(row.installments)}
                      onChange={(e) => {
                        const val = Number.parseInt(e.target.value, 10) || 1;
                        setCreditRows((rows) =>
                          rows.map((item, i) => (i === idx ? { ...item, installments: val } : item)),
                        );
                      }}
                    />
                  </div>
                  <div className="col-span-4">
                    <FormField
                      label="Taxa (%)"
                      inputMode="decimal"
                      id={`credit-pct-${idx}`}
                      value={row.fee_percentage}
                      onChange={(e) =>
                        setCreditRows((rows) =>
                          rows.map((item, i) =>
                            i === idx ? { ...item, fee_percentage: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="3,19"
                      error={errors[`credit_${row.installments}`]}
                    />
                  </div>
                  <div className="col-span-4">
                    <FormField
                      label="Taxa fixa (R$)"
                      inputMode="decimal"
                      id={`credit-fix-${idx}`}
                      value={row.fee_fixed}
                      onChange={(e) =>
                        setCreditRows((rows) =>
                          rows.map((item, i) =>
                            i === idx ? { ...item, fee_fixed: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="0,00"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setCreditRows((rows) => rows.filter((_, i) => i !== idx))}
                      aria-label={`Remover parcela ${row.installments}x`}
                      className="mb-1 rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remover maquininha"
        onSubmit={() => void handleConfirmDelete()}
        submitLabel="Remover"
        loading={deleting}
        destructive
        maxWidth="max-w-md"
      >
        <p className="text-sm">
          Deseja remover a maquininha <strong>{deleteTarget?.name}</strong>? Os pagamentos já
          registrados anteriormente permanecerão intactos no histórico.
        </p>
      </Dialog>
    </section>
  );
}
