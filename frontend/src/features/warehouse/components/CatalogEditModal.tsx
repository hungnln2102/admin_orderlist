import React, { useEffect, useState } from "react";
import { BaseModal, CustomSelect, ToggleSwitch } from "@/shared/components";
import { ServiceNameCategoryItem, SystemProduct } from "../types";
interface Props {
  open: boolean; item: ServiceNameCategoryItem | null; systemProducts?: SystemProduct[]; isSubmitting?: boolean;
  onClose: () => void; onTagChanged?: () => void;
  onSubmit: (data: { id: number; name: string; category: string; loginUrl: string; productId: number | null; isPackage: boolean; requiresStorage: boolean }) => Promise<void>;
}
export function CatalogEditModal({ open, item, systemProducts = [], isSubmitting, onClose, onSubmit }: Props) {
  const [form, setForm] = useState({ name: "", loginUrl: "", productId: "", isPackage: false, requiresStorage: false });
  useEffect(() => { if (open && item) setForm({ name: item.name, loginUrl: item.loginUrl || "", productId: item.productId ? String(item.productId) : "", isPackage: Boolean(item.isPackage), requiresStorage: Boolean(item.requiresStorage) }); }, [open, item]);
  const input = "w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white";
  return <BaseModal isOpen={open && !!item} onClose={onClose} title="Chỉnh sửa dịch vụ kho" footer={<button type="button" disabled={isSubmitting} onClick={() => item && onSubmit({ id: item.id, ...form, category: item.category, productId: form.productId ? Number(form.productId) : null })} className="rounded-lg bg-purple-600 px-4 py-2 text-white">Lưu thay đổi</button>}>
    <div className="space-y-4 text-sm text-slate-200">
      <label className="block">Tên dịch vụ<input className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label className="block">Sản phẩm liên kết<CustomSelect ariaLabel="Sản phẩm liên kết" value={form.productId} onChange={(productId) => setForm({ ...form, productId })} options={[{ value: "", label: "Chưa liên kết" }, ...systemProducts.map((p) => ({ value: String(p.id), label: p.name }))]} /></label>
      <label className="block">Link đăng nhập<input className={input} value={form.loginUrl} onChange={(e) => setForm({ ...form, loginUrl: e.target.value })} /></label>
      <ToggleSwitch checked={form.isPackage} onChange={(isPackage) => setForm({ ...form, isPackage })} label="Cho phép mở bán theo gói kho" />
      <ToggleSwitch checked={form.requiresStorage} onChange={(requiresStorage) => setForm({ ...form, requiresStorage })} label="Dịch vụ nguồn nằm trên tài khoản liên kết" />
      <p className="text-xs text-slate-400">Tài nguyên được khai báo bằng tag trên dịch vụ nguồn. Bật/tắt tính tài nguyên mỗi đơn tại cấu hình từng gói bán.</p>
    </div>
  </BaseModal>;
}
