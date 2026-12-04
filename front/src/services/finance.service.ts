import { api } from "./api";
import { DEFAULT_PAGE_SIZE, type Paginated } from "./pagination";
import { type PaymentMethod } from "./payment.service";

export function localDateISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function firstDayOfMonthISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

export function lastDayOfMonthISO(year?: number, month?: number): string {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth() + 1;
  const lastDay = new Date(y, m, 0).getDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

export function currentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function monthRangeISO(yearMonth: string): { dateFrom: string; dateTo: string } {
  const match = /^(\d{4})-(\d{2})/.exec(yearMonth);
  if (!match) {
    return { dateFrom: firstDayOfMonthISO(), dateTo: lastDayOfMonthISO() };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  return {
    dateFrom: `${year}-${String(month).padStart(2, "0")}-01`,
    dateTo: lastDayOfMonthISO(year, month),
  };
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})/.exec(yearMonth);
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1)
    : new Date();
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}`;
}

const MONTH_NAMES_LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

const MONTH_NAMES_SHORT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

export function formatReferenceMonth(
  yearMonth: string | null | undefined,
  variant: "short" | "long" | "title" = "short",
): string {
  if (!yearMonth) return "";
  const match = /^(\d{4})-(\d{2})/.exec(yearMonth);
  if (!match) return yearMonth;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return yearMonth;
  if (variant === "short") {
    return `${MONTH_NAMES_SHORT[monthIdx]}/${year}`;
  }
  const longName = MONTH_NAMES_LONG[monthIdx];
  if (variant === "title") {
    return `${longName.charAt(0).toUpperCase()}${longName.slice(1)} de ${year}`;
  }
  return `${longName}/${year}`;
}

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

export function downloadCsv(filename: string, rows: string[]) {
  const blob = new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// --- Contas a Pagar e Receber ---

export type FinancialEntryType = "PAYABLE" | "RECEIVABLE";
export type FinancialEntryCategory =
  | "PARTS"
  | "COMMISSION"
  | "PAYROLL"
  | "OUTSOURCED_SERVICE"
  | "FIXED_EXPENSE"
  | "TAXES"
  | "SALES_RECEIVABLE"
  | "OTHER";
export type FinancialEntryStatus = "PENDING" | "PAID" | "CANCELLED";

export const ENTRY_TYPE_LABELS: Record<FinancialEntryType, string> = {
  PAYABLE: "A pagar",
  RECEIVABLE: "A receber",
};

export const ENTRY_CATEGORY_LABELS: Record<FinancialEntryCategory, string> = {
  PARTS: "Peças / Fornecedores",
  COMMISSION: "Comissões",
  PAYROLL: "Folha de pagamento",
  OUTSOURCED_SERVICE: "Serviço terceirizado",
  FIXED_EXPENSE: "Despesa fixa",
  TAXES: "Impostos / Taxas",
  SALES_RECEIVABLE: "Recebimento",
  OTHER: "Outros",
};

export const ENTRY_STATUS_LABELS: Record<FinancialEntryStatus, string> = {
  PENDING: "Pendente",
  PAID: "Pago / Recebido",
  CANCELLED: "Cancelado",
};

export interface FinancialEntry {
  id: string;
  entry_type: FinancialEntryType;
  entry_type_label: string;
  category: FinancialEntryCategory;
  category_label: string;
  status: FinancialEntryStatus;
  status_label: string;
  description: string;
  counterparty: string | null;
  amount: string;
  base_amount?: string;
  is_recurring: boolean;
  due_date: string | null;
  paid_at: string | null;
  is_overdue: boolean;
  reference_month: string | null;
  payment_method: PaymentMethod | null;
  payment_method_label: string | null;
  pix_account: string | null;
  pix_account_name: string | null;
  notes: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface FinancialEntryPayload {
  entry_type: FinancialEntryType;
  category: FinancialEntryCategory;
  status?: FinancialEntryStatus;
  description: string;
  counterparty?: string | null;
  amount: string;
  is_recurring?: boolean;
  due_date?: string | null;
  reference_month?: string;
  payment_method?: PaymentMethod | null;
  pix_account_id?: string | null;
  notes?: string | null;
}

export interface FinancialEntryListParams {
  page?: number;
  page_size?: number;
  search?: string;
  entry_type?: string;
  category?: string;
  status?: string;
  overdue_only?: boolean;
  date_from?: string;
  date_to?: string;
  reference_month?: string;
}

export async function getFinancialEntries(
  params?: FinancialEntryListParams,
): Promise<Paginated<FinancialEntry>> {
  const tz = browserTimeZone();
  const response = await api.get<Paginated<FinancialEntry>>("/api/finance/entries/", {
    params: {
      page: params?.page ?? 1,
      page_size: params?.page_size ?? DEFAULT_PAGE_SIZE,
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.entry_type ? { entry_type: params.entry_type } : {}),
      ...(params?.category ? { category: params.category } : {}),
      ...(params?.status ? { status: params.status } : {}),
      ...(params?.overdue_only ? { overdue_only: "true" } : {}),
      ...(params?.date_from ? { date_from: params.date_from } : {}),
      ...(params?.date_to ? { date_to: params.date_to } : {}),
      ...(params?.reference_month ? { reference_month: params.reference_month } : {}),
      ...(tz ? { tz } : {}),
    },
  });
  return response.data;
}

export async function createFinancialEntry(data: FinancialEntryPayload): Promise<FinancialEntry> {
  const response = await api.post<FinancialEntry>("/api/finance/entries/", data);
  return response.data;
}

export async function updateFinancialEntry(
  id: string,
  data: Partial<FinancialEntryPayload>,
): Promise<FinancialEntry> {
  const response = await api.patch<FinancialEntry>(`/api/finance/entries/${id}/`, data);
  return response.data;
}

export async function deleteFinancialEntry(id: string): Promise<void> {
  await api.delete(`/api/finance/entries/${id}/`);
}

export async function markFinancialEntryPaid(
  id: string,
  options?: { payment_method?: PaymentMethod | null; reference_month?: string },
): Promise<FinancialEntry> {
  const tz = browserTimeZone();
  const response = await api.post<FinancialEntry>(
    `/api/finance/entries/${id}/mark-paid/`,
    {
      ...(options?.payment_method ? { payment_method: options.payment_method } : {}),
      ...(options?.reference_month ? { reference_month: options.reference_month } : {}),
    },
    { params: tz ? { tz } : undefined },
  );
  return response.data;
}

export interface FinancialEntriesSummary {
  reference_month: string;
  pending_payables: string;
  pending_receivables: string;
  overdue_payables: string;
  fixed_payables: string;
  fixed_payables_paid: string;
  fixed_payables_pending: string;
}

export interface FinancialEntriesSummaryParams {
  date_from?: string;
  date_to?: string;
  reference_month?: string;
}

export async function getFinancialEntriesSummary(
  params?: FinancialEntriesSummaryParams,
): Promise<FinancialEntriesSummary> {
  const tz = browserTimeZone();
  const response = await api.get<FinancialEntriesSummary>("/api/finance/entries/summary/", {
    params: {
      ...(params?.date_from ? { date_from: params.date_from } : {}),
      ...(params?.date_to ? { date_to: params.date_to } : {}),
      ...(params?.reference_month ? { reference_month: params.reference_month } : {}),
      ...(tz ? { tz } : {}),
    },
  });
  return response.data;
}

export async function cancelFinancialEntry(id: string): Promise<FinancialEntry> {
  const response = await api.post<FinancialEntry>(`/api/finance/entries/${id}/cancel/`);
  return response.data;
}

export async function reopenFinancialEntry(
  id: string,
  referenceMonth?: string,
): Promise<FinancialEntry> {
  const tz = browserTimeZone();
  const response = await api.post<FinancialEntry>(
    `/api/finance/entries/${id}/reopen/`,
    referenceMonth ? { reference_month: referenceMonth } : {},
    { params: tz ? { tz } : undefined },
  );
  return response.data;
}

// --- Relatórios ---

export interface PeriodRange {
  date_from: string;
  date_to: string;
}

export interface ServiceOrdersReport {
  period: PeriodRange;
  counts: {
    total: number;
    open: number;
    in_progress: number;
    waiting_parts: number;
    waiting_client: number;
    pending_open: number;
    done: number;
    cancelled: number;
  };
  avg_closing_hours: number;
  avg_closing_days: number;
  revenue_done: string;
}

export interface ClientsVehiclesReport {
  period: PeriodRange;
  clients: {
    new_in_period: number;
    total_registered: number;
  };
  vehicles: {
    total_registered: number;
    new_in_period: number;
    already_registered: number;
    returning_count: number;
    items: {
      id: string;
      license_plate: string | null;
      brand: string;
      model: string;
      year: number | null;
      client_name: string;
      already_registered: boolean;
      is_returning: boolean;
      total_orders: number;
      orders_in_period: number;
      created_at: string;
    }[];
  };
}

export interface BudgetsReport {
  period: PeriodRange;
  summary: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    conversion_rate: string;
    approved_value: string;
    rejected_value: string;
  };
  rejection_reasons: {
    reason: string;
    count: number;
    total_value: string;
  }[];
  items: {
    id: string;
    number: number;
    client_name: string;
    vehicle_label: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    status_label: string;
    rejection_reason: string | null;
    total_price: string;
    created_at: string;
  }[];
}

export interface ServicesReport {
  period: PeriodRange;
  by_category: {
    category: string;
    quantity: number;
    revenue: string;
  }[];
  commissions_by_mechanic: {
    mechanic_id: string;
    mechanic_name: string;
    orders_count: number;
    services_count: number;
    revenue: string;
    avg_commission_pct: string;
    commission_total: string;
  }[];
  outsourced: {
    count: number;
    revenue: string;
    cost: string;
    margin: string;
    items: {
      service_name: string;
      category: string;
      order_number: number;
      revenue: string;
      outsourced_cost: string;
      margin: string;
    }[];
  };
}

export interface ProductsReport {
  period: PeriodRange;
  stock_summary: {
    total_products: number;
    total_units: number;
    stock_cost_value: string;
    stock_sale_value: string;
    low_stock_count: number;
    sold_revenue: string;
    sold_cost: string;
    sold_profit: string;
  };
  top_sold: {
    name: string;
    supplier: string;
    quantity: number;
    revenue: string;
    cost: string;
    profit: string;
    margin_pct: string;
  }[];
  by_supplier: {
    supplier: string;
    products_count: number;
    stock_units: number;
    sold_quantity: number;
    revenue: string;
    cost: string;
    profit: string;
  }[];
  current_stock: {
    id: string;
    name: string;
    supplier: string;
    stock_quantity: number;
    min_stock_quantity: number | null;
    cost_price: string;
    sale_price: string;
    is_low_stock: boolean;
  }[];
}

export interface CashSummaryReport {
  period: PeriodRange;
  summary: {
    gross_revenue: string;
    fees_total: string;
    net_revenue: string;
    discounts_total: string;
    products_total: string;
    services_total: string;
    payments_count: number;
  };
  methods: {
    method: PaymentMethod;
    label: string;
    products_total: string;
    services_total: string;
    gross_total: string;
    fees_total: string;
    net_total: string;
    count: number;
  }[];
  by_machine: {
    machine_id: string;
    machine_name: string;
    products_total: string;
    services_total: string;
    gross_total: string;
    fees_total: string;
    net_total: string;
    count: number;
  }[];
  by_pix_account: {
    pix_account_id: string;
    pix_account_name: string;
    pix_key: string;
    products_total: string;
    services_total: string;
    total: string;
    count: number;
  }[];
}

export interface CashFlowReport {
  period: PeriodRange;
  summary: {
    total_inflows: string;
    total_outflows: string;
    net_cash_flow: string;
    pending_payables: string;
    pending_receivables: string;
    overdue_payables: string;
  };
  daily: {
    date: string;
    inflows: string;
    outflows: string;
    net: string;
    accumulated: string;
  }[];
  movements: {
    date: string;
    type: "INFLOW" | "OUTFLOW";
    description: string;
    category: string;
    amount: string;
  }[];
}

export interface DreReport {
  period: PeriodRange;
  revenue: {
    gross_services: string;
    gross_products: string;
    other_receivables: string;
    gross_total: string;
    discounts_total: string;
    machine_fees_total: string;
    net_revenue: string;
    cash_received_gross: string;
    cash_received_net: string;
  };
  entries_summary: {
    payables_total: string;
    payables_paid: string;
    payables_pending: string;
    receivables_total: string;
  };
  operating_costs: {
    key: string;
    label: string;
    amount: string;
    percentage: string;
    source?: string;
  }[];
  total_operating_costs: string;
  total_operating_costs_pct: string;
  net_profit: string;
  net_margin_pct: string;
}

function reportParams(dateFrom: string, dateTo: string) {
  let tz: string | undefined;
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    tz = undefined;
  }
  return {
    date_from: dateFrom,
    date_to: dateTo,
    ...(tz ? { tz } : {}),
  };
}

export async function getServiceOrdersReport(dateFrom: string, dateTo: string): Promise<ServiceOrdersReport> {
  const res = await api.get<ServiceOrdersReport>("/api/finance/reports/service-orders/", {
    params: reportParams(dateFrom, dateTo),
  });
  return res.data;
}

export async function getClientsVehiclesReport(dateFrom: string, dateTo: string): Promise<ClientsVehiclesReport> {
  const res = await api.get<ClientsVehiclesReport>("/api/finance/reports/clients-vehicles/", {
    params: reportParams(dateFrom, dateTo),
  });
  return res.data;
}

export async function getBudgetsReport(dateFrom: string, dateTo: string): Promise<BudgetsReport> {
  const res = await api.get<BudgetsReport>("/api/finance/reports/budgets/", {
    params: reportParams(dateFrom, dateTo),
  });
  return res.data;
}

export async function getServicesReport(dateFrom: string, dateTo: string): Promise<ServicesReport> {
  const res = await api.get<ServicesReport>("/api/finance/reports/services/", {
    params: reportParams(dateFrom, dateTo),
  });
  return res.data;
}

export async function getProductsReport(dateFrom: string, dateTo: string): Promise<ProductsReport> {
  const res = await api.get<ProductsReport>("/api/finance/reports/products/", {
    params: reportParams(dateFrom, dateTo),
  });
  return res.data;
}

export async function getCashSummaryReport(dateFrom: string, dateTo: string): Promise<CashSummaryReport> {
  const res = await api.get<CashSummaryReport>("/api/finance/reports/cash-summary/", {
    params: reportParams(dateFrom, dateTo),
  });
  return res.data;
}

export async function getCashFlowReport(dateFrom: string, dateTo: string): Promise<CashFlowReport> {
  const res = await api.get<CashFlowReport>("/api/finance/reports/cash-flow/", {
    params: reportParams(dateFrom, dateTo),
  });
  return res.data;
}

export async function getDreReport(dateFrom: string, dateTo: string): Promise<DreReport> {
  const res = await api.get<DreReport>("/api/finance/reports/dre/", {
    params: reportParams(dateFrom, dateTo),
  });
  return res.data;
}
