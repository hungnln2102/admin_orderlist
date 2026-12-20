export interface WarehouseTag {
  id: string; product_id: string | null; name: string; kind: "service" | "resource";
  resource_key: string | null; unit: string | null; value: string | null;
}
export interface WarehousePackageRule {
  package_id: string; package_name: string; product_id: string; product_name: string;
  tag_id: string | null; enabled: boolean | null; slots: number | null;
  auto_create_key?: boolean | null;
  resource_key: string | null; unit: string | null; amount: string | null;
  terms: Array<{ id: string; duration_value: number; duration_unit: string }>;
}
export async function warehouseRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`/api/warehouse${path}`, { method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || json.message || "Không thể cập nhật cấu hình kho.");
  return json.data;
}
