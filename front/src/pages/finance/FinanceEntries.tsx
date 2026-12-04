import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  IconCheck,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconRotateClockwise,
  IconSearch,
  IconTrash,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/layout/Dialog";
import { FormField, FormSelect, FormTextarea } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";
import {
  createFinancialEntry,
  deleteFinancialEntry,
  ENTRY_CATEGORY_LABELS,
  ENTRY_STATUS_LABELS,
  ENTRY_TYPE_LABELS,
  getFinancialEntries,
  getFinancialEntriesSummary,
  localDateISO,
  markFinancialEntryPaid,
  reopenFinancialEntry,
  updateFinancialEntry,
  type FinancialEntriesSummary,
  type FinancialEntry,
  type FinancialEntryCategory,
  type FinancialEntryType,
} from "@/services/finance.service";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/services/payment.service";
import { formatCurrency, formatDate, parseDecimalValue } from "@/lib/format";
import { extractApiErrorMessage } from "@/lib/errors";

export default function FinanceEntriesPage() {
  const [entries, setEntries] = useState<FinancialEntry[]>([]);
  const [summary, setSummary] = useState<FinancialEntriesSummary | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinancialEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const [entryType, setEntryType] = useState<FinancialEntryType>("PAYABLE");
  const [category, setCategory] = useState<FinancialEntryCategory>("FIXED_EXPENSE");
  const [isRecurring, setIsRecurring] = useState(true);
  const [alreadyPaid, setAlreadyPaid] = useState(false);
  const [description, setDescription] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (search === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, sum] = await Promise.all([
        getFinancialEntries({
          page,
          search: debouncedSearch || undefined,
          entry_type: typeFilter || undefined,
          status: statusFilter || undefined,
          category: categoryFilter || undefined,
          overdue_only: overdueOnly || undefined,
        }),
        getFinancialEntriesSummary(),
      ]);
      setEntries(data.results);
      setTotalCount(data.count);
      setSummary(sum);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar os lançamentos."));
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, typeFilter, statusFilter, categoryFilter, overdueOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setEditingId(null);
    setEntryType("PAYABLE");
    setCategory("FIXED_EXPENSE");
    setIsRecurring(true);
    setAlreadyPaid(false);
    setDescription("");
    setCounterparty("");
    setAmount("");
    setDueDate("");
    setPaymentMethod("");
    setNotes("");
    setDialogOpen(true);
  }

  function openEdit(entry: FinancialEntry) {
    setEditingId(entry.id);
    setEntryType(entry.entry_type);
    setCategory(entry.category);
    setIsRecurring(entry.is_recurring);
    setAlreadyPaid(entry.status === "PAID");
    setDescription(entry.description);
    setCounterparty(entry.counterparty ?? "");
    setAmount(entry.amount.replace(".", ","));
    setDueDate(entry.due_date ?? "");
    setPaymentMethod(entry.payment_method ?? "");
    setNotes(entry.notes ?? "");
    setDialogOpen(true);
  }

  function handleCategoryChange(nextCategory: FinancialEntryCategory) {
    setCategory(nextCategory);
    if (nextCategory === "FIXED_EXPENSE") {
      setIsRecurring(true);
      setDueDate("");
    } else if (!editingId) {
      setIsRecurring(false);
      if (!dueDate) setDueDate(localDateISO());
    }
  }

  async function handleSave() {
    const val = parseDecimalValue(amount);
    if (!description.trim() || val <= 0) {
      toast.error("Preencha descrição e um valor maior que zero.");
      return;
    }
    if (!isRecurring && !dueDate) {
      toast.error("Informe o vencimento ou marque o lançamento como fixo mensal.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        entry_type: entryType,
        category,
        is_recurring: isRecurring,
        status: alreadyPaid ? ("PAID" as const) : ("PENDING" as const),
        description: description.trim(),
        counterparty: counterparty.trim() || null,
        amount: val.toFixed(2),
        due_date: isRecurring ? null : dueDate,
        payment_method: (paymentMethod || null) as PaymentMethod | null,
        notes: notes.trim() || null,
      };
      if (editingId) {
        await updateFinancialEntry(editingId, payload);
        toast.success("Lançamento atualizado com sucesso.");
      } else {
        await createFinancialEntry(payload);
        toast.success("Lançamento cadastrado com sucesso.");
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível salvar o lançamento."));
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkPaid(id: string) {
    try {
      await markFinancialEntryPaid(id);
      toast.success("Lançamento baixado como pago/recebido.");
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível baixar o lançamento."));
    }
  }

  async function handleReopen(id: string) {
    try {
      await reopenFinancialEntry(id);
      toast.success("Lançamento reaberto como pendente.");
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível reabrir o lançamento."));
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteFinancialEntry(deleteTarget.id);
      toast.success("Lançamento excluído.");
      setDeleteTarget(null);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível excluir o lançamento."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold sm:text-xl">Contas a Pagar e Receber</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Controle de folha de pagamento, despesas fixas mensais, fornecedores e recebimentos
          </p>
        </div>
        <Button type="button" onClick={openNew} className="w-full sm:w-auto">
          <IconPlus size={16} className="mr-1.5" />
          Novo lançamento
        </Button>
      </header>

      {summary && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs uppercase text-muted-foreground">A pagar (pendente)</p>
            <p className="mt-1 text-2xl font-bold text-destructive">
              {formatCurrency(summary.pending_payables)}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs uppercase text-muted-foreground">Despesas fixas mensais</p>
            <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {formatCurrency(summary.fixed_payables)}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs uppercase text-muted-foreground">A receber (pendente)</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatCurrency(summary.pending_receivables)}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs uppercase text-muted-foreground">Vencidos em aberto</p>
            <p className="mt-1 text-2xl font-bold text-destructive">
              {formatCurrency(summary.overdue_payables)}
            </p>
          </div>
        </div>
      )}

      <div className="mb-4 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:w-64">
          <IconSearch
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            placeholder="Buscar descrição ou fornecedor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:contents">
          <div className="w-full sm:w-36">
            <FormSelect
              label=""
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todos os tipos</option>
              <option value="PAYABLE">{ENTRY_TYPE_LABELS.PAYABLE}</option>
              <option value="RECEIVABLE">{ENTRY_TYPE_LABELS.RECEIVABLE}</option>
            </FormSelect>
          </div>

          <div className="w-full sm:w-40">
            <FormSelect
              label=""
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todos os status</option>
              <option value="PENDING">{ENTRY_STATUS_LABELS.PENDING}</option>
              <option value="PAID">{ENTRY_STATUS_LABELS.PAID}</option>
              <option value="CANCELLED">{ENTRY_STATUS_LABELS.CANCELLED}</option>
            </FormSelect>
          </div>
        </div>

        <div className="w-full sm:w-48">
          <FormSelect
            label=""
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas as categorias</option>
            {Object.entries(ENTRY_CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </FormSelect>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => {
              setOverdueOnly(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 rounded border-border"
          />
          Apenas vencidos
        </label>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <IconLoader2 size={24} className="mr-2 animate-spin" />
          Carregando lançamentos...
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-12 text-center text-muted-foreground">
          Nenhum lançamento financeiro encontrado.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Descrição</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Vencimento</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-border/50 last:border-0">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          entry.entry_type === "RECEIVABLE"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {entry.entry_type_label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{entry.description}</div>
                      {entry.counterparty && (
                        <div className="text-xs text-muted-foreground">{entry.counterparty}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{entry.category_label}</td>
                    <td className="px-4 py-3">
                      {entry.is_recurring ? (
                        <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          Fixa mensal
                        </span>
                      ) : entry.due_date ? (
                        <span className={entry.is_overdue ? "font-semibold text-destructive" : ""}>
                          {formatDate(entry.due_date)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          entry.status === "PAID"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : entry.is_overdue
                              ? "bg-destructive/10 text-destructive"
                              : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {entry.is_overdue ? "Vencido" : entry.status_label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {formatCurrency(entry.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        {entry.status === "PENDING" && (
                          <button
                            type="button"
                            onClick={() => void handleMarkPaid(entry.id)}
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/10"
                            title="Dar baixa (Pago/Recebido)"
                          >
                            <IconCheck size={16} />
                          </button>
                        )}
                        {entry.status === "PAID" && (
                          <button
                            type="button"
                            onClick={() => void handleReopen(entry.id)}
                            className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-500/10"
                            title="Reabrir como pendente"
                          >
                            <IconRotateClockwise size={16} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(entry)}
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                          title="Editar"
                        >
                          <IconPencil size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(entry)}
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          title="Excluir"
                        >
                          <IconTrash size={16} />
                        </button>
                      </div>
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
            itemLabel="lançamento(s)"
          />
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingId ? "Editar lançamento financeiro" : "Novo lançamento financeiro"}
        onSubmit={() => void handleSave()}
        submitLabel={editingId ? "Salvar alterações" : "Salvar"}
        loading={saving}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormSelect
              label="Tipo"
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as FinancialEntryType)}
            >
              <option value="PAYABLE">{ENTRY_TYPE_LABELS.PAYABLE}</option>
              <option value="RECEIVABLE">{ENTRY_TYPE_LABELS.RECEIVABLE}</option>
            </FormSelect>

            <FormSelect
              label="Categoria"
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value as FinancialEntryCategory)}
            >
              {Object.entries(ENTRY_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </FormSelect>
          </div>

          <FormField
            label="Descrição"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Aluguel, Folha de pagamento, Compra de peças..."
          />

          <FormField
            label="Fornecedor / Pessoa"
            optional
            value={counterparty}
            onChange={(e) => setCounterparty(e.target.value)}
            placeholder="Nome do fornecedor ou destinatário"
          />

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsRecurring(checked);
                  if (checked) setDueDate("");
                  else if (!dueDate) setDueDate(localDateISO());
                }}
                className="h-4 w-4 rounded border-border"
              />
              Fixa mensal (sem prazo de vencimento)
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={alreadyPaid}
                onChange={(e) => setAlreadyPaid(e.target.checked)}
                className="h-4 w-4 rounded border-border"
              />
              Já pago / recebido
            </label>
          </div>

          <div className={`grid grid-cols-1 gap-4 ${isRecurring ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            <FormField
              label="Valor (R$)"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0,00"
            />

            {!isRecurring && (
              <FormField
                label="Vencimento"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            )}

            <FormSelect
              label="Forma (opcional)"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="">—</option>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </FormSelect>
          </div>

          <FormTextarea
            label="Observações"
            optional
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalhes adicionais"
          />
        </div>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Excluir lançamento"
        onSubmit={() => void handleDeleteConfirm()}
        submitLabel="Excluir"
        loading={saving}
        destructive
        maxWidth="max-w-md"
      >
        <p className="text-sm text-muted-foreground">
          Tem certeza que deseja excluir o lançamento{" "}
          <strong className="text-foreground">{deleteTarget?.description}</strong> (
          {formatCurrency(deleteTarget?.amount ?? 0)})?
        </p>
      </Dialog>
    </main>
  );
}
