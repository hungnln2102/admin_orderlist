import React, { useEffect, useState } from "react";
import { ToggleSwitch } from "@/shared/components";
import { warehouseRequest, WarehouseTag } from "../api/warehouseResources";

interface Props { productId?: number | string | null; sourceId?: number; value?: string[]; onChange: (ids: string[]) => void; }
export function WarehouseTagEditor({ productId, sourceId, value, onChange }: Props) {
  const [tags, setTags] = useState<WarehouseTag[]>([]);
  const [selected, setSelected] = useState<string[]>(value || []);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [hasCapacity, setHasCapacity] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all([warehouseRequest<WarehouseTag[]>("/tags"), sourceId ? warehouseRequest<WarehouseTag[]>(`/services/${sourceId}/tags`) : Promise.resolve([])])
      .then(([all, attached]) => { if (!live) return; setTags(all); const ids = value || attached.map((t) => String(t.id)); setSelected(ids); onChange(ids); })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [sourceId, productId]);
  const choose = (tag: WarehouseTag) => {
    const id = String(tag.id);
    let next = selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id];
    if (!selected.includes(id) && tag.kind === "resource") next = next.filter((v) => v === id || !tags.some((t) => String(t.id) === v && t.kind === "resource" && t.resource_key === tag.resource_key));
    setSelected(next); onChange(next);
  };
  const create = async () => {
    setBusy(true); setError("");
    try {
      const tag = await warehouseRequest<WarehouseTag>("/tags", "POST", {
        name,
        kind: hasCapacity ? "resource" : "service",
        productId,
        resourceKey: hasCapacity ? "storage" : "",
        unit: hasCapacity ? "GB" : "",
        value: hasCapacity ? amount : "",
      });
      setTags((all) => [...all, tag]); choose(tag); setCreating(false); setName(""); setHasCapacity(false); setAmount("");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const visible = tags.filter((t) => t.product_id == null || String(t.product_id) === String(productId));
  const input = "w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white";
  return <section className="space-y-3 rounded-xl border border-amber-500/20 bg-slate-950/40 p-3">
    <p className="text-xs font-semibold text-amber-200">Tag dịch vụ và tài nguyên nguồn</p>
    <div className="flex flex-wrap gap-2">{visible.map((tag) => <button type="button" key={tag.id} onClick={() => choose(tag)}
      className={`rounded-lg border px-2 py-1 text-xs ${selected.includes(String(tag.id)) ? "border-cyan-400 bg-cyan-500/20 text-cyan-200" : "border-slate-700 text-slate-300"}`}>
      {tag.name}{tag.kind === "resource" ? ` · ${Number(tag.value).toLocaleString("vi-VN")} ${tag.unit}` : " · Dịch vụ"}
    </button>)}<button type="button" onClick={() => setCreating(!creating)} className="text-xs text-amber-300">Mới +</button></div>
    {creating && <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 items-end">
        <label className="text-xs text-slate-300">Tên tag<input className={input} placeholder="VD: 100gb, Gemini Pro..." value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="pb-1.5">
          <ToggleSwitch size="sm" variant="cyan" checked={hasCapacity} onChange={setHasCapacity} label="Tính dung lượng (GB)" />
        </div>
      </div>
      {hasCapacity && (
        <label className="block text-xs text-slate-300">Dung lượng (GB)
          <input type="number" min="0.001" step="0.001" placeholder="VD: 100, 2000, 5000" className={input} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
      )}
      <button type="button" disabled={busy} onClick={create} className="w-full sm:w-auto rounded-lg bg-cyan-600 hover:bg-cyan-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 cursor-pointer">Tạo tag</button>
    </div>}
    {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
    <p className="text-xs text-slate-400">Mỗi loại tài nguyên chọn một mức tổng. Gói kho tự nhận tài nguyên từ nguồn này.</p>
  </section>;
}
