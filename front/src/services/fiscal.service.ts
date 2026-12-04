import { api } from "./api";
import { DEFAULT_PAGE_SIZE, type Paginated } from "./pagination";

export type FiscalProviderType = "MOCK" | "NUVEM_FISCAL" | "FOCUS_NFE";
export type FiscalEnvironment = "HOMOLOGATION" | "PRODUCTION";
export type TaxRegime = "SIMPLES_NACIONAL" | "SIMPLES_EXCESSO" | "REGIME_NORMAL";
export type FiscalDocumentType = "NFE" | "NFCE" | "NFSE";
export type FiscalDocumentStatus = "DRAFT" | "PROCESSING" | "AUTHORIZED" | "REJECTED" | "CANCELLED";

export const FISCAL_PROVIDER_LABELS: Record<FiscalProviderType, string> = {
  MOCK: "Simulador local (Mock)",
  NUVEM_FISCAL: "Nuvem Fiscal (em breve)",
  FOCUS_NFE: "Focus NFe (em breve)",
};

export const FISCAL_ENVIRONMENT_LABELS: Record<FiscalEnvironment, string> = {
  HOMOLOGATION: "Homologação (Testes)",
  PRODUCTION: "Produção",
};

export const TAX_REGIME_LABELS: Record<TaxRegime, string> = {
  SIMPLES_NACIONAL: "Simples Nacional",
  SIMPLES_EXCESSO: "Simples Nacional — Excesso de Sublimite",
  REGIME_NORMAL: "Regime Normal (Lucro Presumido / Real)",
};

export const FISCAL_DOCUMENT_TYPE_LABELS: Record<FiscalDocumentType, string> = {
  NFE: "NF-e",
  NFCE: "NFC-e",
  NFSE: "NFS-e",
};

export const FISCAL_DOCUMENT_STATUS_LABELS: Record<FiscalDocumentStatus, string> = {
  DRAFT: "Rascunho",
  PROCESSING: "Processando",
  AUTHORIZED: "Autorizada",
  REJECTED: "Rejeitada",
  CANCELLED: "Cancelada",
};

export const FISCAL_DOCUMENT_STATUS_CLASSES: Record<FiscalDocumentStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  PROCESSING: "bg-status-waiting/10 text-status-waiting",
  AUTHORIZED: "bg-status-done/10 text-status-done",
  REJECTED: "bg-status-cancelled/10 text-status-cancelled",
  CANCELLED: "bg-status-cancelled/10 text-status-cancelled",
};

export interface WorkshopFiscalConfig {
  id: string;
  is_enabled: boolean;
  environment: FiscalEnvironment;
  provider: FiscalProviderType;
  nfe_provider: FiscalProviderType | null;
  nfce_provider: FiscalProviderType | null;
  nfse_provider: FiscalProviderType | null;
  legal_name: string;
  trade_name: string;
  state_registration: string | null;
  municipal_registration: string | null;
  cnae: string | null;
  tax_regime: TaxRegime;
  nfe_series: number;
  nfe_next_number: number;
  nfce_series: number;
  nfce_next_number: number;
  nfse_rps_series: string;
  nfse_next_rps_number: number;
  csc_id: string | null;
  has_csc_token: boolean;
  certificate_filename: string | null;
  certificate_subject: string | null;
  certificate_expires_at: string | null;
  certificate_uploaded_at: string | null;
  has_certificate: boolean;
  certificate_valid: boolean;
  provider_company_synced: boolean;
  workshop_cnpj: string | null;
  workshop_has_address: boolean;
  updated_at: string;
}

export type WorkshopFiscalConfigUpdate = Partial<
  Omit<
    WorkshopFiscalConfig,
    | "id"
    | "has_csc_token"
    | "certificate_filename"
    | "certificate_subject"
    | "certificate_expires_at"
    | "certificate_uploaded_at"
    | "has_certificate"
    | "certificate_valid"
    | "provider_company_synced"
    | "workshop_cnpj"
    | "workshop_has_address"
    | "updated_at"
  >
> & {
  csc_token?: string | null;
};

