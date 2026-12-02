import { API_BASE_URL } from "../../config/env";
import type { HealthResponse } from "./types";

const DEFAULT_HEADERS = {
  Accept: "application/json",
};

function buildUrl(path: string): string {
  const normalizedBase = API_BASE_URL.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${normalizedBase}${normalizedPath}`;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(buildUrl("/api/health"), {
    method: "GET",
    headers: DEFAULT_HEADERS,
  });

  if (!response.ok) {
    throw new Error(`Health check failed: HTTP ${response.status}`);
  }

  const payload: Partial<HealthResponse> | null = await response.json();
  if (
    payload?.status !== "ok" ||
    payload.database !== "connected" ||
    typeof payload.version !== "string" ||
    typeof payload.timestamp !== "string"
  ) {
    throw new Error("Phản hồi kiểm tra kết nối không đúng định dạng.");
  }

  return {
    status: payload.status,
    database: payload.database,
    version: payload.version,
    timestamp: payload.timestamp,
  };
}
