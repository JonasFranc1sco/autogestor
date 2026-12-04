import { api } from "./api";
import { DEFAULT_PAGE_SIZE, type Paginated } from "./pagination";
import { type Address } from "./client.service";
import {
  type Payment,
  type PaymentBatchPayload,
  type PaymentCreatePayload,
} from "./payment.service";

export type SaleStatus = "OPEN" | "DONE" | "CANCELLED";

export const SALE_STATUS_TRANSITIONS: Record<SaleStatus, SaleStatus[]> = {
  OPEN: ["DONE", "CANCELLED"],
  DONE: [],
  CANCELLED: [],
};

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  OPEN: "Aberta",
  DONE: "Concluída",
  CANCELLED: "Cancelada",
};

export interface SaleItemProduct {
  id?: string;
  product?: {
    id: string;
    name: string;
    reference_code?: string | null;
    brand?: string | null;
    sale_price?: string;
  };
  product_id?: string;
  quantity: number;
  price: string | number;
  discount?: string | number;
  total_price?: string | number;
}

export interface Sale {
  id: string;
  number: number;
  client: {
    id: string;
    name: string;
    document: string | null;
    phone?: string | null;
    email?: string | null;
    address?: Address | null;
  };
  seller: {
    id: string;
    full_name: string;
    email?: string;
  } | null;
  status: SaleStatus;
  subtotal_price?: string;
  discount?: string;
  total_price: string;
  paid_total?: string;
  total_fees?: string;
  net_paid_total?: string;
  balance?: string;
  products?: SaleItemProduct[];
  payments?: Payment[];
  created_at: string;
  updated_at: string;
  opened_at?: string;
  closed_at?: string | null;
}

export interface SaleCreateData {
  client_id: string;
  seller_id?: string | null;
  discount?: number | string;
  products: {
    product_id: string;
    quantity: number;
    price: number | string;
    discount?: number | string;
  }[];
}

export type SaleUpdateData = Partial<SaleCreateData>;

export interface SaleListParams {
  page?: number;
  page_size?: number;
  search?: string;
  status?: string;
  seller?: string;
  date_from?: string;
  date_to?: string;
}

export async function getSalesPaginated(
  params?: SaleListParams,
): Promise<Paginated<Sale>> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const response = await api.get<Paginated<Sale>>("/api/sales/", {
    params: {
      page: params?.page ?? 1,
      page_size: params?.page_size ?? DEFAULT_PAGE_SIZE,
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.status ? { status: params.status } : {}),
      ...(params?.seller ? { seller: params.seller } : {}),
      ...(params?.date_from ? { date_from: params.date_from } : {}),
      ...(params?.date_to ? { date_to: params.date_to } : {}),
      ...(params?.date_from || params?.date_to ? { tz } : {}),
    },
  });
  return response.data;
}

export async function getSale(id: string): Promise<Sale> {
  const response = await api.get<Sale>(`/api/sales/${id}/`);
  return response.data;
}

export async function createSale(data: SaleCreateData): Promise<Sale> {
  const response = await api.post<Sale>("/api/sales/", data);
  return response.data;
}

export async function updateSale(id: string, data: SaleUpdateData): Promise<Sale> {
  const response = await api.patch<Sale>(`/api/sales/${id}/`, data);
  return response.data;
}

export async function deleteSale(id: string): Promise<void> {
  await api.delete(`/api/sales/${id}/`);
}

export async function changeSaleStatus(id: string, status: SaleStatus): Promise<Sale> {
  const response = await api.post<Sale>(`/api/sales/${id}/change-status/`, { status });
  return response.data;
}

export async function applySaleDiscount(id: string, discount: string): Promise<Sale> {
  const response = await api.post<Sale>(`/api/sales/${id}/discount/`, { discount });
  return response.data;
}

export async function getSalePayments(id: string): Promise<Payment[]> {
  const response = await api.get<Payment[]>(`/api/sales/${id}/payments/`);
  return response.data;
}

export async function registerSalePayment(
  id: string,
  data: PaymentCreatePayload,
): Promise<Payment> {
  const response = await api.post<Payment>(`/api/sales/${id}/payments/`, data);
  return response.data;
}

export async function registerSalePaymentsBatch(
  id: string,
  data: PaymentBatchPayload,
): Promise<Payment[]> {
  const response = await api.post<Payment[]>(`/api/sales/${id}/payments/`, data);
  return response.data;
}

export async function refundSalePayment(id: string, paymentId: string): Promise<void> {
  await api.delete(`/api/sales/${id}/payments/${paymentId}/`);
}
