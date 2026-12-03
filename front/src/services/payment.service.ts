import { api } from "./api";
import { LIST_PAGE_SIZE, type Paginated } from "./pagination";

export type PaymentMethod = "CASH" | "PIX" | "CREDIT" | "DEBIT" | "TRANSFER";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Dinheiro",
  PIX: "PIX",
  CREDIT: "Cartão de crédito",
  DEBIT: "Cartão de débito",
  TRANSFER: "Transferência",
};

export type PixKeyType = "CNPJ" | "CPF" | "EMAIL" | "PHONE" | "RANDOM";

export const PIX_KEY_TYPE_LABELS: Record<PixKeyType, string> = {
  CNPJ: "CNPJ",
  CPF: "CPF",
  EMAIL: "E-mail",
  PHONE: "Telefone",
  RANDOM: "Chave aleatória",
};

export type MachineFeeMethod = "DEBIT" | "CREDIT" | "PIX";

export const MACHINE_FEE_METHOD_LABELS: Record<MachineFeeMethod, string> = {
  DEBIT: "Cartão de débito",
  CREDIT: "Cartão de crédito",
  PIX: "PIX na maquininha (QR Code)",
};

export interface PixAccount {
  id: string;
  name: string;
  bank_name: string | null;
  key_type: PixKeyType;
  key_type_label?: string;
  pix_key: string;
  holder_name: string | null;
  is_default: boolean;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PixAccountPayload {
  name: string;
  bank_name?: string | null;
  key_type: PixKeyType;
  pix_key: string;
  holder_name?: string | null;
  is_default?: boolean;
}

export interface PaymentMachineFee {
  id?: string;
  method: MachineFeeMethod;
  method_label?: string;
  installments: number;
  fee_percentage: string;
  fee_fixed: string;
}

export interface PaymentMachine {
  id: string;
  name: string;
  acquirer: string | null;
  is_default: boolean;
  is_active?: boolean;
  fees: PaymentMachineFee[];
  created_at?: string;
  updated_at?: string;
}

export interface PaymentMachinePayload {
  name: string;
  acquirer?: string | null;
  is_default?: boolean;
  fees?: {
    method: MachineFeeMethod;
    installments: number;
    fee_percentage: string;
    fee_fixed?: string;
  }[];
}

export interface PaymentMachineSummary {
  id: string;
  name: string;
  acquirer: string | null;
}

export interface PixAccountSummary {
  id: string;
  name: string;
  bank_name: string | null;
  key_type: PixKeyType;
  key_type_label?: string;
  pix_key: string;
  holder_name: string | null;
}

export interface Payment {
  id: string;
  service_order: string | null;
  sale: string | null;
  method: PaymentMethod;
  method_label?: string;
  machine: PaymentMachineSummary | null;
  pix_account: PixAccountSummary | null;
  installments: number;
  installment_value: string;
  amount: string;
  fee_percentage: string;
  fee_fixed: string;
  fee_amount: string;
  net_amount: string;
  notes: string | null;
  paid_at: string;
  created_by_name: string | null;
  created_at: string;
}

export interface PaymentCreatePayload {
  method: PaymentMethod;
  amount: string;
  machine_id?: string | null;
  pix_account_id?: string | null;
  installments?: number;
  notes?: string | null;
  discount?: string;
}

export interface PaymentBatchPayload {
  discount?: string;
  payments: Omit<PaymentCreatePayload, "discount">[];
}

export interface FeePreview {
  feePercentage: number;
  feeFixed: number;
  feeAmount: number;
  netAmount: number;
  installmentValue: number;
  hasRule: boolean;
}

export function calculatePaymentFeePreview(
  amount: number,
  machine: PaymentMachine | undefined,
  method: PaymentMethod,
  installments: number,
): FeePreview {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const safeInstallments = method === "CREDIT" && installments >= 1 ? installments : 1;

  if (!machine || (method !== "CREDIT" && method !== "DEBIT" && method !== "PIX")) {
    return {
      feePercentage: 0,
      feeFixed: 0,
      feeAmount: 0,
      netAmount: safeAmount,
      installmentValue: safeAmount / safeInstallments,
      hasRule: false,
    };
  }

  const rule = machine.fees.find(
    (fee) => fee.method === method && fee.installments === safeInstallments,
  );

  if (!rule) {
    return {
      feePercentage: 0,
      feeFixed: 0,
      feeAmount: 0,
      netAmount: safeAmount,
      installmentValue: safeAmount / safeInstallments,
      hasRule: false,
    };
  }

  const feePercentage = Number.parseFloat(rule.fee_percentage) || 0;
  const feeFixed = Number.parseFloat(rule.fee_fixed) || 0;
  const percentageCost = Math.round(safeAmount * feePercentage) / 100;
  const feeAmount = Math.min(safeAmount, Math.round((percentageCost + feeFixed) * 100) / 100);
  const netAmount = Math.max(0, Math.round((safeAmount - feeAmount) * 100) / 100);

  return {
    feePercentage,
    feeFixed,
    feeAmount,
    netAmount,
    installmentValue: Math.round((safeAmount / safeInstallments) * 100) / 100,
    hasRule: true,
  };
}

export async function getPixAccounts(): Promise<PixAccount[]> {
  const response = await api.get<Paginated<PixAccount>>("/api/pix-accounts/", {
    params: { page_size: LIST_PAGE_SIZE },
  });
  return response.data.results;
}

export async function createPixAccount(data: PixAccountPayload): Promise<PixAccount> {
  const response = await api.post<PixAccount>("/api/pix-accounts/", data);
  return response.data;
}

export async function updatePixAccount(
  id: string,
  data: Partial<PixAccountPayload>,
): Promise<PixAccount> {
  const response = await api.patch<PixAccount>(`/api/pix-accounts/${id}/`, data);
  return response.data;
}

export async function deletePixAccount(id: string): Promise<void> {
  await api.delete(`/api/pix-accounts/${id}/`);
}

export async function getPaymentMachines(): Promise<PaymentMachine[]> {
  const response = await api.get<Paginated<PaymentMachine>>("/api/payment-machines/", {
    params: { page_size: LIST_PAGE_SIZE },
  });
  return response.data.results;
}

export async function createPaymentMachine(data: PaymentMachinePayload): Promise<PaymentMachine> {
  const response = await api.post<PaymentMachine>("/api/payment-machines/", data);
  return response.data;
}

export async function updatePaymentMachine(
  id: string,
  data: Partial<PaymentMachinePayload>,
): Promise<PaymentMachine> {
  const response = await api.patch<PaymentMachine>(`/api/payment-machines/${id}/`, data);
  return response.data;
}

export async function deletePaymentMachine(id: string): Promise<void> {
  await api.delete(`/api/payment-machines/${id}/`);
}
