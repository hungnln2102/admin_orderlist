import React, { useEffect, useState } from "react";
import { BaseModal, CustomSelect, ToggleSwitch } from "@/shared/components";
import { apiClient } from "@/shared/api/apiClient";
import { useNotification } from "@/shared/context/NotificationContext";
import { CatalogProductOption } from "../types";

interface CatalogPackage { id: number; product_id: number; name: string; is_active: boolean }
interface Props { isOpen: boolean; onClose: () => void; products: CatalogProductOption[]; onChanged: () => void }

export function CatalogPackageModal({ isOpen, onClose, products, onChanged }: Props) {
  const notify = useNotification();
  const [rows, setRows] = useState<CatalogPackage[]>([]);
  const [productId, setProductId] = useState("");
  const [editing, setEditing] = useState<CatalogPackage | null>(null);
  const [name, setName] = useState("");
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<CatalogPackage | null>(null);
  const [productForm, setProductForm] = useState<{ id?: number; name: string; category: string; is_active: boolean } | null>(null);
  const [deleteProduct, setDeleteProduct] = useState(false);

  const load = async () => {
    setError("");
    try {
      const response = await apiClient("/api/products/catalog-packages");
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không tải được gói sản phẩm.");
      setRows((body.data || []).map((row: CatalogPackage) => ({ ...row, id: Number(row.id), product_id: Number(row.product_id) })));
    } catch (e) { setError(e instanceof Error ? e.message : "Không tải được gói."); }
  };
  useEffect(() => {
    if (!isOpen) return;
    setEditing(null); setName(""); setActive(true); setDeleting(null);
    setProductId(products[0] ? String(products[0].id) : "");
    void load();
  }, [isOpen]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!productId || !name.trim() || busy) return;
    setBusy(true);
    try {
      const response = await apiClient(`/api/products/catalog-packages${editing ? `/${editing.id}` : ""}`, {
        method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: Number(productId), name: name.trim(), is_active: active }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không lưu được gói.");
      setEditing(null); setName(""); setActive(true); await load(); onChanged();
      notify.success("Đã lưu gói sản phẩm.", "Thành công");
    } catch (e) { notify.error(e instanceof Error ? e.message : "Không lưu được gói.", "Lỗi"); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      const response = await apiClient(`/api/products/catalog-packages/${deleting.id}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không xóa được gói.");
      setDeleting(null); setEditing(null); setName(""); await load(); onChanged();
    } catch (e) { notify.error(e instanceof Error ? e.message : "Không xóa được gói.", "Lỗi"); }
    finally { setBusy(false); }
  };
  const saveProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!productForm || busy || !productForm.name.trim()) return;
    setBusy(true);
    try {
      const response = await apiClient(`/api/products/catalog-products${productForm.id ? `/${productForm.id}` : ""}`, {
        method: deleteProduct ? "DELETE" : productForm.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        ...(!deleteProduct ? { body: JSON.stringify(productForm) } : {}),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không lưu được sản phẩm.");
      setProductForm(null); setDeleteProduct(false); onChanged();
      notify.success(deleteProduct ? "Đã xóa sản phẩm." : "Đã lưu sản phẩm.", "Thành công");
    } catch (e) { notify.error(e instanceof Error ? e.message : "Không lưu được sản phẩm.", "Lỗi"); }
    finally { setBusy(false); }
  };

  return <>
    <BaseModal isOpen={isOpen} onClose={() => { if (!busy) onClose(); }} title="Quản lý gói sản phẩm" size="3xl"
      subtitle="Mỗi gói thuộc một sản phẩm và được liên kết bằng ID."
      footer={<button type="button" onClick={onClose} disabled={busy} className="px-4 py-2">Đóng</button>}>
      <div className="p-4 space-y-4">
        <form onSubmit={save} className="space-y-3">
          <div className="flex flex-wrap gap-3 text-sm">
            <button type="button" disabled={busy} onClick={() => { setDeleteProduct(false); setProductForm({ name: "", category: "Khác", is_active: true }); }}>Tạo sản phẩm</button>
            <button type="button" disabled={busy || !productId} onClick={() => {
              const product = products.find((p) => String(p.id) === productId);
              if (product) { setDeleteProduct(false); setProductForm({ id: Number(product.id), name: product.name, category: product.category || "Khác", is_active: product.is_active !== false }); }
            }}>Sửa sản phẩm đang chọn</button>
          </div>
          <label className="block text-sm">Sản phẩm</label>
          <CustomSelect value={productId} onChange={(value) => { setProductId(value); setEditing(null); setName(""); setActive(true); }}
            options={products.map((p) => ({ value: String(p.id), label: `${p.name} (#${p.id})` }))} size="sm" />
          <label className="block text-sm" htmlFor="catalog-package-name">Tên gói</label>
          <input id="catalog-package-name" required value={name} onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2" />
          <ToggleSwitch checked={active} onChange={setActive} label="Đang hoạt động" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !productId || !name.trim()} className="px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 disabled:opacity-50">{busy ? "Đang xử lý..." : editing ? "Lưu gói" : "Tạo gói"}</button>
            {editing && <button type="button" onClick={() => { setEditing(null); setName(""); setActive(true); }} className="px-4 py-2">Hủy sửa</button>}
          </div>
        </form>
        {error && <p role="alert" className="text-rose-300 text-sm">{error} <button type="button" onClick={load}>Thử lại</button></p>}
        <div className="space-y-2">
          {rows.filter((row) => String(row.product_id) === productId).map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 p-3">
            <div><span className="font-semibold">{row.name}</span><span className="ml-2 text-xs text-slate-400">#{row.id} · {row.is_active ? "Hoạt động" : "Ẩn"}</span></div>
            <div className="flex gap-3 text-sm">
              <button type="button" disabled={busy} onClick={() => { setEditing(row); setName(row.name); setActive(row.is_active); }}>Sửa</button>
              <button type="button" disabled={busy} onClick={() => setDeleting(row)} className="text-rose-300">Xóa</button>
            </div>
          </div>)}
        </div>
      </div>
    </BaseModal>
    <BaseModal isOpen={Boolean(productForm)} onClose={() => { if (!busy) setProductForm(null); }} size="md"
      title={deleteProduct ? "Xác nhận xóa sản phẩm" : productForm?.id ? "Sửa sản phẩm" : "Tạo sản phẩm"}
      footer={<><button type="button" disabled={busy} onClick={() => setProductForm(null)} className="px-4 py-2">Hủy</button>
        <button type="submit" form="catalog-product-form" disabled={busy || !productForm?.name.trim()} className="px-4 py-2 text-cyan-300">{deleteProduct ? "Xóa sản phẩm" : "Lưu sản phẩm"}</button></>}>
      <form id="catalog-product-form" onSubmit={saveProduct} className="p-4 space-y-3">
        {deleteProduct ? <p>Chỉ xóa được sản phẩm chưa có gói hoặc dữ liệu liên kết. Xóa “{productForm?.name}”?</p> : <>
          <label htmlFor="catalog-product-name" className="block text-sm">Tên sản phẩm</label>
          <input id="catalog-product-name" required value={productForm?.name || ""} onChange={(e) => setProductForm((p) => p && ({ ...p, name: e.target.value }))}
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2" />
          <label htmlFor="catalog-product-category" className="block text-sm">Danh mục</label>
          <input id="catalog-product-category" value={productForm?.category || ""} onChange={(e) => setProductForm((p) => p && ({ ...p, category: e.target.value }))}
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2" />
          <ToggleSwitch checked={productForm?.is_active ?? true} onChange={(is_active) => setProductForm((p) => p && ({ ...p, is_active }))} label="Đang hoạt động" />
          {productForm?.id && <button type="button" disabled={busy} onClick={() => setDeleteProduct(true)} className="text-rose-300 text-sm">Xóa sản phẩm</button>}
        </>}
      </form>
    </BaseModal>
    <BaseModal isOpen={Boolean(deleting)} onClose={() => { if (!busy) setDeleting(null); }} title="Xóa gói sản phẩm" size="md"
      footer={<><button type="button" onClick={() => setDeleting(null)} disabled={busy} className="px-4 py-2">Hủy</button><button type="button" onClick={remove} disabled={busy} className="px-4 py-2 text-rose-300">Xóa gói</button></>}>
      <p className="p-4">Xóa gói “{deleting?.name}”? Chỉ xóa được gói chưa có thời hạn.</p>
    </BaseModal>
  </>;
}
