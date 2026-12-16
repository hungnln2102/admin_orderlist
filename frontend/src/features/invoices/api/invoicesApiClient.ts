import { apiClient } from "@/shared/api/apiClient";
import type { OrderPaymentSummary } from "@/features/orders/types";

export interface MatchableOrder extends OrderPaymentSummary {
  id: number;
  orderCode: string;
  orderPrefix?: string;
  customer: string;
  price: number;
  catalogBasePrice?: number;
  displayName?: string;
  variantName?: string;
  status: string;
  orderDate?: string;
  informationOrder?: string;
  productId?: string | number;
}

export function getShopBankAccounts(): Promise<Response> {
  return apiClient("/api/wallets/shop-bank-accounts");
}

export function getMatchableOrders({
  query,
  status,
  limit,
  signal,
}: {
  query?: string;
  status?: string;
  limit: number;
  signal?: AbortSignal;
}): Promise<Response> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (query) params.set("q", query);
  if (status && status !== "ALL") params.set("status", status);
  return apiClient(`/api/invoices/matchable-orders?${params.toString()}`, { signal });
}

export function getInvoiceBatchSuffix(): Promise<Response> {
  return apiClient("/api/invoices/batches/suffix");
}

export function allocateInvoiceReceipt(receiptId: number, body: unknown): Promise<Response> {
  return apiClient(`/api/invoices/${receiptId}/allocate`, { method: "POST", body });
}

export function createInvoiceBatch(body: unknown): Promise<Response> {
  return apiClient("/api/invoices/batches", { method: "POST", body });
}

export function getFixedCosts(): Promise<Response> {
  return apiClient("/api/finance/fixed-costs");
}

export function getFinanceSummary(): Promise<Response> {
  return apiClient("/api/finance/summary");
}
