import { apiClient } from "@/shared/api/apiClient";

export function getShopBankAccounts(): Promise<Response> {
  return apiClient("/api/wallets/shop-bank-accounts");
}

export function getMatchableOrders({
  query,
  status,
  limit,
}: {
  query?: string;
  status?: string;
  limit: number;
}): Promise<Response> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (query) params.set("q", query);
  if (status && status !== "ALL") params.set("status", status);
  return apiClient(`/api/invoices/matchable-orders?${params.toString()}`);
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
