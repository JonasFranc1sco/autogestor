import { api } from "./api";
import { type PaymentMethod } from "./payment.service";

export interface CashRegisterMethodSummary {
  method: PaymentMethod;
  label: string;
  total: string;
  fees: string;
  net_total: string;
}

export interface CashRegisterMachineSummary {
  machine_id: string;
  machine_name: string;
  gross_total: string;
  fees_total: string;
  net_total: string;
  count: number;
}

export interface CashRegisterPixSummary {
  pix_account_id: string;
  pix_account_name: string;
  pix_key: string;
  total: string;
  count: number;
}

export interface CashRegisterData {
  date: string;
  methods: CashRegisterMethodSummary[];
  by_machine: CashRegisterMachineSummary[];
  by_pix_account: CashRegisterPixSummary[];
  total: string;
  total_fees: string;
  net_total: string;
  payments_count: number;
}

export async function getCashRegister(date?: string): Promise<CashRegisterData> {
  const response = await api.get<CashRegisterData>("/api/cash-register/", {
    params: date ? { date } : {},
  });
  return response.data;
}
