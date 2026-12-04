import { api } from "./api";
import { DEFAULT_PAGE_SIZE, type Paginated } from "./pagination";

export type BudgetStatus = "PENDING" | "APPROVED" | "REJECTED";

export const BUDGET_STATUS_LABELS: Record<BudgetStatus, string> = {
  PENDING: "Pendente",
  APPROVED: "Aprovado",
  REJECTED: "Recusado",
};

export interface BudgetRecord {
  id: string;
  number: number;
  client: string | null;
  client_name: string | null;
  display_client_name: string;
  vehicle: string | null;
  vehicle_label: string | null;
  status: BudgetStatus;
  status_label: string;
  rejection_reason: string | null;
  total_price: string;
  notes: string | null;
  decided_at: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface BudgetCreatePayload {
  client_id?: string | null;
  client_name?: string | null;
  vehicle_id?: string | null;
  vehicle_label?: string | null;
  total_price: string;
  notes?: string | null;
}

export async function getBudgets(params?: {
  page?: number;
  status?: string;
  search?: string;
}): Promise<Paginated<BudgetRecord>> {
  const response = await api.get<Paginated<BudgetRecord>>("/api/budgets/", {
    params: {
      page: params?.page ?? 1,
      page_size: DEFAULT_PAGE_SIZE,
      ...(params?.status ? { status: params.status } : {}),
      ...(params?.search ? { search: params.search } : {}),
    },
  });
  return response.data;
}

export async function createBudget(data: BudgetCreatePayload): Promise<BudgetRecord> {
  const response = await api.post<BudgetRecord>("/api/budgets/", data);
  return response.data;
}

export async function approveBudget(id: string): Promise<BudgetRecord> {
  const response = await api.post<BudgetRecord>(`/api/budgets/${id}/approve/`);
  return response.data;
}

export async function rejectBudget(id: string, rejection_reason: string): Promise<BudgetRecord> {
  const response = await api.post<BudgetRecord>(`/api/budgets/${id}/reject/`, {
    rejection_reason,
  });
  return response.data;
}

export async function deleteBudget(id: string): Promise<void> {
  await api.delete(`/api/budgets/${id}/`);
}