export interface FiscalDocument {
  id: string;
  document_type: FiscalDocumentType;
  status: FiscalDocumentStatus;
  environment: FiscalEnvironment;
  provider: FiscalProviderType;
  provider_reference: string | null;
  service_order: string | null;
  service_order_number: number | null;
  sale: string | null;
  sale_number: number | null;
  client: string | null;
  client_name: string | null;
  number: number | null;
  series: string | null;
  access_key: string | null;
  protocol: string | null;
  verification_code: string | null;
  total_amount: string;
  issued_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  error_message: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface FiscalDocumentsSummary {
  total_authorized_amount: string;
  by_type: Record<FiscalDocumentType, { count: number; total: string }>;
  status_counts: Record<"AUTHORIZED" | "PROCESSING" | "REJECTED" | "CANCELLED", number>;
}

export interface FiscalDocumentListParams {
  page?: number;
  page_size?: number;
  document_type?: FiscalDocumentType | "";
  status?: FiscalDocumentStatus | "";
  service_order?: string;
  sale?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
}

export async function getFiscalConfig(): Promise<WorkshopFiscalConfig> {
  const response = await api.get<WorkshopFiscalConfig>("/api/fiscal/config/");
  return response.data;
}

export async function updateFiscalConfig(
  data: WorkshopFiscalConfigUpdate,
): Promise<WorkshopFiscalConfig> {
  const response = await api.put<WorkshopFiscalConfig>("/api/fiscal/config/", data);
  return response.data;
}

export async function uploadFiscalCertificate(
  file: File,
  password: string,
): Promise<WorkshopFiscalConfig> {
  const formData = new FormData();
  formData.append("certificate", file);
  formData.append("password", password);
  const response = await api.post<WorkshopFiscalConfig>(
    "/api/fiscal/config/certificate/",
    formData,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  return response.data;
}

export async function generateMockFiscalCertificate(): Promise<WorkshopFiscalConfig> {
  const response = await api.post<WorkshopFiscalConfig>("/api/fiscal/config/mock-certificate/");
  return response.data;
}

export async function getFiscalDocumentsPaginated(
  params?: FiscalDocumentListParams,
): Promise<Paginated<FiscalDocument>> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const response = await api.get<Paginated<FiscalDocument>>("/api/fiscal/documents/", {
    params: {
      page: params?.page ?? 1,
      page_size: params?.page_size ?? DEFAULT_PAGE_SIZE,
      ...(params?.document_type ? { document_type: params.document_type } : {}),
      ...(params?.status ? { status: params.status } : {}),
      ...(params?.service_order ? { service_order: params.service_order } : {}),
      ...(params?.sale ? { sale: params.sale } : {}),
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.date_from ? { date_from: params.date_from } : {}),
      ...(params?.date_to ? { date_to: params.date_to } : {}),
      ...(params?.date_from || params?.date_to ? { tz } : {}),
    },
  });
  return response.data;
}

export async function getFiscalDocumentsSummary(
  params?: Omit<FiscalDocumentListParams, "page" | "page_size">,
): Promise<FiscalDocumentsSummary> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const response = await api.get<FiscalDocumentsSummary>("/api/fiscal/documents/summary/", {
    params: {
      ...(params?.document_type ? { document_type: params.document_type } : {}),
      ...(params?.status ? { status: params.status } : {}),
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.date_from ? { date_from: params.date_from } : {}),
      ...(params?.date_to ? { date_to: params.date_to } : {}),
      ...(params?.date_from || params?.date_to ? { tz } : {}),
    },
  });
  return response.data;
}

export async function emitFiscalDocument(payload: {
  document_type: FiscalDocumentType;
  service_order_id?: string;
  sale_id?: string;
}): Promise<FiscalDocument> {
  const response = await api.post<FiscalDocument>("/api/fiscal/documents/emit/", payload);
  return response.data;
}

export async function syncFiscalDocument(id: string): Promise<FiscalDocument> {
  const response = await api.post<FiscalDocument>(`/api/fiscal/documents/${id}/sync/`);
  return response.data;
}

export async function cancelFiscalDocument(id: string, reason: string): Promise<FiscalDocument> {
  const response = await api.post<FiscalDocument>(`/api/fiscal/documents/${id}/cancel/`, {
    reason,
  });
  return response.data;
}

export async function downloadFiscalDocumentPdf(id: string): Promise<Blob> {
  const response = await api.get<Blob>(`/api/fiscal/documents/${id}/pdf/`, {
    responseType: "blob",
  });
  return response.data;
}

export async function downloadFiscalDocumentXml(id: string): Promise<Blob> {
  const response = await api.get<Blob>(`/api/fiscal/documents/${id}/xml/`, {
    responseType: "blob",
  });
  return response.data;
}
