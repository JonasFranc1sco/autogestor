import { api } from "./api";
import { AUTOCOMPLETE_PAGE_SIZE, DEFAULT_PAGE_SIZE, type Paginated } from "./pagination";

export interface Service {
  id: string;
  name: string;
  category?: string | null;
  description: string | null;
  employee: {
    id: string;
    name: string;
  } | null;
  is_outsourced?: boolean;
  outsourced_cost?: string;
  commission_percentage?: string | null;
  cost_price?: string;
  margin_percentage?: string;
  sale_price: string;
  lc116_code?: string;
  municipal_service_code?: string | null;
  iss_rate?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ServiceCreateData {
  name: string;
  category?: string | null;
  description?: string | null;
  employee_id?: string | null;
  is_outsourced?: boolean;
  outsourced_cost?: string;
  commission_percentage?: string | null;
  cost_price?: string;
  margin_percentage?: string;
  sale_price: string;
  lc116_code?: string;
  municipal_service_code?: string | null;
  iss_rate?: string;
}

export type ServiceUpdateData = Partial<ServiceCreateData>;

export async function getServices(search?: string): Promise<Service[]> {
  const response = await api.get<Paginated<Service>>("/api/services/", {
    params: { page_size: AUTOCOMPLETE_PAGE_SIZE, ...(search ? { search } : {}) },
  });
  return response.data.results;
}

export async function getServicesPaginated(params?: {
  page?: number;
  page_size?: number;
  search?: string;
}): Promise<Paginated<Service>> {
  const response = await api.get<Paginated<Service>>("/api/services/", {
    params: {
      page: params?.page ?? 1,
      page_size: params?.page_size ?? DEFAULT_PAGE_SIZE,
      ...(params?.search ? { search: params.search } : {}),
    },
  });
  return response.data;
}

export async function createService(data: ServiceCreateData): Promise<Service> {
  const response = await api.post<Service>("/api/services/", data);
  return response.data;
}

export async function updateService(id: string, data: ServiceUpdateData): Promise<Service> {
  const response = await api.patch<Service>(`/api/services/${id}/`, data);
  return response.data;
}

export async function deleteService(id: string): Promise<void> {
  await api.delete(`/api/services/${id}/`);
}
