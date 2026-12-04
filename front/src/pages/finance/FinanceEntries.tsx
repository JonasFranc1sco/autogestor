import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  IconCalendar,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconRotateClockwise,
  IconSearch,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/layout/Dialog";
import { FormField, FormSelect, FormTextarea } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";
import {
  createFinancialEntry,
  currentYearMonth,
  deleteFinancialEntry,
  ENTRY_CATEGORY_LABELS,
  ENTRY_STATUS_LABELS,
  ENTRY_TYPE_LABELS,
  firstDayOfMonthISO,
  formatReferenceMonth,
  getFinancialEntries,
  getFinancialEntriesSummary,
  lastDayOfMonthISO,
  localDateISO,
  markFinancialEntryPaid,
  monthRangeISO,
  reopenFinancialEntry,
  shiftYearMonth,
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
  const [dateFrom, setDateFrom] = useState(firstDayOfMonthISO);
  const [dateTo, setDateTo] = useState(lastDayOfMonthISO);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [payTarget, setPayTarget] = useState<FinancialEntry | null>(null);
  const [payMethod, setPayMethod] = useState<string>("");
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

  const todayMonth = currentYearMonth();
  const activeReferenceMonth = dateFrom
    ? dateFrom.slice(0, 7)
    : dateTo
      ? dateTo.slice(0, 7)
      : todayMonth;
  const activeRefShort = formatReferenceMonth(activeReferenceMonth, "short");
  const activeRefLong = formatReferenceMonth(activeReferenceMonth, "long");
  const activeRefTitle = formatReferenceMonth(activeReferenceMonth, "title");
  const isCurrentMonthRange =
    dateFrom === firstDayOfMonthISO() && dateTo === lastDayOfMonthISO();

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
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          reference_month: activeReferenceMonth,
        }),
        getFinancialEntriesSummary({
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          reference_month: activeReferenceMonth,
        }),
      ]);
      setEntries(data.results);
      setTotalCount(data.count);
      setSummary(sum);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar os lançamentos."));
    } finally {
      setLoading(false);
    }
  }, [
    page,
    debouncedSearch,
    typeFilter,
    statusFilter,
    categoryFilter,
    overdueOnly,
    dateFrom,
    dateTo,
    activeReferenceMonth,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  function handleSelectMonth(targetMonth: string) {
    const range = monthRangeISO(targetMonth);
    setDateFrom(range.dateFrom);
    setDateTo(range.dateTo);
    setPage(1);
  }

  function handleDateFromChange(nextFrom: string) {
    setDateFrom(nextFrom);
    if (nextFrom && dateTo && nextFrom > dateTo) {
      setDateTo(nextFrom);
    }
    setPage(1);
  }

  function handleDateToChange(nextTo: string) {
    setDateTo(nextTo);
    if (nextTo && dateFrom && nextTo < dateFrom) {
      setDateFrom(nextTo);
    }
    setPage(1);
  }

  function handleClearDates() {
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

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

  function openMarkPaid(entry: FinancialEntry) {
    setPayTarget(entry);
    setPayMethod(entry.payment_method ?? "");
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
        reference_month: isRecurring ? activeReferenceMonth : undefined,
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

  async function handleConfirmMarkPaid() {
    if (!payTarget) return;
    setSaving(true);
    try {
      const targetRefMonth = payTarget.is_recurring
        ? (payTarget.reference_month ?? activeReferenceMonth)
        : undefined;
      await markFinancialEntryPaid(payTarget.id, {
        payment_method: (payMethod || null) as PaymentMethod | null,
        reference_month: targetRefMonth,
      });
      const actionVerb = payTarget.entry_type === "RECEIVABLE" ? "Recebimento" : "Pagamento";
      if (targetRefMonth) {
        toast.success(
          `${actionVerb} registrado referente a ${formatReferenceMonth(targetRefMonth, "long")}.`,
        );
      } else {
        toast.success(`${actionVerb} registrado com sucesso.`);
      }
      setPayTarget(null);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível baixar o lançamento."));
    } finally {
      setSaving(false);
    }
  }

  async function handleReopen(entry: FinancialEntry) {
    try {
      const targetRefMonth = entry.is_recurring
        ? (entry.reference_month ?? activeReferenceMonth)
        : undefined;
      await reopenFinancialEntry(entry.id, targetRefMonth);
      if (targetRefMonth) {
        toast.success(
          `Baixa referente a ${formatReferenceMonth(targetRefMonth, "long")} estornada — lançamento pendente novamente.`,
        );
      } else {
        toast.success("Lançamento reaberto como pendente.");
      }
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

  const payTargetRefMonth = payTarget?.is_recurring
    ? (payTarget.reference_month ?? activeReferenceMonth)
    : payTarget?.reference_month ?? null;
  const payTargetNextMonth = payTargetRefMonth ? shiftYearMonth(payTargetRefMonth, 1) : null;

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6">
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3.5 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-border bg-background p-1">
            <button
              type="button"
              onClick={() => handleSelectMonth(shiftYearMonth(activeReferenceMonth, -1))}
              className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Mês anterior"
              aria-label="Mês anterior"
            >
              <IconChevronLeft size={16} />
            </button>
            <div className="flex min-w-40 items-center justify-center gap-1.5 px-2.5 text-sm font-semibold">
              <IconCalendar size={15} className="text-primary" />
              <span>{activeRefTitle}</span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectMonth(shiftYearMonth(activeReferenceMonth, 1))}
              className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Próximo mês"
              aria-label="Próximo mês"
            >
              <IconChevronRight size={16} />
            </button>
          </div>

          {!isCurrentMonthRange && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleSelectMonth(todayMonth)}
            >
              Mês atual
            </Button>
          )}

          <span className="text-xs text-muted-foreground">
            Competência das fixas:{" "}
            <strong className="font-medium text-foreground">{activeRefLong}</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 items-end gap-2.5 sm:flex sm:flex-wrap sm:items-end">
          <div className="min-w-0 sm:w-40">
            <FormField
              label="De"
              type="date"
              value={dateFrom}
              onChange={(e) => handleDateFromChange(e.target.value)}
            />
          </div>
          <div className="min-w-0 sm:w-40">
            <FormField
              label="Até"
              type="date"
              value={dateTo}
              onChange={(e) => handleDateToChange(e.target.value)}
            />
          </div>
          {(dateFrom || dateTo) && (
            <Button
              type="button"
              variant="outline"
              onClick={handleClearDates}
              className="col-span-2 w-full sm:col-span-1 sm:w-auto"
              title="Exibir lançamentos de todas as datas"
            >
              <IconX size={15} className="mr-1" />
              Todas as datas
            </Button>
          )}
        </div>
      </div>

      {summary && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs uppercase text-muted-foreground">
              A pagar (pendente • {activeRefShort})
            </p>
            <p className="mt-1 text-2xl font-bold text-destructive">
              {formatCurrency(summary.pending_payables)}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs uppercase text-muted-foreground">
              Despesas fixas ({activeRefShort})
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {formatCurrency(summary.fixed_payables)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Pago: <strong className="text-emerald-600 dark:text-emerald-400">{formatCurrency(summary.fixed_payables_paid)}</strong>
              {" • "}
              Pendente: <strong className="text-foreground">{formatCurrency(summary.fixed_payables_pending)}</strong>
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs uppercase text-muted-foreground">
              A receber (pendente • {activeRefShort})
            </p>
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
          Nenhum lançamento financeiro encontrado para o período selecionado.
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
                  <th className="px-4 py-3">Vencimento / Ref.</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const entryRefMonth = entry.reference_month ?? activeReferenceMonth;
                  const entryRefShort = formatReferenceMonth(entryRefMonth, "short");
                  const entryRefLong = formatReferenceMonth(entryRefMonth, "long");
                  const paidWord = entry.entry_type === "RECEIVABLE" ? "Recebido" : "Pago";

                  return (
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
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                              Fixa mensal
                            </span>
                            <span className="text-xs text-muted-foreground">
                              Ref. {entryRefLong}
                            </span>
                          </div>
                        ) : entry.due_date ? (
                          <div className="flex flex-col items-start gap-0.5">
                            <span className={entry.is_overdue ? "font-semibold text-destructive" : ""}>
                              {formatDate(entry.due_date)}
                            </span>
                            {entry.reference_month && (
                              <span className="text-xs text-muted-foreground">
                                Ref. {entryRefShort}
                              </span>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-0.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              entry.status === "PAID"
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                : entry.is_overdue
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {entry.status === "PAID"
                              ? entry.is_recurring
                                ? `${paidWord} (ref. ${entryRefShort})`
                                : entry.reference_month
                                  ? `${paidWord} (${entryRefShort})`
                                  : paidWord
                              : entry.is_overdue
                                ? "Vencido"
                                : entry.is_recurring && entry.status === "PENDING"
                                  ? `Pendente (${entryRefShort})`
                                  : entry.status_label}
                          </span>
                          {entry.status === "PAID" && entry.paid_at && (
                            <span className="text-xs text-muted-foreground">
                              Em {formatDate(entry.paid_at)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {formatCurrency(entry.amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1">
                          {entry.status === "PENDING" && (
                            <button
                              type="button"
                              onClick={() => openMarkPaid(entry)}
                              className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/10"
                              title={
                                entry.is_recurring
                                  ? `Dar baixa referente a ${entryRefLong}`
                                  : "Dar baixa (Pago/Recebido)"
                              }
                            >
                              <IconCheck size={16} />
                            </button>
                          )}
                          {entry.status === "PAID" && (
                            <button
                              type="button"
                              onClick={() => void handleReopen(entry)}
                              className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-500/10"
                              title={
                                entry.is_recurring
                                  ? `Estornar baixa de ${entryRefLong}`
                                  : "Reabrir como pendente"
                              }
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
                  );
                })}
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

          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap gap-5">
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
                Fixa mensal (repete todo mês)
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={alreadyPaid}
                  onChange={(e) => setAlreadyPaid(e.target.checked)}
                  className="h-4 w-4 rounded border-border"
                />
                {isRecurring
                  ? `Já ${entryType === "RECEIVABLE" ? "recebido" : "pago"} referente a ${activeRefLong}`
                  : "Já pago / recebido"}
              </label>
            </div>
            {isRecurring && (
              <p className="text-xs text-muted-foreground">
                A baixa de despesas fixas vale apenas para o mês de referência selecionado (
                <strong className="font-medium text-foreground">{activeRefLong}</strong>). No mês
                seguinte, o lançamento volta automaticamente para Pendente.
              </p>
            )}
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
        open={payTarget !== null}
        onClose={() => setPayTarget(null)}
        title={
          payTarget?.entry_type === "RECEIVABLE"
            ? "Confirmar recebimento"
            : "Confirmar pagamento"
        }
        onSubmit={() => void handleConfirmMarkPaid()}
        submitLabel={
          payTarget?.is_recurring && payTargetRefMonth
            ? `Confirmar baixa (${formatReferenceMonth(payTargetRefMonth, "short")})`
            : "Confirmar baixa"
        }
        loading={saving}
        maxWidth="max-w-md"
      >
        {payTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-sm">
              <div className="font-semibold text-foreground">{payTarget.description}</div>
              {payTarget.counterparty && (
                <div className="text-xs text-muted-foreground">{payTarget.counterparty}</div>
              )}
              <div className="mt-2 text-lg font-bold text-foreground">
                {formatCurrency(payTarget.amount)}
              </div>
            </div>

            {payTarget.is_recurring && payTargetRefMonth ? (
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-sm">
                <div className="font-semibold text-primary">
                  Referente ao mês de {formatReferenceMonth(payTargetRefMonth, "title")}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Este {payTarget.entry_type === "RECEIVABLE" ? "recebimento" : "pagamento"} será
                  registrado apenas para{" "}
                  <strong className="text-foreground">
                    {formatReferenceMonth(payTargetRefMonth, "long")}
                  </strong>
                  . Em{" "}
                  <strong className="text-foreground">
                    {formatReferenceMonth(payTargetNextMonth, "long")}
                  </strong>
                  , este lançamento fixo voltará automaticamente para Pendente.
                </p>
              </div>
            ) : (
              payTarget.due_date && (
                <div className="text-xs text-muted-foreground">
                  Vencimento: <strong className="text-foreground">{formatDate(payTarget.due_date)}</strong>
                  {payTargetRefMonth && (
                    <>
                      {" "}
                      • Referente a{" "}
                      <strong className="text-foreground">
                        {formatReferenceMonth(payTargetRefMonth, "long")}
                      </strong>
                    </>
                  )}
                </div>
              )
            )}

            <FormSelect
              label="Forma de pagamento (opcional)"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
            >
              <option value="">—</option>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </FormSelect>
          </div>
        )}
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
